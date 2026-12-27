import { App, canvasFile, expect, test } from './app';

const TOO_LARGE = 'A'.repeat(6_000_000);

test.describe('when the browser storage is full', () => {
  test('a warning shows, leaving asks first, and saving resumes once there is room', async ({ app }) => {
    await app.importCanvas();
    await app.cards.first().click();
    await expect(app.warning).toHaveCount(0);
    await app.value.fill(TOO_LARGE);
    await expect(app.warning).toContainText('not saved');

    await app.value.fill('Small');
    await expect(app.warning).toHaveCount(0);
    await app.page.reload();
    expect(app.messages).not.toContain('beforeunload');
    expect((await app.saved('savedCards'))[0].variables.title).toBe('Small');

    await app.selectCanvas('Spells');
    await app.cards.first().click();
    await app.value.fill(TOO_LARGE);
    await expect(app.warning).toBeVisible();
    await app.page.reload();
    expect(app.messages).toContain('beforeunload');
    expect((await app.saved('savedCards'))[0].variables.title).toBe('Small');
  });
});

test.describe('damaged saved data', () => {
  for (const key of ['savedCanvases', 'savedTemplates', 'savedCards']) {
    test(`in ${key} does not stop the app from starting`, async ({ app }) => {
      await app.importCanvas();
      await app.waitUntilSaved(); // or the app would repair the data before it is reloaded
      await app.page.evaluate(k => localStorage.setItem(k, '[{"broken'), key);
      await app.page.goto('/');
      await expect(app.canvasTabs.first()).toBeVisible();
      await expect(app.warning).toContainText('damaged');
      await app.warning.getByRole('button', { name: 'Close' }).click();
      await expect(app.warning).toHaveCount(0);
      await app.button('+').click();
      expect(app.errors).toEqual([]);
      await app.page.reload();
      await expect(app.warning).toHaveCount(0);
    });
  }
});

test.describe('two open tabs', () => {
  let a: App;
  let b: App;
  test.beforeEach(async ({ context }) => {
    a = await App.open(context);
    await a.importCanvas();
    b = await App.open(context);
    await b.selectCanvas('Spells');
    await expect(b.cards).toHaveCount(2);
  });

  test('keep the cards added in both', async () => {
    await a.button('Add card').click();
    await expect(b.cards).toHaveCount(3);
    await b.button('Add card').click();
    await expect(a.cards).toHaveCount(4);
    expect(await a.saved('savedCards')).toHaveLength(4);
  });

  test('show the same open card, and keep edits to different cards', async () => {
    await a.cards.first().click();
    await b.cards.first().click();
    await a.value.fill('Meteor');
    await expect(b.value).toHaveValue('Meteor');
    await b.cards.nth(1).click();
    await b.value.fill('Frost');
    await expect(a.cards).toHaveText(['Meteor', 'Frost']);
    await expect(a.value).toHaveValue('Meteor');
  });

  test('do not answer each other forever when the same template is open', async () => {
    await a.editTemplate();
    await b.editTemplate();
    await a.editor.click();
    await a.page.keyboard.press('Control+End');
    await a.page.keyboard.type('<i>hello</i>');
    await expect(b.editor).toContainText('<i>hello</i>');
    await a.waitUntilSaved();
    for (const { page } of [a, b]) {
      await page.evaluate(() => {
        (window as any).writes = 0;
        addEventListener('storage', () => (window as any).writes++);
      });
    }
    await a.page.waitForTimeout(1000);
    expect(await a.page.evaluate(() => (window as any).writes)).toBe(0);
    expect(await b.page.evaluate(() => (window as any).writes)).toBe(0);
  });

  test('close what was deleted in the other', async () => {
    await b.cards.first().click();
    await a.button('Delete').click();
    await expect(b.templates).toHaveCount(0);
    await a.canvasTabs.filter({ hasText: 'Spells' }).locator('.delete').click();
    await expect(b.canvasTabs).toHaveCount(1);
    await expect(b.canvasTabs).toHaveClass(/active/);
    await expect(b.value).toHaveCount(0);
  });

  test('do not discard work that could not be saved', async () => {
    await a.cards.first().click();
    await a.value.fill(TOO_LARGE);
    await expect(a.warning).toBeVisible();
    await b.cards.nth(1).click();
    await b.value.fill('Frost');
    await a.page.waitForTimeout(300);
    expect((await a.value.inputValue()).length).toBe(TOO_LARGE.length);
  });
});

test('importing works in a canvas of its own', async ({ app }) => {
  await app.importCanvas();
  await app.importCanvas(canvasFile({ cards: [{ title: 'Other' }] }));
  await expect(app.cards).toHaveText('Other');
  await app.canvasTabs.nth(1).locator('.tab-name').click();
  await expect(app.cards).toHaveText(['Fireball', 'Ice']);
});
