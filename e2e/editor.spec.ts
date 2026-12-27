import { App, expect, serveCodeMirror, test } from './app';

test('typing a broken placeholder does not lose card values', async ({ app }) => {
  await app.importCanvas();
  await app.editTemplate();
  await app.editor.click();
  await app.page.keyboard.press('Control+Home');
  for (let i = 0; i < 16; i += 1) await app.page.keyboard.press('ArrowRight'); // before the closing quote
  await app.page.keyboard.press('Delete');
  await expect(app.cards.first()).not.toHaveText('Fireball');
  await app.page.keyboard.type('"');
  await expect(app.cards).toHaveText(['Fireball', 'Ice']);
});

test('the editor opens the first time, even on a slow connection', async ({ context }) => {
  await serveCodeMirror(context, 'slowly');
  const app = await App.open(context);
  await app.importCanvas();
  await app.editTemplate();
  await app.closeTemplate();
  await app.editTemplate();
  await expect(app.editor).toHaveCount(1);
  await expect(app.editor).toContainText('{{title="Name"}}');
});

test('without a connection it says so, and works on the next try', async ({ context }) => {
  await serveCodeMirror(context, 'never');
  const app = await App.open(context);
  await app.importCanvas();
  await app.editTemplate();
  const message = app.page.getByText('The editor could not be loaded');
  await expect(message).toBeVisible();
  await expect(app.editor).toHaveCount(0);

  await serveCodeMirror(context);
  await app.closeTemplate();
  await app.editTemplate();
  await expect(app.editor).toBeVisible();
  await expect(message).toBeHidden();
});
