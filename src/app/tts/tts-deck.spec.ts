import { TtsSettings, buildSavedObject, chooseGrid, fileNameFrom, imageAddress, planDeck } from './tts-deck';

const settings = (changes: object = {}): TtsSettings => ({ deckName: 'Spells', imageBaseUrl: 'C:/Games', ...changes });
const plan = (count: number, changes: object = {}) => planDeck(settings(changes), Array(count).fill(1), 250, 350);
const cards = (...copies: number[]) => copies.map((count, i) => ({ name: `Card ${i + 1}`, copies: count }));

describe('chooseGrid', () => {
  it('always fits all cards and the hidden face within the limits of the game', () => {
    for (let count = 1; count <= 69; count += 1) {
      const { columns, rows } = chooseGrid(count, 250, 350);
      expect(columns * rows).toBeGreaterThan(count);
      expect(columns).toBeGreaterThanOrEqual(2);
      expect(columns).toBeLessThanOrEqual(10);
      expect(rows).toBeGreaterThanOrEqual(2);
      expect(rows).toBeLessThanOrEqual(7);
    }
  });

  it('uses small grids for few cards and the full grid for 69', () => {
    expect(chooseGrid(1, 250, 350)).toEqual({ columns: 2, rows: 2 });
    expect(chooseGrid(3, 250, 350)).toEqual({ columns: 2, rows: 2 });
    expect(chooseGrid(4, 250, 350)).toEqual({ columns: 3, rows: 2 });
    expect(chooseGrid(69, 250, 350)).toEqual({ columns: 10, rows: 7 });
  });
});

describe('planDeck', () => {
  it('keeps the scale when it fits and lowers it when it does not', () => {
    expect(plan(3).sheets[0]).toMatchObject({ cellWidth: 750, cellHeight: 1050 });
    for (const maxSheetSize of [512, 4096, 8192]) {
      const [{ columns, rows, cellWidth, cellHeight }] = plan(69, { maxSheetSize }).sheets;
      expect(Math.max(columns * cellWidth, rows * cellHeight)).toBeLessThanOrEqual(maxSheetSize);
      expect(cellWidth / cellHeight).toBeCloseTo(250 / 350, 1);
    }
  });

  it.each([
    [69, [69]],
    [70, [69, 1]],
    [150, [69, 69, 12]]
  ])('splits %i cards into sheets of %j', (count, sizes) => {
    const { sheets } = plan(count);
    expect(sheets.map(sheet => sheet.count)).toEqual(sizes);
    expect(sheets.map(sheet => sheet.start)).toEqual(sizes.map((_, i) => i * 69));
    expect(new Set(sheets.map(sheet => sheet.url)).size).toBe(sizes.length);
  });

  it('names the files after the deck, or as asked', () => {
    expect(plan(1, { deckName: 'Fire: "big" deck!' })).toMatchObject({
      jsonFile: 'Fire-big-deck.json',
      back: { file: 'Fire-big-deck-back.png', url: 'file:///C:/Games/Fire-big-deck-back.png' },
      sheets: [{ file: 'Fire-big-deck-1.png' }]
    });
    expect(plan(1, { filename: 'v2', format: 'jpeg' }).sheets[0].file).toBe('v2-1.jpg');
    expect(fileNameFrom('Стихии 1')).toBe('Стихии-1');
    expect(fileNameFrom('???')).toBe('deck');
  });

  it('shortens a long name between whole characters', () => {
    const letter = '\u{20000}'; // Takes two UTF-16 units
    const { url } = plan(1, { deckName: 'a' + letter.repeat(100), imageBaseUrl: 'https://x.test' }).sheets[0];
    expect(decodeURIComponent(url)).toBe(`https://x.test/a${letter.repeat(79)}-1.png`);
  });

  it.each([
    ['deckName', ' '],
    ['filename', 'a/b'],
    ['filename', 'a b'],
    ['filename', ''],
    ['scale', 0],
    ['scale', NaN],
    ['scale', '3'],
    ['maxSheetSize', 100000],
    ['maxSheetSize', 1000.5],
    ['cardsPerSheet', 0],
    ['cardsPerSheet', 70],
    ['format', 'webp']
  ])('refuses %s = %j', (key, value) => {
    expect(() => plan(1, { [key]: value })).toThrow(key);
  });

  it.each([[[]], [[0]], [[-1]], [[1.5]], [['2']], [[1001]], [[600, 600]]])('refuses copies %j', copies => {
    expect(() => planDeck(settings(), copies as number[], 250, 350)).toThrow(/cards?|copies/);
  });

  it.each([[0, 350], [250, NaN], [Infinity, 350]])('refuses cards of %d x %d', (width, height) => {
    expect(() => planDeck(settings(), [1], width, height)).toThrow('greater than 0');
  });
});

describe('imageAddress', () => {
  it.each([
    ['https://x.test/decks', 'https://x.test/decks/a%201.png'],
    ['https://x.test/decks/', 'https://x.test/decks/a%201.png'],
    ['http://x.test', 'http://x.test/a%201.png'],
    ['C:\\My Games\\Deck', 'file:///C:/My Games/Deck/a 1.png'],
    ['C:/', 'file:///C:/a 1.png'],
    ['file:///C:/Games/', 'file:///C:/Games/a 1.png'],
    ['/home/me/deck', 'file:///home/me/deck/a 1.png'],
    ['file:///home/me', 'file:///home/me/a 1.png']
  ])('%s', (base, expected) => {
    expect(imageAddress(base)('a 1.png')).toBe(expected);
  });

  it.each(['', 'images', './images', 'C:', 'C:images', '\\\\server\\share', 'file://server/x', 'ftp://x.test', 'data:,', 'javascript:1', 'https://', 'https://x.test/?a=1', 'https://x.test/#a', 'C:/a|b', 'C:/a/../b', 'C:\\a\\..', '/a/./b', 5 as any])(
    'refuses %j',
    base => {
      expect(() => imageAddress(base)).toThrow('imageBaseUrl');
    }
  );
});

describe('buildSavedObject', () => {
  it('repeats the id of a card for each copy, in the same order as the cards', () => {
    const [deck] = buildSavedObject(plan(3), cards(2, 1, 3), false).ObjectStates as any[];
    expect(deck).toMatchObject({ Name: 'DeckCustom', Nickname: 'Spells', DeckIDs: [100, 100, 101, 102, 102, 102] });
    expect(deck.ContainedObjects.map((card: any) => card.CardID)).toEqual(deck.DeckIDs);
    expect(deck.ContainedObjects.map((card: any) => card.Nickname)).toEqual(
      ['Card 1', 'Card 1', 'Card 2', 'Card 3', 'Card 3', 'Card 3']
    );
    expect(deck.CustomDeck).toEqual({
      1: {
        FaceURL: 'file:///C:/Games/Spells-1.png',
        BackURL: 'file:///C:/Games/Spells-back.png',
        NumWidth: 2,
        NumHeight: 2,
        BackIsHidden: true,
        UniqueBack: false,
        Type: 0
      }
    });
  });

  it('continues in a second sheet of the same deck', () => {
    const [deck] = buildSavedObject(plan(71), cards(...Array(71).fill(1)), false).ObjectStates as any[];
    expect(deck.DeckIDs.slice(67)).toEqual([167, 168, 200, 201]);
    expect(Object.keys(deck.CustomDeck)).toEqual(['1', '2']);
    expect(deck.CustomDeck[2].FaceURL).toContain('Spells-2.png');
    const last = deck.ContainedObjects[70];
    expect(last.Nickname).toBe('Card 71');
    expect(last.CustomDeck).toEqual({ 2: deck.CustomDeck[2] });
  });

  it('makes a card instead of a deck when there is only one', () => {
    const [card] = buildSavedObject(plan(1), cards(1), true).ObjectStates as any[];
    expect(card).toMatchObject({ Name: 'Card', Nickname: 'Card 1', CardID: 100, SidewaysCard: true });
    expect(card).not.toHaveProperty('DeckIDs');
    expect(card.CustomDeck[1].NumWidth).toBe(2);
    const [deck] = buildSavedObject(plan(1), cards(2), false).ObjectStates as any[];
    expect(deck).toMatchObject({ Name: 'DeckCustom', DeckIDs: [100, 100] });
  });
});
