import { PDFDocument } from 'pdf-lib';
import { canvasFile, expect, test } from './app';

test('from an empty app to a PDF', async ({ app }) => {
  await app.button('New template').click();
  await app.page.getByPlaceholder('Template name').fill('Spell');
  await app.editor.click();
  await app.page.keyboard.type('<b>{{title="Name"}}</b>');
  await app.closeTemplate();
  await app.button('Add card').click();
  await app.cards.click();
  await app.value.fill('Fireball');
  await expect(app.cards).toHaveText('Fireball');

  const pdf = await PDFDocument.load(await app.exportPdf());
  expect(pdf.getPageCount()).toBe(1);

  await app.page.reload();
  await expect(app.cards).toHaveText('Fireball');
  expect(app.errors).toEqual([]);
});

test.describe('PDF export', () => {
  test('makes A4 pages with as many cards as fit, without opening another tab', async ({ app, context }) => {
    await app.importCanvas(canvasFile({ cards: Array.from({ length: 10 }, () => ({})) }));
    const pdf = await PDFDocument.load(await app.exportPdf());
    expect(pdf.getPageCount()).toBe(2);
    expect(pdf.getPage(0).getWidth()).toBeCloseTo((210 / 25.4) * 72, 0);
    expect(pdf.getPage(0).getHeight()).toBeCloseTo((297 / 25.4) * 72, 0);
    expect(context.pages()).toHaveLength(1);
    expect(app.messages.slice(1)).toEqual([]);
  });

  test('is not possible without cards', async ({ app }) => {
    await expect(app.button('Export to PDF')).toBeDisabled();
  });

  test('names images that could not be loaded', async ({ app, context }) => {
    await context.route('https://images.test/**', route => route.abort());
    await app.importCanvas(
      canvasFile({ html: '<img src="https://images.test/a.png"><p style="background: url(https://images.test/b.png)">x</p>' })
    );
    await app.exportPdf();
    await expect.poll(() => app.messages.at(-1)).toContain('without 2 image(s)');
    expect(app.messages.at(-1)).toContain('https://images.test/a.png');
    expect(app.messages.at(-1)).toContain('https://images.test/b.png');
  });

  for (const [field, value, message] of [
    ['Card Width:', '', 'greater than 0'],
    ['Card Height:', '0', 'greater than 0'],
    ['Distance between cards:', '-250', 'negative']
  ]) {
    test(`explains that "${field}" cannot be "${value}"`, async ({ app }) => {
      // Without spacing, an empty width used to freeze the tab.
      await app.importCanvas(canvasFile({ canvas: { distanceBetweenCards: 0 } }));
      await app.page.locator('app-canvas-properties label', { hasText: field }).locator('input').fill(value);
      await app.button('Export to PDF').click();
      await expect.poll(() => app.messages.at(-1)).toContain(message);
    });
  }
});

test('size presets set the page and card size', async ({ app }) => {
  const sizes = async () => {
    const [{ canvasWidth, canvasHeight, cardWidth, cardHeight }] = await app.saved('savedCanvases');
    return [canvasWidth, canvasHeight, cardWidth, cardHeight];
  };
  await app.button('A4 Landscape').click();
  expect((await sizes()).slice(0, 2)).toEqual([1123, 794]);
  await app.button('A4 Portrait').click();
  expect((await sizes()).slice(0, 2)).toEqual([794, 1123]);
  for (const [name, width, height] of [['Small', 155, 238], ['Medium', 170, 257], ['Large', 223, 348], ['MTG Standard', 238, 333]] as const) {
    await app.button(name).click();
    expect((await sizes()).slice(2)).toEqual([width, height]);
  }
});

test.describe('import and export', () => {
  test('an exported canvas can be imported again, also when its template was deleted', async ({ app }) => {
    await app.importCanvas();
    await app.button('Delete').click();
    expect(app.messages.at(-1)).toContain('(2)');
    await expect(app.templates).toHaveCount(0);
    await app.button('Export JSON').click();
    await app.button('Copy JSON').click();
    const exported = await app.clipboard();
    await app.button('Done').click();

    await app.importCanvas(exported);
    await expect(app.canvasTabs).toHaveCount(3);
    await expect(app.cards).toHaveText(['Fireball', 'Ice']);
    await expect(app.templates).toHaveCount(1);
  });

  test('a template is kept when deleting it is cancelled', async ({ app }) => {
    await app.importCanvas();
    app.acceptDialogs = false;
    await app.button('Delete').click();
    await expect(app.templates).toHaveCount(1);
  });

  test('a file that is not valid changes nothing and says why', async ({ app }) => {
    const cards = [{ name: 'ok', templateId: 't' }, { name: 5, templateId: 't' }];
    await app.importCanvas(JSON.stringify({ ...JSON.parse(canvasFile()), cards }));
    expect(app.messages.at(-1)).toContain('Card 2: name must be text');
    await app.importCanvas('{oops');
    expect(app.messages.at(-1)).toContain('not valid JSON');
    await app.importTemplate(canvasFile());
    expect(app.messages.at(-1)).toContain('This is a canvas file');
    await expect(app.canvasTabs).toHaveCount(1);
    expect(await app.saved('savedTemplates')).toEqual([]);
    expect(await app.saved('savedCards')).toEqual([]);
  });

  test('a file can be chosen from disk', async ({ app }) => {
    const input = app.page.locator('app-canvas-block input[type=file]');
    await input.setInputFiles({ name: 'a.json', mimeType: 'application/json', buffer: Buffer.from(canvasFile()) });
    await expect(app.cards).toHaveText(['Fireball', 'Ice']);
    await input.setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from('oops') });
    await expect.poll(() => app.messages.at(-1)).toContain('not valid JSON');
  });
});

test('a font size of 0 or below has no effect', async ({ app }) => {
  await app.importCanvas();
  await app.cards.first().click();
  const size = app.page.locator('.font-size-input');
  await size.fill('30');
  await expect(app.cards.first().locator('span')).toHaveCSS('font-size', '30px');
  for (const value of ['0', '-5', '']) {
    await size.fill(value);
    await expect(app.cards.first().locator('span')).toHaveCount(0);
  }
});
