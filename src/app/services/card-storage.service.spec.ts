import { TestBed } from '@angular/core/testing';
import { CardStorageService } from './card-storage.service';

const canvas = { id: 'c', originalId: 'c', name: 'Canvas', cardWidth: 250, cardHeight: 350, canvasWidth: 794, canvasHeight: 1123, distanceBetweenCards: 5, distanceFromBorders: 10 };
const template = { id: 't', originalId: 't', name: 'Spell', templateHtml: '<b>{{title}}</b>', canvasId: 'c' };
const card = { id: 'k', originalId: 'k', name: 'Spark', templateHtml: '<b>{{title}}</b>', templateId: 't', canvasId: 'c', variables: { title: 'Spark' }, variableFontSizes: { title: 20 } };
const save = (data: Record<string, unknown>) => {
  for (const [key, value] of Object.entries(data)) {
    localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
  }
};
const start = () => TestBed.inject(CardStorageService);

describe('CardStorageService', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('loading saved data', () => {
    it('starts with one canvas when nothing is saved', () => {
      const storage = start();
      expect(storage.getCanvases()).toHaveLength(1);
      expect(storage.getAllCards()).toEqual([]);
      expect(storage.damagedKeys).toEqual([]);
    });

    it('restores everything that was saved', () => {
      save({ savedCanvases: [canvas], savedTemplates: [template], savedCards: [card] });
      const storage = start();
      expect(storage.getCanvases()[0]).toMatchObject(canvas);
      expect(storage.getAllTemplates()[0]).toMatchObject(template);
      expect(storage.getAllCards()[0]).toMatchObject(card);
      expect(storage.damagedKeys).toEqual([]);
    });

    it.each(
      ['savedCanvases', 'savedTemplates', 'savedCards'].flatMap(key =>
        ['{broken', '{}', 'null', '5', '[null]', '[1,"a"]'].map(value => [key, value])
      )
    )('starts when %s is %s, and keeps a copy', (key, value) => {
      save({ savedCanvases: [canvas], savedTemplates: [template], savedCards: [card], [key]: value });
      const storage = start();
      expect(storage.getCanvases().length).toBeGreaterThan(0);
      expect(storage.damagedKeys).toEqual([key]);
      expect(localStorage.getItem(`${key}-damaged`)).toBe(value);
    });

    it('keeps the good entries next to damaged ones, with all their fields', () => {
      save({ savedCanvases: [canvas], savedTemplates: [template], savedCards: [null, card, { ...card, id: 'x', templateHtml: 5 }] });
      const storage = start();
      expect(storage.getAllCards()).toHaveLength(1);
      expect(storage.getAllCards()[0]).toMatchObject(card);
    });

    it('does not treat cards as the oldest format when only the templates are damaged', () => {
      save({ savedCanvases: [canvas], savedTemplates: '{broken', savedCards: [card] });
      expect(start().getAllCards()[0]).toMatchObject(card);
    });

    it('converts the oldest format, which mixed templates and cards', () => {
      save({
        savedCards: [
          { id: 1, name: 'Spell', templateHtml: '<b>{{title}}</b>', isLocked: false },
          { id: 2, name: 'Spark', templateHtml: '<b>{{title}}</b>', isLocked: true, templateId: 1, variables: { title: 'Spark' } }
        ]
      });
      const storage = start();
      const [saved] = storage.getAllCards();
      expect(storage.getAllTemplates()).toHaveLength(1);
      expect(saved.templateId).toBe(storage.getAllTemplates()[0].id);
      expect(saved.canvasId).toBe(storage.getCanvases()[0].id);
      expect(saved.renderedHtml).toBe('<b>Spark</b>');
    });
  });

  describe('changes from another tab', () => {
    const otherTabSaves = (key: string, newValue: string | null) => {
      if (newValue !== null) localStorage.setItem(key, newValue);
      window.dispatchEvent(new StorageEvent('storage', { key, newValue }));
    };
    beforeEach(() => save({ savedCanvases: [canvas], savedTemplates: [template], savedCards: [card] }));

    it('are loaded', () => {
      const storage = start();
      otherTabSaves('savedCards', JSON.stringify([card, { ...card, id: 'k2' }]));
      expect(storage.getAllCards()).toHaveLength(2);
    });

    it.each(['{broken', '[null]'])('are ignored when they are unreadable: %s', value => {
      const storage = start();
      otherTabSaves('savedCards', value);
      expect(storage.getAllCards()).toHaveLength(1);
    });

    it('are ignored for unrelated keys and cleared storage', () => {
      const storage = start();
      const reloaded = vi.fn();
      storage.reloaded$.subscribe(reloaded);
      otherTabSaves('something-else', '1');
      otherTabSaves('savedCards', null);
      expect(reloaded).not.toHaveBeenCalled();
    });

    it('leave saving the hashes to that tab, until something changes here', () => {
      const storage = start();
      vi.advanceTimersByTime(1000);
      const outdated = JSON.stringify([{ ...card, name: 'Typed there', hashUpToDate: false }]);
      otherTabSaves('savedCards', outdated);
      vi.advanceTimersByTime(1000);
      expect(localStorage.getItem('savedCards')).toBe(outdated);
      expect(storage.getAllCards()[0].hashUpToDate).toBe(true);

      storage.addCard('New', '<b></b>', 't', {}, 'c');
      vi.advanceTimersByTime(1000);
      const saved = JSON.parse(localStorage.getItem('savedCards')!);
      expect(saved.map((item: any) => [item.name, item.hashUpToDate])).toEqual([['Typed there', true], ['New', true]]);
    });

    it('do not interrupt a template update that is being applied', () => {
      const storage = start();
      const [edited] = storage.getAllCards();
      edited.name = 'Edited';
      storage.updateCardsBatch([edited], false);
      otherTabSaves('savedCards', JSON.stringify([{ ...card, name: 'Other' }]));
      expect(storage.getAllCards()[0].name).toBe('Edited');
    });
  });
});
