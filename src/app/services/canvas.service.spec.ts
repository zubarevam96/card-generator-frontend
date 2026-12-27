import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { CanvasService } from './canvas.service';
import { CardStorageService } from './card-storage.service';

const file = (changes: object = {}) => ({
  type: 'canvas',
  canvas: { name: 'Spells' },
  templates: [{ id: 't', name: 'Spell', templateHtml: '<b>{{title="Name"}}</b>' }],
  cards: [
    { name: 'A', templateId: 't', variables: { title: 'Fireball' }, variableFontSizes: { title: 30 } },
    { name: 'B', templateId: 't', variables: { title: 'Ice' } }
  ],
  ...changes
});

describe('CanvasService', () => {
  let service: CanvasService;
  let storage: CardStorageService;
  const titles = () => storage.getAllCards().map(card => card.variables['title']);

  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    service = TestBed.inject(CanvasService);
    storage = TestBed.inject(CardStorageService);
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('importing a canvas', () => {
    it('adds and selects it, linking cards to the new template', async () => {
      const imported = service.importCanvas(file());
      expect((await firstValueFrom(service.selectedCanvas$)).id).toBe(imported.id);
      const [template] = storage.getAllTemplates();
      expect(storage.getAllCards().map(card => card.templateId)).toEqual([template.id, template.id]);
      expect(storage.getAllCards()[0].renderedHtml).toContain('Fireball');
    });

    it('rebuilds a missing template once from cards that carry their own HTML', () => {
      const lost = { templateId: 'gone', templateHtml: '<i>{{title}}</i>', variables: { title: 'Kept' } };
      service.importCanvas(file({ templates: [], cards: [lost, lost] }));
      expect(storage.getAllTemplates()).toHaveLength(1);
      expect(storage.getAllCards().map(card => card.renderedHtml)).toEqual(['<i>Kept</i>', '<i>Kept</i>']);
    });

    it.each([
      ['the last card', { cards: [{ name: 'ok', templateId: 't' }, { name: 5 }] }],
      ['a template', { templates: [{ templateHtml: 5 }] }],
      ['the canvas', { canvas: { cardWidth: 'wide' } }]
    ])('saves nothing when %s is not valid', (_case, changes) => {
      const before = { ...localStorage };
      expect(() => service.importCanvas(file(changes))).toThrow();
      expect({ ...localStorage }).toEqual(before);
      expect(service.getCanvases()).toHaveLength(1);
    });
  });

  describe('editing a template', () => {
    const edit = (...versions: string[]) => {
      versions.forEach(html => service.updateTemplateHtml(html));
      vi.runOnlyPendingTimers();
    };
    beforeEach(() => {
      service.importCanvas(file());
      service.editTemplate(storage.getAllTemplates()[0]);
    });

    it('updates the design of linked cards and keeps their values', () => {
      edit('<i>{{title="Name"}}</i>');
      expect(storage.getAllCards()[1].renderedHtml).toBe('<i>Ice</i>');
    });
    it('fills a new placeholder with its default', () => {
      edit('<b>{{title="Name"}}{{cost=3}}{{text="x"}}</b>');
      expect(storage.getAllCards()[0].variables).toEqual({ title: 'Fireball', cost: '3', text: 'x' });
    });
    it('carries values and font sizes over when a placeholder is renamed', () => {
      edit('<b>{{titl="Name"}}</b>', '<b>{{name="Name"}}</b>');
      expect(storage.getAllCards()[0].variables).toEqual({ name: 'Fireball' });
      expect(storage.getAllCards()[0].variableFontSizes).toEqual({ name: 30 });
    });
    it.each([
      ['a quote is missing for a moment', '<b>{{title="Name}}</b>'],
      ['the placeholder is cut out', '<b></b>'],
      ['the template is emptied', '']
    ])('keeps values when %s', (_case, broken) => {
      edit(broken, '<p>{{title="Name"}}</p>');
      expect(titles()).toEqual(['Fireball', 'Ice']);
      expect(storage.getAllCards()[0].variableFontSizes).toEqual({ title: 30 });
    });
    it('updates all cards when there are more than one batch', () => {
      const [template] = storage.getAllTemplates();
      for (let i = 0; i < 100; i += 1) service.addCard(`${i}`, template.templateHtml, template.id, { title: `${i}` });
      service.updateTemplateHtml('<u>{{title="Name"}}</u>');
      vi.advanceTimersByTime(200);
      expect(storage.getAllCards().every(card => card.templateHtml.startsWith('<u>'))).toBe(true);
    });
    it('saves nothing when the text did not change', () => {
      const update = vi.spyOn(storage, 'updateTemplate');
      service.updateTemplateHtml(storage.getAllTemplates()[0].templateHtml);
      expect(update).not.toHaveBeenCalled();
    });
    it('ignores edits when no template is open', () => {
      service.closeTemplateEdit();
      edit('<i></i>');
      expect(titles()).toEqual(['Fireball', 'Ice']);
      expect(storage.getAllTemplates()[0].templateHtml).toContain('<b>');
    });
  });

  describe('font size of a value', () => {
    const sizes = () => storage.getAllCards()[1].variableFontSizes;
    beforeEach(() => {
      service.importCanvas(file());
      service.selectCard(storage.getAllCards()[1]);
      service.updateSelectedVariableFontSize('title', 20);
    });
    it('is saved', () => expect(sizes()).toEqual({ title: 20 }));
    it.each([null, NaN, 0, -5])('is removed when it is %s', size => {
      service.updateSelectedVariableFontSize('title', size);
      expect(sizes()).toEqual({});
    });
  });

  describe('deleting a canvas', () => {
    it('removes its cards but not those of other canvases', () => {
      const first = service.importCanvas(file());
      service.importCanvas(file());
      service.deleteCanvas(first.id);
      expect(storage.getAllCards()).toHaveLength(2);
      expect(storage.getAllCards().some(card => card.canvasId === first.id)).toBe(false);
    });
    it('leaves an empty canvas when the last one is deleted', () => {
      service.deleteCanvas(service.getCanvases()[0].id);
      expect(service.getCanvases()).toHaveLength(1);
    });
    it('changes nothing for an unknown id', () => {
      service.importCanvas(file());
      service.deleteCanvas('unknown');
      expect(service.getCanvases()).toHaveLength(2);
      expect(storage.getAllCards()).toHaveLength(2);
    });
  });

  it('closes a card, template and canvas that another tab deleted', async () => {
    service.importCanvas(file());
    service.selectCard(storage.getAllCards()[0]);
    const otherTabSaves = (key: string, value: unknown) => {
      localStorage.setItem(key, JSON.stringify(value));
      window.dispatchEvent(new StorageEvent('storage', { key, newValue: localStorage.getItem(key) }));
    };
    otherTabSaves('savedCards', []);
    expect(service.getSelectedCard()).toBeNull();
    service.editTemplate(storage.getAllTemplates()[0]);
    otherTabSaves('savedTemplates', []);
    expect(service.getSelectedTemplate()).toBeNull();
    otherTabSaves('savedCanvases', [service.getCanvases()[0]]);
    expect((await firstValueFrom(service.selectedCanvas$)).name).toBe('Canvas 1');
  });
});
