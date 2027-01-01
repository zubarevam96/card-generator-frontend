import { readFileSync } from 'node:fs';
import { Download } from '@playwright/test';
import { App, canvasFile, expect, test } from './app';

/** A card of one colour with a different corner, so that a shifted or cropped cell shows. */
const HTML =
  '<div style="height: 100%; box-sizing: border-box; background: {{color="#000000"}}; border-top: 20px solid {{top="#ffffff"}}">' +
  '<svg width="100" height="100"><defs><linearGradient id="g"><stop stop-color="{{top="#ffffff"}}"/></linearGradient></defs>' +
  '<rect width="100" height="100" fill="url(#g)"/></svg></div>';

const card = (i: number) => ({ color: `#${(i * 3).toString(16).padStart(2, '0')}4080`, top: '#ff0000' });

/** Collect the files that `run` downloads, by name. */
async function download(app: App, count: number, run: () => Promise<any>) {
  const downloads: Download[] = [];
  app.page.on('download', item => downloads.push(item));
  const result = await run();
  await expect.poll(() => downloads.length).toBe(count);
  const files: Record<string, Buffer> = {};
  for (const item of downloads) files[item.suggestedFilename()] = readFileSync(await item.path());
  return { files, result };
}

/** The size of a PNG, and its colours at the given points. */
const readPng = (app: App, png: Buffer, points: number[][] = []) =>
  app.page.evaluate(
    async ([data, at]) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      const colors = at.map(([x, y]) =>
        '#' + [...context.getImageData(x, y, 1, 1).data].slice(0, 3).map(v => v.toString(16).padStart(2, '0')).join('')
      );
      return { width: image.width, height: image.height, colors };
    },
    [png.toString('base64'), points] as const
  );

test('an agent can export a deck whose file and images agree', async ({ app }) => {
  // 71 cards need two sheets, and one more card is the back.
  await app.importCanvas(canvasFile({ html: HTML, cards: Array.from({ length: 72 }, (_, i) => card(i)) }));
  const { files, result } = await download(app, 4, () =>
    app.page.evaluate(async () => {
      const api = (window as any).cardGenerator;
      const { cards } = await api.get_state();
      return api.export_tts({
        deckName: 'My deck',
        imageBaseUrl: 'https://x.test/decks',
        cards: cards.slice(0, 71).map((item: any, i: number) => ({ cardId: item.id, copies: i === 1 ? 3 : 1 })),
        backCardId: cards[71].id,
        maxSheetSize: 2048
      });
    })
  );
  expect(result.downloaded).toEqual(['My-deck-back.png', 'My-deck-1.png', 'My-deck-2.png', 'My-deck.json']);
  expect(Object.keys(files).sort()).toEqual([...result.downloaded].sort());
  expect(result).toMatchObject({ cards: 73, missingImages: [] });

  const [deck] = JSON.parse(files['My-deck.json'].toString()).ObjectStates;
  expect(deck.Nickname).toBe('My deck');
  expect(deck.DeckIDs).toHaveLength(73);
  expect(deck.DeckIDs.slice(0, 5)).toEqual([100, 101, 101, 101, 102]);
  expect(deck.ContainedObjects.map((item: any) => item.CardID)).toEqual(deck.DeckIDs);

  // Follow every card from the deck to its cell, as the game does.
  const sheets: Record<string, any> = {};
  const points: Record<string, number[][]> = {};
  const expected: Record<string, string[]> = {};
  for (const [key, sheet] of Object.entries<any>(deck.CustomDeck)) {
    const file = sheet.FaceURL.replace('https://x.test/decks/', '');
    const { width, height } = await readPng(app, files[file]);
    expect(Math.max(width, height)).toBeLessThanOrEqual(2048);
    expect(width % sheet.NumWidth).toBe(0);
    expect(height % sheet.NumHeight).toBe(0);
    expect(width / sheet.NumWidth / (height / sheet.NumHeight)).toBeCloseTo(250 / 350, 1);
    sheets[key] = { ...sheet, file, cellWidth: width / sheet.NumWidth, cellHeight: height / sheet.NumHeight };
    points[key] = [];
    expected[key] = [];
  }
  for (const item of deck.ContainedObjects) {
    const key = Math.floor(item.CardID / 100);
    const { NumWidth, cellWidth, cellHeight } = sheets[key];
    const x = (item.CardID % 100 % NumWidth) * cellWidth;
    const y = Math.floor((item.CardID % 100) / NumWidth) * cellHeight;
    const number = Number(item.Nickname.replace('Card ', '')) - 1;
    // The outermost pixels: a gap, a border or a cut guide would change them.
    points[key].push([x, y], [x + cellWidth - 1, y], [x, y + cellHeight - 1], [x + cellWidth - 1, y + cellHeight - 1]);
    expected[key].push('#ff0000', '#ff0000', card(number).color, card(number).color);
  }
  for (const key of Object.keys(sheets)) {
    expect((await readPng(app, files[sheets[key].file], points[key])).colors).toEqual(expected[key]);
  }

  // The gradient of the inline SVG is drawn, and the back is the last card at the full scale.
  const back = await readPng(app, files['My-deck-back.png'], [[150, 200], [740, 1040]]);
  expect(back).toEqual({ width: 750, height: 1050, colors: ['#ff0000', card(71).color] });
  await expect(app.cards).toHaveCount(72);
  expect(app.errors).toEqual([]);
});

test('an image that cannot be loaded is reported, and a wrong setting downloads nothing', async ({ app, context }) => {
  await context.route('https://images.test/**', route => route.abort());
  await app.importCanvas(canvasFile({ html: '<img src="https://images.test/a.png">', cards: [{}] }));
  const { files, result } = await download(app, 3, () =>
    app.page.evaluate(async () => {
      const api = (window as any).cardGenerator;
      const refused = await api.export_tts({ imageBaseUrl: 'images' }).catch((e: Error) => e.message);
      return { refused, deck: await api.export_tts({ imageBaseUrl: 'C:/Games', filename: 'one' }) };
    })
  );
  expect(result.refused).toContain('imageBaseUrl');
  expect(result.deck.missingImages).toEqual(['https://images.test/a.png']);
  expect(JSON.parse(files['one.json'].toString()).ObjectStates[0]).toMatchObject({ Name: 'Card', CardID: 100 });
});

test('a deck can be exported from the window', async ({ app }) => {
  await expect(app.button('Export to TTS')).toBeDisabled();
  await app.importCanvas(canvasFile({ cards: [{ title: 'A' }, { title: 'B' }, { title: 'C' }] }));
  await app.button('Export to TTS').click();
  await app.button('Download deck').click();
  await expect(app.page.locator('app-tts-export .message')).toContainText('absolute folder');

  await app.page.getByLabel('Folder or web address').fill('C:\\Games');
  await app.page.getByLabel('Card back').selectOption('Card 3');
  await app.button('Set all to 0').click();
  await expect(app.page.getByRole('spinbutton', { name: 'Card 2' })).toHaveValue('0');
  await app.page.getByRole('spinbutton', { name: 'Card 1' }).fill('2');
  const { files } = await download(app, 3, () => app.button('Download deck').click());
  await expect(app.page.locator('app-tts-export .message')).toContainText('Downloaded: Spells-back.png');
  const [deck] = JSON.parse(files['Spells.json'].toString()).ObjectStates;
  expect(deck.ContainedObjects.map((item: any) => item.Nickname)).toEqual(['Card 1', 'Card 1']);
  expect(deck.CustomDeck[1].FaceURL).toBe('file:///C:/Games/Spells-1.png');
  await app.button('Close').click();
  await expect(app.page.locator('app-tts-export')).toHaveCount(0);
  expect(app.errors).toEqual([]);
});
