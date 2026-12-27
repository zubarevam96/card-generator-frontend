import { Canvas } from './canvas.model';
import { Card } from './card.model';

const render = (html: string, variables = {}, fontSizes = {}) =>
  new Card('Card', html, 't', 'c', 'id', variables, fontSizes).renderedHtml;

describe('Card.renderedHtml', () => {
  it('fills in values', () => expect(render('<b>{{title}}</b>', { title: 'Spark' })).toBe('<b>Spark</b>'));
  it.each([
    ['double quotes', '{{a="x y"}}', 'x y'],
    ['single quotes', "{{a='x'}}", 'x'],
    ['a number', '{{a=3}}', '3'],
    ['a Cyrillic name', '{{имя="Огонь"}}', 'Огонь']
  ])('uses a default in %s', (_case, html, expected) => expect(render(html)).toBe(expected));
  it('prefers an empty value over the default', () => expect(render('{{a="x"}}', { a: '' })).toBe(''));
  it('shows nothing for a missing value without a default', () => expect(render('[{{a}}]')).toBe('[]'));
  it('leaves malformed placeholders as they are', () => {
    expect(render('{{a="x}} {b} {{}}', { a: '1', b: '2' })).toBe('{{a="x}} {b} {{}}');
  });
  it('inserts values with $ signs literally', () => expect(render('{{a}}', { a: '$& $1' })).toBe('$& $1'));
  it('wraps values that have a font size', () => {
    expect(render('{{a}}', { a: 'x' }, { a: 20 })).toContain('font-size: 20px');
    expect(render('{{a}}', { a: '<p>x</p>' }, { a: 20 })).toMatch(/^<div/);
  });
});

describe('Canvas.layoutError', () => {
  const withSizes = (sizes: Partial<Canvas>) => Object.assign(new Canvas(), sizes);

  it('is null for a new canvas, which is A4', () => {
    const canvas = new Canvas();
    expect(canvas.layoutError).toBeNull();
    expect([canvas.canvasWidth, canvas.canvasHeight]).toEqual([794, 1123]);
  });
  it('allows cleared distances', () => {
    expect(withSizes({ distanceBetweenCards: null as any, distanceFromBorders: null as any }).layoutError).toBeNull();
  });
  it.each([
    { cardWidth: 0 },
    { cardHeight: null as any },
    { canvasWidth: -1 },
    { canvasHeight: NaN },
    { cardWidth: 'wide' as any }
  ])('rejects %o', sizes => expect(withSizes(sizes).layoutError).toContain('greater than 0'));
  it.each([{ distanceBetweenCards: -1 }, { distanceFromBorders: -1 }])('rejects %o', sizes =>
    expect(withSizes(sizes).layoutError).toContain('negative')
  );
});
