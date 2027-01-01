import { TestBed } from '@angular/core/testing';
import { CardStorageService } from '../services/card-storage.service';
import { PdfExportService } from '../services/pdf-export.service';
import { TtsExportService } from '../tts/tts-export.service';
import { AgentApiService } from './agent-api.service';

const file = (changes: object = {}) => ({
  canvas: { name: 'Spells' },
  templates: [{ id: 't', name: 'Spell', templateHtml: '<b>{{title="Name"}}</b>' }],
  cards: [{ name: 'A', templateId: 't', variables: { title: 'Fireball' } }],
  ...changes
});

describe('AgentApiService', () => {
  let api: any;
  let storage: CardStorageService;

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    TestBed.inject(AgentApiService).register();
    storage = TestBed.inject(CardStorageService);
    api = (window as any).cardGenerator;
  });
  afterEach(() => {
    delete (window as any).cardGenerator;
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each([
    ['a script', '<script>run()</script>'],
    ['an event handler', '<img src=x onerror="run()">'],
    ['an iframe', '<iframe srcdoc="x"></iframe>'],
    ['a script link', '<a href=" java\nscript:run()">x</a>'],
    ['a script hidden in noscript', '<noscript><p title="</noscript><img src=x onerror=run()>"></p></noscript>']
  ])('rejects %s in templates, cards and imports', async (_name, html) => {
    await expect(api.create_template({ name: 'T', templateHtml: html })).rejects.toThrow('allowed');
    await expect(api.import_canvas(file({ templates: [{ id: 't', templateHtml: html }] }))).rejects.toThrow('allowed');
    expect(storage.getAllTemplates()).toHaveLength(0);

    const { templateId } = await api.create_template({ name: 'T', templateHtml: '<b>{{title="Name"}}</b>' });
    await expect(api.create_cards({ templateId, cards: [{ variables: { title: html } }] })).rejects.toThrow('allowed');
    expect(storage.getAllCards()).toHaveLength(0);
  });

  it.each([
    ['a template name that is not text', { templates: [{ id: 't', name: 5, templateHtml: 'x' }] }],
    ['a card name that is not text', { cards: [{ name: 5, templateId: 't' }] }],
    ['a card without a template', { cards: [{ name: 'A', templateId: 'other' }] }],
    ['card HTML that is not text', { cards: [{ name: 'A', templateHtml: 5 }] }],
    ['a page without width', { canvas: { canvasWidth: 0 } }]
  ])('saves nothing when an import has %s', async (_name, changes) => {
    await expect(api.import_canvas(file(changes))).rejects.toThrow();
    expect((await api.get_state()).canvases).toHaveLength(1);
    expect(storage.getAllTemplates()).toHaveLength(0);
  });

  it('exports a canvas that it can import again, also without the template or with a cleared distance', async () => {
    await api.import_canvas(file({ canvas: { name: 'Spells', distanceBetweenCards: null } }));
    storage.deleteTemplate(storage.getAllTemplates()[0].id);
    const exported = await api.export_canvas();
    exported.canvas.distanceBetweenCards = null;
    await api.import_canvas(exported);
    const { cards, templates } = await api.get_state();
    expect(templates).toHaveLength(1);
    expect(storage.getCardById(cards[0].id)!.renderedHtml).toBe('<b>Fireball</b>');
  });

  it('keeps the values of removed placeholders', async () => {
    await api.import_canvas(file());
    const templateId = storage.getAllTemplates()[0].id;
    await api.update_template({ templateId, templateHtml: '<b>Plain</b>' });
    await api.update_template({ templateId, templateHtml: '<i>{{title="Name"}}</i>' });
    expect(storage.getAllCards()[0].renderedHtml).toBe('<i>Fireball</i>');
  });

  it('reports images that are missing from the PDF', async () => {
    await api.import_canvas(file());
    vi.spyOn(TestBed.inject(PdfExportService), 'exportCardsToPdf').mockResolvedValue(['https://x.test/a.png']);
    expect((await api.export_pdf()).missingImages).toEqual(['https://x.test/a.png']);
  });

  describe('export_tts', () => {
    const cards = ['A', 'B', 'Back'].map(name => ({ name, templateId: 't' }));
    let exportDeck: any;
    let ids: string[];

    beforeEach(async () => {
      exportDeck = vi.spyOn(TestBed.inject(TtsExportService), 'exportDeck').mockResolvedValue({ sheets: [] } as any);
      await api.import_canvas(file({ cards }));
      ids = (await api.get_state()).cards.map((card: any) => card.id);
    });

    it('takes every card once, except the back, and names the deck after the canvas', async () => {
      const result = await api.export_tts({ imageBaseUrl: 'C:/x', backCardId: ids[2] });
      const [deck, , settings, back] = exportDeck.mock.calls[0];
      expect(deck.map((item: any) => [item.card.name, item.copies])).toEqual([['A', 1], ['B', 1]]);
      expect(settings.deckName).toBe('Spells');
      expect(back.name).toBe('Back');
      expect(result.cards).toBe(2);
    });

    it('keeps the order and copies that were asked for', async () => {
      const chosen = [{ cardId: ids[1], copies: 3 }, { cardId: ids[0] }];
      expect((await api.export_tts({ imageBaseUrl: 'C:/x', cards: chosen })).cards).toBe(4);
      expect(exportDeck.mock.calls[0][0].map((item: any) => [item.card.name, item.copies])).toEqual([['B', 3], ['A', 1]]);
    });

    it.each([
      ['no address', () => ({ imageBaseUrl: undefined }), 'imageBaseUrl'],
      ['an unknown option', () => ({ copies: 3 }), 'does not take copies'],
      ['an unknown card option', () => ({ cards: [{ cardId: ids[0], count: 3 }] }), 'does not take count'],
      ['an unknown card', () => ({ cards: [{ cardId: 'x' }] }), 'No card with id x'],
      ['an unknown back', () => ({ backCardId: 'x' }), 'No card with id x'],
      ['a card listed twice', () => ({ cards: [{ cardId: ids[0] }, { cardId: ids[0] }] }), 'listed twice'],
      ['the back among the cards', () => ({ cards: [{ cardId: ids[0] }], backCardId: ids[0] }), 'cannot also be'],
      ['cards that are not a list', () => ({ cards: 'all' }), 'array of objects']
    ])('refuses %s', async (_name, input, message) => {
      await expect(api.export_tts({ imageBaseUrl: 'C:/x', ...input() })).rejects.toThrow(message);
      expect(exportDeck).not.toHaveBeenCalled();
    });
  });
});
