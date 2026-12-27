import { TestBed } from '@angular/core/testing';
import { AliasService } from './alias.service';

const start = () => TestBed.inject(AliasService);

describe('AliasService', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  describe('filling in aliases', () => {
    let aliases: AliasService;
    beforeEach(() => {
      aliases = start();
      aliases.addTextAlias('Fire', '<i>fire</i>');
      aliases.addTextAlias('dmg', '{1}d{6}');
      aliases.addImageAlias('icon', 'data:image/png;base64,AAAA', 24);
    });
    it.each([
      ['a name', 'Deal {fire}', 'Deal <i>fire</i>'],
      ['any case and spaces', '{ FIRE }', '<i>fire</i>'],
      ['defaults', '{dmg}', '1d6'],
      ['values', '{dmg:2,8}', '2d8'],
      ['one value and one default', '{dmg:3}', '3d6'],
      ['an empty value', '{dmg:,8}', '1d8']
    ])('replaces %s', (_case, html, expected) => expect(aliases.applyAliasesToHtml(html)).toBe(expected));
    it('inserts images in their default or given size', () => {
      expect(aliases.applyAliasesToHtml('{icon}')).toContain('width="24" height="24"');
      expect(aliases.applyAliasesToHtml('{icon:10,12}')).toContain('width="10" height="12"');
    });
    it.each(['{unknown}', '{}', '{{fire}}', 'a { color: red }', '{fire', ''])('leaves %j alone', html => {
      expect(aliases.applyAliasesToHtml(html)).toBe(html);
    });
  });

  describe('changing aliases', () => {
    it('saves, edits and deletes', () => {
      const aliases = start();
      expect(aliases.addTextAlias('a', '1')).toBe(true);
      const [{ id }] = JSON.parse(localStorage.getItem('savedAliases')!);
      expect(aliases.updateTextAlias(id, 'b', '2')).toBe(true);
      expect(aliases.applyAliasesToHtml('{a}{b}')).toBe('{a}2');
      aliases.deleteAlias(id);
      expect(JSON.parse(localStorage.getItem('savedAliases')!)).toEqual([]);
    });
    it('refuses a name that is taken, whatever its case', () => {
      const aliases = start();
      aliases.addTextAlias('Fire', '1');
      aliases.addTextAlias('Ice', '2');
      const ice = JSON.parse(localStorage.getItem('savedAliases')!)[1].id;
      expect(aliases.addTextAlias(' fire ', 'x')).toBe(false);
      expect(aliases.addImageAlias('FIRE', 'data:,')).toBe(false);
      expect(aliases.updateTextAlias(ice, 'fire', 'x')).toBe(false);
      expect(aliases.applyAliasesToHtml('{fire}{ice}')).toBe('12');
    });
    it('refuses to edit an alias that does not exist', () => {
      expect(start().updateTextAlias(999, 'a', 'x')).toBe(false);
    });
  });

  describe('loading saved aliases', () => {
    it('moves aliases from the old key', () => {
      localStorage.setItem('savedCopypastas', JSON.stringify([{ id: 1, name: 'old', content: 'x' }]));
      expect(start().applyAliasesToHtml('{old}')).toBe('x');
      expect(localStorage.getItem('savedAliases')).toContain('old');
    });
    it.each(['{broken', '{}', 'null', '[null, {"content":"no name"}]'])('starts empty when they are %s', value => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      localStorage.setItem('savedAliases', value);
      const aliases = start();
      expect(aliases.applyAliasesToHtml('{a}')).toBe('{a}');
      expect(aliases.addTextAlias('a', 'x')).toBe(true);
    });
  });
});
