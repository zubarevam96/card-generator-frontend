type Json = any;

const SIZE_KEYS = [
  'cardWidth',
  'cardHeight',
  'canvasWidth',
  'canvasHeight',
  'distanceBetweenCards',
  'distanceFromBorders'
];

/**
 * Check a canvas file before anything is saved, so that a bad file cannot be imported halfway.
 * Returns the parts to import, or throws an Error whose message can be shown to the user.
 */
export function readCanvasImport(payload: unknown): { canvas: Json; templates: Json[]; cards: Json[] } {
  if (!isRecord(payload)) throw new Error('This is not a canvas file.');
  if (payload['type'] === 'template' || payload['type'] === 'card') {
    throw new Error(`This is a ${payload['type']} file. Import it from the Templates panel.`);
  }

  // A canvas can also be given on its own, without a wrapper.
  const canvas = payload['canvas'] ?? payload;
  if (!isRecord(canvas) || (canvas === payload && !SIZE_KEYS.some(key => key in canvas))) {
    throw new Error('This is not a canvas file.');
  }

  checkText(canvas, 'name', 'Canvas');
  for (const key of SIZE_KEYS) {
    const size = canvas[key] ?? 0; // A cleared size field is saved as null
    if (!Number.isFinite(size) || size < 0) {
      throw new Error(`Canvas: ${key} must be a number that is not negative.`);
    }
  }

  return {
    canvas,
    templates: readList(payload, 'templates').map((item, i) => readTemplate(item, `Template ${i + 1}`)),
    cards: readList(payload, 'cards').map((item, i) => readCard(item, `Card ${i + 1}`))
  };
}

/** The same for a file with one template and its cards, or with a single card. */
export function readTemplateImport(payload: unknown): Json {
  if (!isRecord(payload)) throw new Error('This is not a template file.');
  if (payload['type'] === 'canvas' || 'canvas' in payload) {
    throw new Error('This is a canvas file. Import it with "Import JSON" above the canvas.');
  }

  if (payload['type'] === 'card') {
    const card = readCard(payload['card'], 'Card');
    const template = payload['template'] == null ? undefined : readTemplate(payload['template'], 'Template');
    if (!template && typeof card['templateHtml'] !== 'string') {
      throw new Error('Card: templateHtml is missing.');
    }
    return { ...payload, card, template };
  }

  // A template can also be given on its own, without a wrapper.
  const template = payload['template'] ?? payload;
  if (!isRecord(template) || template['templateHtml'] === undefined) {
    throw new Error('This is not a template file.');
  }
  return {
    ...payload,
    template: readTemplate(template, 'Template'),
    cards: readList(payload, 'cards').map((item, i) => readCard(item, `Card ${i + 1}`))
  };
}

export function parseJson(json: string): unknown {
  try {
    return JSON.parse(json);
  } catch {
    throw new Error('The text is not valid JSON.');
  }
}

export function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readList(payload: Json, key: string): unknown[] {
  const list = payload[key] ?? [];
  if (!Array.isArray(list)) throw new Error(`${key} must be a list.`);
  return list;
}

function readTemplate(value: unknown, label: string): Json {
  if (!isRecord(value)) throw new Error(`${label} is not valid.`);
  checkText(value, 'name', label);
  checkText(value, 'templateHtml', label);
  return { ...value, variables: readVariables(value, label) };
}

function readCard(value: unknown, label: string): Json {
  if (!isRecord(value)) throw new Error(`${label} is not valid.`);
  checkText(value, 'name', label);
  checkText(value, 'templateHtml', label);

  const fontSizes = value['variableFontSizes'] ?? {};
  if (!isRecord(fontSizes) || Object.values(fontSizes).some(size => size !== null && typeof size !== 'number')) {
    throw new Error(`${label}: variableFontSizes must contain numbers.`);
  }
  return {
    ...value,
    variables: readVariables(value, label),
    // Older versions could save sizes of 0 and below, which have no effect.
    variableFontSizes: Object.fromEntries(Object.entries(fontSizes).filter(([, size]) => size > 0))
  };
}

function readVariables(value: Json, label: string): Record<string, string> {
  const variables = value['variables'] ?? {};
  if (!isRecord(variables) || Object.values(variables).some(v => !['string', 'number'].includes(typeof v))) {
    throw new Error(`${label}: variables must contain text or numbers.`);
  }
  return Object.fromEntries(Object.entries(variables).map(([key, v]) => [key, String(v)]));
}

function checkText(value: Json, key: string, label: string): void {
  if (value[key] != null && typeof value[key] !== 'string') {
    throw new Error(`${label}: ${key} must be text.`);
  }
}
