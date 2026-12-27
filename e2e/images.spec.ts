import { App, expect, test } from './app';

test('images are kept after a reload and can be deleted', async ({ app }) => {
  await app.openTab('Images');
  const names = Array.from({ length: 60 }, (_, i) => `${String(i).padStart(2, '0')}.png`);
  await app.uploadImages(names.map(name => ({ name })));
  await expect(app.imageNames).toHaveCount(60);
  await app.page.reload();
  await app.openTab('Images');
  await expect(app.imageNames).toHaveCount(60);
  expect((await app.imageNames.allInnerTexts()).sort()).toEqual(names);

  await app.page.locator('app-images-library .danger').first().click();
  await expect(app.imageNames).toHaveCount(59);
  await app.page.reload();
  await app.openTab('Images');
  await expect(app.imageNames).toHaveCount(59);
  expect(app.messages).toEqual([]);
});

test('files that are not images are refused by name', async ({ app }) => {
  await app.openTab('Images');
  await app.uploadImages([
    { name: 'notes.txt', content: Buffer.from('hi'), type: 'text/plain' },
    { name: 'good.png' },
    { name: 'empty.png', content: Buffer.alloc(0) },
    { name: 'renamed.png', content: Buffer.from('not a picture') },
    { name: 'drawing.svg', content: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'), type: 'image/svg+xml' }
  ]);
  await expect.poll(() => app.messages).toHaveLength(1);
  expect(app.messages[0]).toContain('notes.txt, empty.png, renamed.png');
  await expect(app.imageNames).toHaveText(['good.png', 'drawing.svg']);
});

test('two tabs keep the images uploaded in both', async ({ context }) => {
  const a = await App.open(context);
  const b = await App.open(context);
  for (const [app, name] of [[a, 'a.png'], [b, 'b.png']] as const) {
    await app.openTab('Images');
    await app.uploadImages([{ name }]);
    await expect(app.imageNames).toHaveText([name]);
  }
  await a.page.reload();
  await a.openTab('Images');
  await expect(a.imageNames).toHaveText(['a.png', 'b.png']);
});

test('images saved by older versions are kept', async ({ app }) => {
  await app.page.evaluate(() =>
    localStorage.setItem('savedImages', JSON.stringify([{ id: 5, name: 'old.png', dataUrl: 'data:,', createdAt: '2025-01-01T00:00:00Z' }]))
  );
  await app.page.reload();
  await app.openTab('Images');
  await app.uploadImages([{ name: 'new.png' }]);
  await expect(app.imageNames).toHaveText(['old.png', 'new.png']);
  await app.page.locator('app-images-library .danger').first().click();
  await expect(app.imageNames).toHaveText(['new.png']);
});

test('without IndexedDB, images are saved elsewhere and a full storage is reported', async ({ context }) => {
  await context.addInitScript(() => Object.defineProperty(window, 'indexedDB', { value: undefined }));
  const app = await App.open(context);
  await app.openTab('Images');
  const huge = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><!--${'x'.repeat(6_000_000)}--></svg>`);
  await app.uploadImages([{ name: 'huge.svg', content: huge, type: 'image/svg+xml' }, { name: 'ok.png' }]);
  await expect.poll(() => app.messages).toHaveLength(1);
  expect(app.messages[0]).toContain('huge.svg');
  expect(app.messages[0]).not.toContain('ok.png');
  await app.page.reload();
  await app.openTab('Images');
  await expect(app.imageNames).toHaveText(['ok.png']);
});
