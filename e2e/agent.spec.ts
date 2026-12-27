import { expect, test } from './app';

test('an agent can create cards and download them, but not run scripts', async ({ app }) => {
  const download = app.page.waitForEvent('download');
  const result = await app.page.evaluate(async () => {
    const api = (window as any).cardGenerator;
    const { templateId } = await api.create_template({ name: 'Spell', templateHtml: '<b>{{title="Name"}}</b>' });
    await api.create_cards({ templateId, cards: [{ name: 'A', variables: { title: 'Fireball' } }] });
    const hidden = '<noscript><p title="</noscript><img src=x onerror=window.scriptRan=true>"></p></noscript>';
    const refused = await api.create_template({ name: 'Bad', templateHtml: hidden }).catch((e: Error) => e.message);
    return { refused, pdf: await api.export_pdf({ filename: 'spells' }) };
  });
  expect(result.refused).toContain('not allowed');
  expect(result.pdf).toEqual({ downloaded: 'spells.pdf', cards: 1, missingImages: [] });
  expect((await download).suggestedFilename()).toBe('spells.pdf');
  await expect(app.cards).toHaveText(['Fireball']);
  expect(await app.page.evaluate(() => (window as any).scriptRan)).toBeUndefined();
});
