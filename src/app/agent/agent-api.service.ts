import { Injectable, NgZone } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Canvas } from '../models/canvas.model';
import { Card } from '../models/card.model';
import { Template } from '../models/template.model';
import { AliasService } from '../services/alias.service';
import { CanvasService } from '../services/canvas.service';
import { CardStorageService } from '../services/card-storage.service';
import { PdfExportService } from '../services/pdf-export.service';
import { MAX_CARDS_PER_SHEET, MAX_DECK_SIZE } from '../tts/tts-deck';
import { TtsExportService } from '../tts/tts-export.service';

type Input = Record<string, any>;

interface AgentTool {
  name: string;
  description: string;
  inputSchema: object;
  annotations?: { readOnlyHint?: boolean; untrustedContentHint?: boolean };
  run: (input: Input) => unknown;
}

const text = (description: string) => ({ type: 'string', description });
const textMap = { type: 'object', additionalProperties: { type: 'string' } };
const numberMap = { type: 'object', additionalProperties: { type: 'number' } };
const schema = (properties: object, required: string[] = []) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});

/**
 * Lets AI agents and scripts drive the app without clicking through the UI.
 *
 * The same tools are exposed twice: as `window.cardGenerator` (any browser) and through WebMCP
 * (`document.modelContext`) where the browser supports it. The public guide is `public/llms.txt`;
 * keep it in sync with the tools below. There are deliberately no delete tools.
 */
@Injectable({ providedIn: 'root' })
export class AgentApiService {
  constructor(
    private zone: NgZone,
    private canvasService: CanvasService,
    private storage: CardStorageService,
    private aliases: AliasService,
    private pdfExport: PdfExportService,
    private ttsExport: TtsExportService,
  ) {}

  private readonly tools: AgentTool[] = [
    {
      name: 'get_state',
      description:
        'List all canvases, plus the templates and cards of the selected canvas. Call this first.',
      inputSchema: schema({}),
      annotations: { readOnlyHint: true, untrustedContentHint: true },
      run: () => this.getState(),
    },
    {
      name: 'export_canvas',
      description: 'Return the selected canvas as JSON that import_canvas accepts.',
      inputSchema: schema({}),
      annotations: { readOnlyHint: true, untrustedContentHint: true },
      run: () => this.exportCanvas(),
    },
    {
      name: 'import_canvas',
      description:
        'Create a new canvas from JSON and select it. Existing canvases are not changed. ' +
        'Each card must reference a template in the same payload by templateId, or carry its own templateHtml.',
      inputSchema: schema(
        {
          canvas: {
            type: 'object',
            description:
              'name, cardWidth, cardHeight, canvasWidth, canvasHeight, distanceBetweenCards, distanceFromBorders (px)',
          },
          templates: { type: 'array', items: { type: 'object' }, description: 'id, name, templateHtml' },
          cards: {
            type: 'array',
            items: { type: 'object' },
            description: 'name, templateId, variables, variableFontSizes, templateHtml (only without a template)',
          },
        },
        ['canvas'],
      ),
      run: (input) => this.importCanvas(input),
    },
    {
      name: 'select_canvas',
      description: 'Switch to another canvas.',
      inputSchema: schema({ canvasId: text('Canvas id from get_state') }, ['canvasId']),
      run: (input) => this.selectCanvas(input),
    },
    {
      name: 'create_template',
      description:
        'Add a template to the selected canvas. Use inline styles only, and give every ' +
        'placeholder a default: {{title="Fireball"}}.',
      inputSchema: schema({ name: text('Template name'), templateHtml: text('Card HTML') }, [
        'name',
        'templateHtml',
      ]),
      run: (input) => this.createTemplate(input),
    },
    {
      name: 'update_template',
      description:
        'Replace the HTML of a template and update every card made from it. Values of placeholders ' +
        'that you remove stay stored on the cards and return if you add the placeholder again.',
      inputSchema: schema({ templateId: text('Template id'), templateHtml: text('New card HTML') }, [
        'templateId',
        'templateHtml',
      ]),
      run: (input) => this.updateTemplate(input),
    },
    {
      name: 'create_cards',
      description:
        'Add one or more cards from a template. Variables you leave out use the template defaults.',
      inputSchema: schema(
        {
          templateId: text('Template id'),
          cards: {
            type: 'array',
            minItems: 1,
            items: schema({ name: text('Card name'), variables: textMap, variableFontSizes: numberMap }),
          },
        },
        ['templateId', 'cards'],
      ),
      run: (input) => this.createCards(input),
    },
    {
      name: 'update_card',
      description: 'Change the name, variables or font sizes of one card. Other values are kept.',
      inputSchema: schema(
        {
          cardId: text('Card id'),
          name: text('New name'),
          variables: textMap,
          variableFontSizes: numberMap,
        },
        ['cardId'],
      ),
      run: (input) => this.updateCard(input),
    },
    {
      name: 'export_pdf',
      description: 'Render all cards of the selected canvas and download them as a PDF.',
      inputSchema: schema({ filename: text('File name without .pdf') }),
      run: (input) => this.exportPdf(input),
    },
    {
      name: 'export_tts',
      description:
        'Render cards of the selected canvas as a deck for Tabletop Simulator. Downloads the face ' +
        'sheets, the card back and a saved object JSON that points to them. Nothing is uploaded: ' +
        'the caller puts the images at imageBaseUrl.',
      inputSchema: schema(
        {
          imageBaseUrl: text(
            'Where the images will be: an http(s) address, or an absolute local folder such as ' +
              'C:/Games/MyDeck. Images in a local folder are visible only to the person hosting.',
          ),
          deckName: text('Name of the deck in the game; the canvas name by default'),
          filename: text('Start of the file names: letters, digits, _ and -; the deck name by default'),
          cards: {
            type: 'array',
            minItems: 1,
            description: 'Cards in deck order; one of each card on the canvas by default',
            items: schema(
              {
                cardId: text('Card id'),
                copies: { type: 'integer', minimum: 1, maximum: MAX_DECK_SIZE, default: 1 },
              },
              ['cardId'],
            ),
          },
          backCardId: text('Card to use as the back of all cards; a plain back by default'),
          scale: {
            type: 'number',
            minimum: 0.5,
            maximum: 8,
            default: 3,
            description: 'Image pixels per card pixel; lowered when a sheet would exceed maxSheetSize',
          },
          maxSheetSize: {
            type: 'integer',
            minimum: 512,
            maximum: 8192,
            default: 4096,
            description: 'Longest side of an image in pixels. Above 4096 some computers cannot load it',
          },
          cardsPerSheet: {
            type: 'integer',
            minimum: 1,
            maximum: MAX_CARDS_PER_SHEET,
            default: MAX_CARDS_PER_SHEET,
            description: 'Fewer cards per sheet make more sheets, but sharper cards',
          },
          format: { type: 'string', enum: ['png', 'jpeg'], default: 'png' },
        },
        ['imageBaseUrl'],
      ),
      run: (input) => this.exportTts(input),
    },
  ];

  register(): void {
    const api: Record<string, unknown> = {
      help: () => this.tools.map(({ run, ...info }) => info),
    };
    for (const tool of this.tools) {
      api[tool.name] = (input: Input = {}) => this.execute(tool, input);
    }
    (window as any).cardGenerator = Object.freeze(api);
    this.registerWebMcp();
  }

  /** WebMCP is experimental, so a failure here must never affect the app. */
  private registerWebMcp(): void {
    const modelContext = (document as any).modelContext;
    if (typeof modelContext?.registerTool !== 'function') return;

    for (const { run, ...info } of this.tools) {
      const execute = async (input: Input) =>
        JSON.stringify(await this.execute({ ...info, run }, input));
      Promise.resolve()
        .then(() => modelContext.registerTool({ ...info, execute }))
        .catch((error) => console.warn(`[AgentApi] WebMCP rejected ${info.name}`, error));
    }
  }

  /** Callers are outside Angular's zone, so re-enter it or the UI will not refresh. */
  private execute(tool: AgentTool, input: Input): Promise<unknown> {
    return this.zone.run(async () => {
      if (input === null || typeof input !== 'object' || Array.isArray(input)) {
        throw new Error(`${tool.name} takes a single object`);
      }
      return tool.run(input);
    });
  }

  private async getState() {
    const selected = await this.selectedCanvas();
    return {
      selectedCanvasId: selected.id,
      canvases: this.canvasService.getCanvases().map((canvas) => this.plainCanvas(canvas)),
      templates: this.templatesOf(selected).map((template) => this.plainTemplate(template)),
      cards: this.cardsOf(selected).map((card) => this.plainCard(card)),
    };
  }

  private async exportCanvas() {
    const canvas = await this.selectedCanvas();
    return {
      type: 'canvas',
      version: 1,
      canvas: this.plainCanvas(canvas),
      templates: this.templatesOf(canvas).map((template) => this.plainTemplate(template)),
      cards: this.cardsOf(canvas).map((card) => this.plainCard(card)),
    };
  }

  private importCanvas(input: Input) {
    if (!input['canvas'] || typeof input['canvas'] !== 'object') {
      throw new Error('canvas is required');
    }
    const templates: Input[] = this.list(input, 'templates');
    const cards: Input[] = this.list(input, 'cards');

    // Check everything before writing, so that a bad payload changes nothing.
    this.checkSizes(input['canvas']);
    templates.forEach((template) => this.checkHtml(this.string(template, 'templateHtml')));
    cards.forEach((card, index) => {
      const template = templates.find(
        (t) => card['templateId'] && [t['id'], t['originalId']].includes(card['templateId']),
      );
      // Cards whose template was deleted are exported with their own HTML instead.
      if (!template && !card['templateHtml']) {
        throw new Error(`cards[${index}].templateId does not match any template in the payload`);
      }
      this.checkHtml(
        card['templateHtml'] ? this.string(card, 'templateHtml') : template!['templateHtml'],
        this.map(card, 'variables', 'string'),
        this.map(card, 'variableFontSizes', 'number'),
      );
    });

    const canvas = this.canvasService.importCanvas({ canvas: input['canvas'], templates, cards });
    return { canvasId: canvas.id, templates: templates.length, cards: cards.length };
  }

  private selectCanvas(input: Input) {
    const id = this.string(input, 'canvasId');
    const canvas = this.canvasService.getCanvases().find((c) => c.id === id);
    if (!canvas) throw new Error(`No canvas with id ${id}`);
    this.canvasService.selectCanvas(canvas);
    return { canvasId: canvas.id };
  }

  private async createTemplate(input: Input) {
    const name = this.string(input, 'name');
    const html = this.string(input, 'templateHtml');
    this.checkPlaceholders(html);
    this.checkHtml(html);
    const canvas = await this.selectedCanvas();
    return { templateId: this.storage.addTemplate(name, html, canvas.id).id };
  }

  private async updateTemplate(input: Input) {
    const template = await this.findTemplate(input);
    const html = this.string(input, 'templateHtml');
    this.checkPlaceholders(html);
    const cards = this.storage.getAllCards().filter((card) => card.templateId === template.id);
    this.checkHtml(html);
    cards.forEach((card) => this.checkHtml(html, card.variables, card.variableFontSizes));

    // Go through the editor's own path: it also migrates the variables of linked cards.
    this.canvasService.editTemplate(template);
    this.canvasService.updateTemplateHtml(html);
    await this.canvasService.flushPendingTemplateUpdates();
    this.canvasService.closeTemplateEdit();
    return { templateId: template.id, updatedCards: cards.length };
  }

  private async createCards(input: Input) {
    const template = await this.findTemplate(input);
    const { html, defaults } = this.splitDefaults(template.templateHtml);
    const drafts = this.list(input, 'cards').map((card, index) => {
      const variables = this.map(card, 'variables', 'string');
      this.checkKeys(variables, defaults, `cards[${index}].variables`);
      const fontSizes = this.map(card, 'variableFontSizes', 'number');
      this.checkKeys(fontSizes, defaults, `cards[${index}].variableFontSizes`);
      const merged = { ...defaults, ...variables };
      this.checkHtml(html, merged, fontSizes);
      return { name: card['name'] || `${template.name} ${index + 1}`, variables: merged, fontSizes };
    });
    if (drafts.length === 0) throw new Error('cards must contain at least one card');

    const cardIds = drafts.map(
      (draft) =>
        this.canvasService.addCard(
          String(draft.name),
          html,
          template.id,
          draft.variables,
          draft.fontSizes,
        ).id,
    );
    return { cardIds };
  }

  private updateCard(input: Input) {
    const id = this.string(input, 'cardId');
    const card = this.storage.getCardById(id);
    if (!card) throw new Error(`No card with id ${id}`);

    const variables = this.map(input, 'variables', 'string');
    const fontSizes = this.map(input, 'variableFontSizes', 'number');
    const known = { ...this.splitDefaults(card.templateHtml).defaults, ...card.variables };
    this.checkKeys(variables, known, 'variables');
    this.checkKeys(fontSizes, known, 'variableFontSizes');
    const updated = new Card(
      input['name'] === undefined ? card.name : this.string(input, 'name'),
      card.templateHtml,
      card.templateId,
      card.canvasId,
      card.id,
      { ...card.variables, ...variables },
      { ...card.variableFontSizes, ...fontSizes },
      card.templateHash,
      card.hashValue,
      false,
      card.originalId,
    );
    this.checkHtml(updated.templateHtml, updated.variables, updated.variableFontSizes);
    this.storage.updateCard(updated);

    // The editor holds its own reference to the open card; refresh it or it would undo this change.
    if (this.canvasService.getSelectedCard()?.id === id) {
      this.canvasService.selectCard(this.storage.getCardById(id)!);
    }
    return { cardId: id };
  }

  private async exportPdf(input: Input) {
    const canvas = await this.selectedCanvas();
    const filename = input['filename'] === undefined ? 'cards' : this.string(input, 'filename');
    await this.canvasService.flushPendingTemplateUpdates();
    const cards = this.cardsOf(canvas);
    if (cards.length === 0) throw new Error('The selected canvas has no cards');
    const missingImages = await this.pdfExport.exportCardsToPdf(cards, canvas, filename);
    return { downloaded: `${filename}.pdf`, cards: cards.length, missingImages };
  }

  private async exportTts(input: Input) {
    const known = ['imageBaseUrl', 'deckName', 'filename', 'cards', 'backCardId', 'scale'];
    this.checkInputKeys(input, [...known, 'maxSheetSize', 'cardsPerSheet', 'format'], 'export_tts');
    const canvas = await this.selectedCanvas();
    const optional = (key: string) => (input[key] === undefined ? undefined : this.string(input, key));
    const settings = {
      imageBaseUrl: this.string(input, 'imageBaseUrl'),
      deckName: optional('deckName') ?? (canvas.name || 'Deck'),
      filename: optional('filename'),
      scale: input['scale'],
      maxSheetSize: input['maxSheetSize'],
      cardsPerSheet: input['cardsPerSheet'],
      format: input['format'],
    };
    const backCardId = optional('backCardId');
    const chosen = input['cards'] === undefined ? undefined : this.list(input, 'cards');
    chosen?.forEach((item, index) => this.checkInputKeys(item, ['cardId', 'copies'], `cards[${index}]`));

    await this.canvasService.flushPendingTemplateUpdates();
    const cards = this.cardsOf(canvas);
    const find = (id: string) => {
      const card = cards.find((c) => c.id === id);
      if (!card) throw new Error(`No card with id ${id} on the selected canvas`);
      return card;
    };
    const back = backCardId === undefined ? undefined : find(backCardId);
    const deck = chosen
      ? chosen.map((item) => ({ card: find(this.string(item, 'cardId')), copies: item['copies'] ?? 1 }))
      : cards.filter((card) => card !== back).map((card) => ({ card, copies: 1 }));
    if (deck.some(({ card }) => card === back)) {
      throw new Error('The card back cannot also be one of the cards');
    }
    if (new Set(deck.map(({ card }) => card)).size < deck.length) {
      throw new Error('A card is listed twice. Use copies instead');
    }

    const { sheets, ...result } = await this.ttsExport.exportDeck(deck, canvas, settings, back);
    return {
      ...result,
      cards: deck.reduce((sum, { copies }) => sum + copies, 0),
      sheets: sheets.map(({ start, count, ...sheet }) => ({
        ...sheet,
        cardIds: deck.slice(start, start + count).map(({ card }) => card.id),
      })),
    };
  }

  // --- lookups -----------------------------------------------------------------------------------

  private selectedCanvas(): Promise<Canvas> {
    return firstValueFrom(this.canvasService.selectedCanvas$);
  }

  private templatesOf(canvas: Canvas): Template[] {
    return this.storage.getAllTemplates().filter((template) => template.canvasId === canvas.id);
  }

  private cardsOf(canvas: Canvas): Card[] {
    return this.storage.getAllCards().filter((card) => card.canvasId === canvas.id);
  }

  private async findTemplate(input: Input): Promise<Template> {
    const id = this.string(input, 'templateId');
    const template = this.templatesOf(await this.selectedCanvas()).find((t) => t.id === id);
    if (!template) throw new Error(`No template with id ${id} on the selected canvas`);
    return template;
  }

  private plainCanvas({ hashValue, hashUpToDate, ...canvas }: Canvas) {
    return canvas;
  }

  private plainTemplate({ id, originalId, name, templateHtml }: Template) {
    return { id, originalId, name, templateHtml };
  }

  private plainCard(card: Card) {
    const { id, originalId, name, templateId, variables, variableFontSizes } = card;
    return {
      id,
      originalId,
      name,
      templateId,
      variables: { ...variables },
      variableFontSizes: { ...variableFontSizes },
      // Without its template, the card's own HTML is the only copy of its design.
      ...(this.storage.getTemplateById(templateId) ? {} : { templateHtml: card.templateHtml }),
    };
  }

  // --- validation --------------------------------------------------------------------------------

  private string(input: Input, key: string): string {
    const value = input?.[key];
    if (typeof value !== 'string' || !value.trim()) throw new Error(`${key} must be a non-empty string`);
    return value;
  }

  private list(input: Input, key: string): Input[] {
    const value = input[key] ?? [];
    if (!Array.isArray(value) || value.some((item) => !item || typeof item !== 'object')) {
      throw new Error(`${key} must be an array of objects`);
    }
    return value;
  }

  private map(input: Input, key: string, type: 'string' | 'number'): Record<string, any> {
    const value = input[key] ?? {};
    const valid =
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.values(value).every((item) => typeof item === type && item === item);
    if (!valid) throw new Error(`${key} must be an object whose values are ${type}s`);
    return value;
  }

  private checkSizes(canvas: Input): void {
    const positive = ['cardWidth', 'cardHeight', 'canvasWidth', 'canvasHeight'];
    for (const key of [...positive, 'distanceBetweenCards', 'distanceFromBorders']) {
      const value = canvas[key];
      if (value === undefined || value === null) continue; // A cleared size field is saved as null
      if (!Number.isFinite(value) || value < 0 || (value === 0 && positive.includes(key))) {
        throw new Error(`canvas.${key} must be a positive number of pixels`);
      }
    }
  }

  private checkInputKeys(input: Input, known: string[], label: string): void {
    const unknown = Object.keys(input).filter((key) => !known.includes(key));
    if (unknown.length > 0) {
      throw new Error(`${label} does not take ${unknown.join(', ')}. Known keys: ${known.join(', ')}`);
    }
  }

  private checkKeys(values: object, known: object, label: string): void {
    const unknown = Object.keys(values).filter((key) => !Object.hasOwn(known, key));
    if (unknown.length > 0) {
      const names = Object.keys(known).join(', ') || 'none';
      throw new Error(`${label} has unknown keys: ${unknown.join(', ')}. Known keys: ${names}`);
    }
  }

  /**
   * The template editor only tracks placeholders that have a default value. Quotes are required, so
   * that there is one form to document and any text can be a default.
   */
  private checkPlaceholders(html: string): void {
    const bad = (html.match(/{{[^{}]*}}/g) ?? []).filter(
      (placeholder) => !/^{{\s*[\w-]+\s*=\s*"[^"]*"\s*}}$/.test(placeholder),
    );
    if (bad.length > 0) {
      throw new Error(
        `Write placeholders as {{key="default"}} with a key of latin letters, digits, _ or -. Fix: ${bad.join(', ')}`,
      );
    }
  }

  private splitDefaults(templateHtml: string) {
    const defaults: Record<string, string> = {};
    const html = templateHtml.replace(
      /{{\s*([\w-]+)\s*(?:=\s*(?:"([^"]*)"|(\d+))\s*)?}}/g,
      (_match, key: string, quoted?: string, numeric?: string) => {
        defaults[key] ||= quoted ?? numeric ?? '';
        return `{{${key}}}`;
      },
    );
    return { html, defaults };
  }

  /**
   * Refuse markup that could run code, so that the caller learns about it. Rendering also removes it
   * (see sanitizeCardHtml). Checks the final HTML, because a variable can also break out of the
   * attribute it is placed in. <noscript> is refused because DOMParser reads its content as elements,
   * but the page reads it as text, so a script could hide in it.
   */
  private checkHtml(
    templateHtml: string,
    variables: Record<string, string> = {},
    fontSizes: Record<string, number> = {},
  ): void {
    const rendered = new Card('', templateHtml, '', '', '', variables, fontSizes).renderedHtml;
    const html = this.aliases.applyAliasesToHtml(rendered);
    const parsed = new DOMParser().parseFromString(html, 'text/html');
    for (const element of Array.from(parsed.querySelectorAll('*'))) {
      const tag = element.tagName.toLowerCase();
      if (['script', 'noscript', 'iframe', 'object', 'embed', 'base', 'meta', 'link'].includes(tag)) {
        throw new Error(`<${tag}> is not allowed in cards`);
      }
      for (const { name, value } of Array.from(element.attributes)) {
        const isScriptUrl = /^(javascript|vbscript):/i.test(value.replace(/[\u0000-\u0020]/g, ''));
        if (/^on/i.test(name) || isScriptUrl) {
          throw new Error(`Scripts are not allowed in cards (${name} on <${tag}>)`);
        }
      }
    }
  }
}
