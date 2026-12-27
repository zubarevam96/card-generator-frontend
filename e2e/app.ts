import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BrowserContext, Dialog, Locator, Page, test as base, expect } from '@playwright/test';

export { expect };

/** A valid 1 x 1 PNG. */
export const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGMAAQAABQABDQottAAAAABJRU5ErkJggg==';

export const canvasFile = (options: { html?: string; cards?: object[]; canvas?: object } = {}) =>
  JSON.stringify({
    type: 'canvas',
    canvas: { name: 'Spells', ...options.canvas },
    templates: [{ id: 't', name: 'Spell', templateHtml: options.html ?? '<b>{{title="Name"}}</b>' }],
    cards: (options.cards ?? [{ title: 'Fireball' }, { title: 'Ice' }]).map((variables, i) => ({
      name: `Card ${i + 1}`,
      templateId: 't',
      variables
    }))
  });

/** Serve the code editor from node_modules, so that tests don't depend on the CDN. */
export async function serveCodeMirror(context: BrowserContext, respond: 'normally' | 'slowly' | 'never' = 'normally') {
  const files: Record<string, string> = {
    'codemirror.min.js': 'lib/codemirror.js',
    'codemirror.min.css': 'lib/codemirror.css',
    'eclipse.min.css': 'theme/eclipse.css',
    'xml.min.js': 'mode/xml/xml.js',
    'javascript.min.js': 'mode/javascript/javascript.js'
  };
  await context.unrouteAll({ behavior: 'ignoreErrors' });
  await context.route('https://cdnjs.cloudflare.com/**', async route => {
    if (respond === 'never') return route.abort();
    if (respond === 'slowly') await new Promise(resolve => setTimeout(resolve, 400));
    const name = route.request().url().split('/').pop()!;
    const body = readFileSync(join('node_modules/codemirror', files[name]), 'utf8');
    return route.fulfill({ body, contentType: name.endsWith('css') ? 'text/css' : 'text/javascript' });
  });
}

/** The app in one browser tab. Dialogs are accepted and recorded in `messages`. */
export class App {
  readonly messages: string[] = [];
  /** Page errors, and errors that Angular caught. */
  readonly errors: string[] = [];
  acceptDialogs = true;
  private answer = '';

  readonly cards: Locator;
  readonly templates: Locator;
  readonly canvasTabs: Locator;
  readonly value: Locator;
  readonly editor: Locator;
  readonly warning: Locator;
  readonly imageNames: Locator;

  private constructor(readonly page: Page) {
    this.cards = page.locator('.canvas-card');
    this.templates = page.locator('app-templates-block .tree-node');
    this.canvasTabs = page.locator('.canvas-tab');
    this.value = page.locator('app-card-properties textarea').first();
    this.editor = page.locator('#code-editor .CodeMirror');
    this.warning = page.locator('.storage-warning');
    this.imageNames = page.locator('app-images-library .card__title');

    page.on('dialog', (dialog: Dialog) => {
      this.messages.push(dialog.type() === 'beforeunload' ? 'beforeunload' : dialog.message());
      if (!this.acceptDialogs) return dialog.dismiss();
      return dialog.accept(dialog.type() === 'prompt' ? this.answer : undefined);
    });
    page.on('pageerror', error => this.errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error' && message.text().startsWith('ERROR')) this.errors.push(message.text());
    });
  }

  static async open(context: BrowserContext): Promise<App> {
    const app = new App(await context.newPage());
    await app.page.goto('/');
    await expect(app.canvasTabs.first()).toBeVisible();
    return app;
  }

  button(name: string) {
    return this.page.getByRole('button', { name, exact: true });
  }

  async importCanvas(json = canvasFile()) {
    this.answer = json;
    await this.page.locator('app-canvas-block').getByRole('button', { name: 'Paste JSON' }).click();
  }

  async importTemplate(json: string) {
    this.answer = json;
    await this.page.locator('app-templates-block').getByRole('button', { name: 'Paste JSON' }).click();
  }

  selectCanvas(name: string) {
    return this.page.locator('.tab-name', { hasText: name }).click();
  }

  openTab(name: 'Canvas' | 'Images' | 'Aliases') {
    return this.page.locator('.global-tab', { hasText: name }).click();
  }

  editTemplate() {
    return this.templates.first().locator('strong').click();
  }

  closeTemplate() {
    return this.page.locator('.modal-overlay').click({ position: { x: 5, y: 5 } });
  }

  uploadImages(files: { name: string; content?: Buffer; type?: string }[]) {
    return this.page.locator('app-images-library input[type=file]').setInputFiles(
      files.map(({ name, content, type }) => ({
        name,
        mimeType: type ?? 'image/png',
        buffer: content ?? Buffer.from(PNG, 'base64')
      }))
    );
  }

  /** Export the canvas and return the file. */
  async exportPdf(): Promise<Buffer> {
    const download = this.page.waitForEvent('download');
    await this.button('Export to PDF').click();
    return readFileSync(await (await download).path());
  }

  saved(key: 'savedCanvases' | 'savedTemplates' | 'savedCards'): Promise<any[]> {
    return this.page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? '[]'), key);
  }

  /** Wait until the hashes that are calculated in the background are saved. */
  async waitUntilSaved() {
    await expect
      .poll(async () => {
        const saved = await Promise.all((['savedCanvases', 'savedTemplates', 'savedCards'] as const).map(k => this.saved(k)));
        return saved.flat().every(item => item.hashUpToDate);
      })
      .toBe(true);
  }

  clipboard(): Promise<string> {
    return this.page.evaluate(() => navigator.clipboard.readText());
  }

  setClipboard(text: string) {
    return this.page.evaluate(t => navigator.clipboard.writeText(t), text);
  }
}

export const test = base.extend<{ app: App }>({
  context: async ({ context }, use) => {
    await serveCodeMirror(context);
    await use(context);
  },
  app: async ({ context }, use) => {
    await use(await App.open(context));
  }
});
