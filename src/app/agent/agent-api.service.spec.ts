import { TestBed } from '@angular/core/testing';
import { CardStorageService } from '../services/card-storage.service';
import { PdfExportService } from '../services/pdf-export.service';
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
});
