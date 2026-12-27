import { parseJson, readCanvasImport, readTemplateImport } from './import-validation';

const template = { id: 't', name: 'Spell', templateHtml: '<b>{{title="Name"}}</b>' };
const card = { name: 'Spark', templateId: 't', variables: { title: 'Spark' }, variableFontSizes: { title: 20 } };
const canvasFile = (changes: object = {}) => ({
  type: 'canvas',
  version: 1,
  canvas: { name: 'Spells', cardWidth: 250 },
  templates: [template],
  cards: [card],
  ...changes
});

describe('readCanvasImport', () => {
  it('accepts an exported canvas', () => {
    const result = readCanvasImport(canvasFile());
    expect(result.canvas.name).toBe('Spells');
    expect(result.templates).toHaveLength(1);
    expect(result.cards[0]).toMatchObject(card);
  });

  it.each([
    ['a file without templates and cards', { canvas: { name: 'Empty' } }],
    ['a canvas without a wrapper', { name: 'Bare', cardWidth: 100 }],
    ['cleared sizes, which are saved as null', { canvas: { cardWidth: null, distanceBetweenCards: null } }],
    ['a size of 0', { canvas: { distanceFromBorders: 0 } }],
    ['cards without a name', { canvas: {}, templates: [template], cards: [{ templateId: 't' }] }]
  ])('accepts %s', (_case, payload) => {
    expect(() => readCanvasImport(payload)).not.toThrow();
  });

  it('turns number variables into text and drops font sizes that have no effect', () => {
    const file = canvasFile({
      cards: [{ ...card, variables: { cost: 3 }, variableFontSizes: { a: 0, b: -5, c: null, d: 12 } }]
    });
    expect(readCanvasImport(file).cards[0]).toMatchObject({ variables: { cost: '3' } });
    expect(readCanvasImport(file).cards[0].variableFontSizes).toEqual({ d: 12 });
  });

  it.each([
    ['null', null, 'not a canvas file'],
    ['a list', [], 'not a canvas file'],
    ['a number', 7, 'not a canvas file'],
    ['text', 'canvas', 'not a canvas file'],
    ['an unrelated object', { hello: 1 }, 'not a canvas file'],
    ['a canvas that is a list', { canvas: [] }, 'not a canvas file'],
    ['a template file', { type: 'template', template }, 'Templates panel'],
    ['a card file', { type: 'card', card }, 'Templates panel'],
    ['a size that is text', canvasFile({ canvas: { cardWidth: 'wide' } }), 'cardWidth'],
    ['a negative size', canvasFile({ canvas: { cardHeight: -5 } }), 'cardHeight'],
    ['a canvas name that is a number', canvasFile({ canvas: { name: 5 } }), 'Canvas: name'],
    ['templates that are not a list', canvasFile({ templates: {} }), 'templates must be a list'],
    ['cards that are not a list', canvasFile({ cards: 'x' }), 'cards must be a list'],
    ['a template that is null', canvasFile({ templates: [null] }), 'Template 1'],
    ['template HTML that is a number', canvasFile({ templates: [{ templateHtml: 5 }] }), 'templateHtml'],
    ['a second card that is null', canvasFile({ cards: [card, null] }), 'Card 2'],
    ['a card name that is a number', canvasFile({ cards: [{ ...card, name: 5 }] }), 'Card 1: name'],
    ['variables that are a list', canvasFile({ cards: [{ ...card, variables: ['a'] }] }), 'variables'],
    ['a variable that is an object', canvasFile({ cards: [{ ...card, variables: { a: {} } }] }), 'variables'],
    ['a font size that is text', canvasFile({ cards: [{ ...card, variableFontSizes: { a: '12' } }] }), 'variableFontSizes']
  ])('rejects %s', (_case, payload, message) => {
    expect(() => readCanvasImport(payload)).toThrow(message);
  });
});

describe('readTemplateImport', () => {
  it.each([
    ['a template with cards', { type: 'template', template, cards: [card] }],
    ['a template without a wrapper', template],
    ['a card with its template', { type: 'card', template, card }],
    ['a card with its own HTML', { type: 'card', card: { ...card, templateHtml: '<b></b>' } }]
  ])('accepts %s', (_case, payload) => {
    expect(() => readTemplateImport(payload)).not.toThrow();
  });

  it.each([
    ['null', null, 'not a template file'],
    ['a number', 42, 'not a template file'],
    ['an empty object', {}, 'not a template file'],
    ['a canvas file', canvasFile(), 'canvas file'],
    ['a card file without a card', { type: 'card' }, 'Card is not valid'],
    ['a card without any HTML', { type: 'card', card }, 'templateHtml is missing'],
    ['template HTML that is a number', { template: { templateHtml: 5 } }, 'templateHtml must be text'],
    ['a broken linked card', { template, cards: [{ name: 5 }] }, 'Card 1: name']
  ])('rejects %s', (_case, payload, message) => {
    expect(() => readTemplateImport(payload)).toThrow(message);
  });
});

describe('parseJson', () => {
  it('parses JSON', () => expect(parseJson('{"a":1}')).toEqual({ a: 1 }));
  it.each(['', '{oops', '[1,'])('explains that %j is not JSON', text => {
    expect(() => parseJson(text)).toThrow('not valid JSON');
  });
});
