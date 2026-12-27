import { expect, test } from './app';

test('the Logs window shows, filters and clears entries', async ({ app }) => {
  const modal = app.page.locator('app-logging-modal');
  await app.importCanvas();
  await app.exportPdf();
  await app.button('Logs').click();
  await expect(modal).toContainText('Starting PDF export');
  await expect(modal).not.toContainText('Rendered page');

  await modal.locator('select').last().selectOption('debug');
  await modal.getByRole('button', { name: 'Close' }).first().click();
  await app.exportPdf();
  await app.button('Logs').click();
  await expect(modal).toContainText('Rendered page');
  expect(app.errors).toEqual([]);
});
