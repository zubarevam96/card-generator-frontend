import { canvasFile, expect, test } from './app';

const RUN = 'window.scriptRan = true';
const scriptRan = () => (window as any).scriptRan === true;

const ATTACKS: Record<string, string> = {
  'an image error handler': `<img src=x onerror="${RUN}">`,
  'an iframe': `<iframe srcdoc="<script>parent.scriptRan = true</script>"></iframe>`,
  'a details handler': `<details open ontoggle="${RUN}">x</details>`,
  'an animation handler': `<style>@keyframes a{}</style><p style="animation: a" onanimationstart="${RUN}">x</p>`
};

for (const [name, html] of Object.entries(ATTACKS)) {
  test(`${name} runs on an ordinary page but not in a card`, async ({ app, context }) => {
    // Without this, the test would also pass for an attack that never works.
    const ordinary = await context.newPage();
    await ordinary.goto('/images');
    await ordinary.evaluate(content => (document.body.innerHTML = content), html);
    await expect.poll(() => ordinary.evaluate(scriptRan)).toBe(true);
    await ordinary.close();

    await app.page.bringToFront();
    await app.importCanvas(canvasFile({ html: html.replaceAll('"', "'"), cards: [{}] }));
    await app.importCanvas(canvasFile({ cards: [{ title: html }] }));
    await app.exportPdf();
    await app.editTemplate();
    await expect(app.page.locator('.modal-card')).toBeVisible();
    expect(await app.page.evaluate(scriptRan)).toBe(false);
  });
}

test('a value cannot break out of the attribute it is placed in', async ({ app }) => {
  await app.importCanvas(canvasFile({ html: '<img src="{{url="x"}}">', cards: [{ url: `x" onerror="${RUN}` }] }));
  await expect(app.cards.locator('img')).toHaveCount(1);
  await app.page.waitForTimeout(300);
  expect(await app.page.evaluate(scriptRan)).toBe(false);
});

test('a script link in a card does nothing', async ({ app }) => {
  await app.importCanvas(canvasFile({ cards: [{ title: `<a href="javascript:void(${RUN})">click</a>` }] }));
  await app.cards.getByText('click').click();
  expect(await app.page.evaluate(scriptRan)).toBe(false);
});

test('an alias preview is safe and keeps its styling', async ({ app }) => {
  await app.openTab('Aliases');
  await app.page.locator('.add-btn').click();
  await app.page.getByPlaceholder('e.g., Rare Badge').fill('Rare');
  await app.page.locator('.form-section textarea').fill(`<b style="color: rgb(1, 2, 3)">Rare</b><img src=x onerror="${RUN}">`);
  await app.button('Save Text').click();
  await expect(app.page.locator('.alias-preview b')).toHaveCSS('color', 'rgb(1, 2, 3)');
  await app.page.waitForTimeout(300);
  expect(await app.page.evaluate(scriptRan)).toBe(false);
});
