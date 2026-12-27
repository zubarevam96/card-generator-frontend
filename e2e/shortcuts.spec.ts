import { canvasFile, expect, test } from './app';

test.beforeEach(async ({ app }) => {
  await app.importCanvas();
  await app.cards.first().click();
});

test('a card can be copied and pasted', async ({ app }) => {
  await app.page.keyboard.press('Control+c');
  await expect.poll(() => app.clipboard()).toContain('"type": "card"');
  await app.page.keyboard.press('Control+v');
  await expect(app.cards).toHaveText(['Fireball', 'Ice', 'Fireball']);
  await expect(app.templates).toHaveCount(1);
});

test('several cards can be cut and pasted', async ({ app }) => {
  await app.cards.nth(1).click({ modifiers: ['Control'] });
  await app.page.keyboard.press('Control+x');
  await expect(app.cards).toHaveCount(0);
  await app.page.keyboard.press('Control+v');
  await expect(app.cards).toHaveText(['Fireball', 'Ice']);
});

test('pasting anything else changes nothing', async ({ app }) => {
  const before = [await app.saved('savedTemplates'), await app.saved('savedCards')].map(list => list.length);
  for (const text of ['42', 'null', '{}', '[]', '"text"', 'plain text', '[null]', '{"type":"card"}', canvasFile()]) {
    await app.setClipboard(text);
    await app.page.keyboard.press('Control+v');
    await app.page.waitForTimeout(50);
  }
  expect([await app.saved('savedTemplates'), await app.saved('savedCards')].map(list => list.length)).toEqual(before);
  expect(app.errors).toEqual([]);
});

test('shortcuts in a text field belong to the text', async ({ app }) => {
  await app.value.click();
  await app.page.keyboard.press('Control+a');
  await app.page.keyboard.press('Control+x');
  await expect(app.value).toHaveValue('');
  await expect(app.cards).toHaveCount(2);
  expect(await app.clipboard()).toBe('Fireball');
});

test('without a selection, copying leaves the clipboard alone', async ({ app }) => {
  await app.page.locator('.canvas-title').click();
  await app.setClipboard('mine');
  await app.page.keyboard.press('Control+c');
  await app.page.waitForTimeout(100);
  expect(await app.clipboard()).toBe('mine');
});

// Known bugs. These tests are expected to fail; remove `.fail` once the bug is fixed.

test.fail('cutting in the JSON window does not delete the selected card', async ({ app }) => {
  await app.button('Export JSON').click();
  await app.page.locator('app-canvas-block .CodeMirror').click();
  await app.page.keyboard.press('Control+x');
  await app.page.waitForTimeout(300);
  await expect(app.cards).toHaveCount(2, { timeout: 500 });
});

test.fail('copying works with a Russian keyboard layout', async ({ app }) => {
  await app.setClipboard('old');
  await app.page.evaluate(() =>
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'с', code: 'KeyC', ctrlKey: true, bubbles: true }))
  );
  await app.page.waitForTimeout(300);
  expect(await app.clipboard()).toContain('"type": "card"');
});
