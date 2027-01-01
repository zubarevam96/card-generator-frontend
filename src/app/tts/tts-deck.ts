/**
 * The Tabletop Simulator (TTS) deck format: sheet layout, card ids, image addresses and the saved
 * object JSON. Nothing here touches the page; TtsExportService does the rendering.
 *
 * A sheet is one image that TTS slices into a grid of equal cells. Its last cell is reserved: TTS
 * can show it instead of a card that the player may not see.
 */

const MIN_SIDE = 2;
const MAX_COLUMNS = 10;
const MAX_ROWS = 7;
export const MAX_CARDS_PER_SHEET = MAX_COLUMNS * MAX_ROWS - 1;
export const MAX_DECK_SIZE = 1000;

/** TTS recommends images of at most 4096 px. Larger ones do not load on every computer. */
export const DEFAULT_MAX_SHEET_SIZE = 4096;
export const DEFAULT_SCALE = 3;

export type TtsImageFormat = 'png' | 'jpeg';

/** What the caller asks for. Every export of one deck has the same settings for all of its sheets. */
export interface TtsSettings {
  deckName: string;
  /** Start of the file names; made from the deck name when left out. */
  filename?: string;
  /** Where the images will be: an http(s) address or an absolute local folder. */
  imageBaseUrl: string;
  /** Image pixels per card pixel. Lowered for sheets that would exceed maxSheetSize. */
  scale?: number;
  maxSheetSize?: number;
  cardsPerSheet?: number;
  format?: TtsImageFormat;
}

export interface TtsSheet {
  /** Index of the first card of this sheet in the whole deck. */
  start: number;
  count: number;
  columns: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
  file: string;
  url: string;
}

export interface TtsPlan {
  deckName: string;
  format: TtsImageFormat;
  jsonFile: string;
  back: { file: string; url: string; width: number; height: number };
  sheets: TtsSheet[];
}

/** Check the settings, and decide on the sheets and on the name and address of every image. */
export function planDeck(
  settings: TtsSettings,
  copies: number[],
  cardWidth: number,
  cardHeight: number,
): TtsPlan {
  const deckName = settings.deckName?.trim();
  if (!deckName) throw new Error('deckName must not be empty');
  checkCopies(copies);
  if (!(cardWidth > 0 && cardHeight > 0 && Number.isFinite(cardWidth * cardHeight))) {
    throw new Error('Card width and height must be greater than 0');
  }
  const scale = inRange('scale', settings.scale ?? DEFAULT_SCALE, 0.5, 8);
  const maxSize = wholeNumber('maxSheetSize', settings.maxSheetSize ?? DEFAULT_MAX_SHEET_SIZE, 512, 8192);
  const perSheet = wholeNumber('cardsPerSheet', settings.cardsPerSheet ?? MAX_CARDS_PER_SHEET, 1, MAX_CARDS_PER_SHEET);
  const format = settings.format ?? 'png';
  if (format !== 'png' && format !== 'jpeg') throw new Error('format must be png or jpeg');
  const extension = format === 'jpeg' ? 'jpg' : 'png';
  const filename = settings.filename === undefined ? fileNameFrom(deckName) : checkFileName(settings.filename);
  const address = imageAddress(settings.imageBaseUrl);
  const image = (name: string) => ({ file: `${name}.${extension}`, url: address(`${name}.${extension}`) });

  const sheets: TtsSheet[] = [];
  for (let start = 0; start < copies.length; start += perSheet) {
    const count = Math.min(perSheet, copies.length - start);
    const { columns, rows } = chooseGrid(count, cardWidth, cardHeight);
    sheets.push({
      start,
      count,
      columns,
      rows,
      ...cellSize(columns, rows, cardWidth, cardHeight, scale, maxSize),
      ...image(`${filename}-${sheets.length + 1}`),
    });
  }
  const back = cellSize(1, 1, cardWidth, cardHeight, scale, maxSize);
  return {
    deckName,
    format,
    jsonFile: `${filename}.json`,
    back: { ...image(`${filename}-back`), width: back.cellWidth, height: back.cellHeight },
    sheets,
  };
}

/** The grid that keeps the image smallest on its longest side, with one cell to spare. */
export function chooseGrid(count: number, cardWidth: number, cardHeight: number) {
  let best = { columns: MAX_COLUMNS, rows: MAX_ROWS };
  const longest = (grid: typeof best) => Math.max(grid.columns * cardWidth, grid.rows * cardHeight);
  for (let rows = MIN_SIDE; rows <= MAX_ROWS; rows += 1) {
    for (let columns = MIN_SIDE; columns <= MAX_COLUMNS; columns += 1) {
      if (columns * rows <= count) continue;
      const difference = longest({ columns, rows }) - longest(best);
      if (difference < 0 || (difference === 0 && columns * rows < best.columns * best.rows)) {
        best = { columns, rows };
      }
    }
  }
  return best;
}

/** Whole pixels, so that all cells are equal and TTS cuts exactly between the cards. */
function cellSize(
  columns: number,
  rows: number,
  cardWidth: number,
  cardHeight: number,
  scale: number,
  maxSize: number,
) {
  const fitting = Math.min(scale, maxSize / (columns * cardWidth), maxSize / (rows * cardHeight));
  const pixels = (size: number) => Math.max(1, Math.floor(size * fitting + 1e-6));
  return { cellWidth: pixels(cardWidth), cellHeight: pixels(cardHeight) };
}

/** The file for `Saves/Saved Objects`. `cards` are in deck order and match the cards of the plan. */
export function buildSavedObject(
  plan: TtsPlan,
  cards: { name: string; copies: number }[],
  sideways: boolean,
) {
  checkCopies(cards.map((card) => card.copies));
  const contained = plan.sheets.flatMap((sheet, sheetIndex) => {
    const key = sheetIndex + 1;
    const customDeck = {
      [key]: {
        FaceURL: sheet.url,
        BackURL: plan.back.url,
        NumWidth: sheet.columns,
        NumHeight: sheet.rows,
        BackIsHidden: true, // Show the back, not the last cell, when a card is hidden
        UniqueBack: false,
        Type: 0,
      },
    };
    return cards.slice(sheet.start, sheet.start + sheet.count).flatMap((card, index) =>
      Array.from({ length: card.copies }, () => ({
        ...baseObject('Card', card.name, sideways),
        CardID: key * 100 + index,
        CustomDeck: customDeck,
      })),
    );
  });

  // TTS has no decks of one card.
  const object =
    contained.length === 1
      ? contained[0]
      : {
          ...baseObject('DeckCustom', plan.deckName, sideways),
          Hands: false,
          DeckIDs: contained.map((card) => card.CardID),
          CustomDeck: Object.assign({}, ...contained.map((card) => card.CustomDeck)),
          ContainedObjects: contained,
        };
  return {
    SaveName: '',
    GameMode: '',
    Date: '',
    Table: '',
    Sky: '',
    Note: '',
    Rules: '',
    LuaScript: '',
    LuaScriptState: '',
    XmlUI: '',
    ObjectStates: [object],
    TabStates: {},
    VersionNumber: '',
  };
}

function baseObject(name: string, nickname: string, sideways: boolean) {
  return {
    Name: name,
    // Face down and readable from the player's side once turned over
    Transform: { posX: 0, posY: 1, posZ: 0, rotX: 0, rotY: 180, rotZ: 180, scaleX: 1, scaleY: 1, scaleZ: 1 },
    Nickname: nickname,
    Description: '',
    GMNotes: '',
    ColorDiffuse: { r: 0.713235259, g: 0.713235259, b: 0.713235259 },
    Locked: false,
    Grid: true,
    Snap: true,
    IgnoreFoW: false,
    MeasureMovement: false,
    DragSelectable: true,
    Autoraise: true,
    Sticky: true,
    Tooltip: true,
    GridProjection: false,
    HideWhenFaceDown: true,
    Hands: true,
    SidewaysCard: sideways,
    XmlUI: '',
    LuaScript: '',
    LuaScriptState: '',
    GUID: '',
  };
}

/** Turn the place of the images into a function that gives the address of one file. */
export function imageAddress(base: string): (file: string) => string {
  const place = typeof base === 'string' ? base.trim() : '';
  if (/^https?:\/\//i.test(place)) {
    const url = URL.canParse(place) ? new URL(place) : null;
    if (!url || url.search || url.hash) {
      throw new Error('imageBaseUrl must be a plain web address without ? or #');
    }
    return (file) => `${url.href.replace(/\/*$/, '')}/${encodeURIComponent(file)}`;
  }

  const path = place.replace(/^file:\/\/(?=\/)/i, '').replace(/\\/g, '/').replace(/^\/(?=[a-z]:)/i, '');
  if (!/^([a-z]:\/|\/(?!\/))[^:*?"<>|\u0000-\u001f]*$/i.test(path)) {
    throw new Error(
      'imageBaseUrl must be an http(s) address or an absolute folder such as C:/Games/MyDeck',
    );
  }
  if (path.split('/').some((part) => part === '.' || part === '..')) {
    throw new Error('imageBaseUrl must be the full path of a folder, without . or .. parts');
  }
  // TTS reads the rest as a plain path, so spaces and other characters stay as they are.
  const folder = path.replace(/\/*$/, '/').replace(/^\//, '');
  return (file) => `file:///${folder}${file}`;
}

export function fileNameFrom(deckName: string): string {
  const name = deckName.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '');
  // Cut between whole characters: half of one cannot be part of a web address.
  return Array.from(name).slice(0, 80).join('') || 'deck';
}

function checkFileName(filename: string): string {
  // The browser would silently change other characters, and then the addresses would not match.
  if (typeof filename !== 'string' || !/^[\p{L}\p{N}_-]{1,80}$/u.test(filename)) {
    throw new Error('filename may only contain letters, digits, _ and - (at most 80)');
  }
  return filename;
}

function checkCopies(copies: number[]): void {
  if (copies.length === 0) throw new Error('Choose at least one card for the deck');
  copies.forEach((count) => wholeNumber('copies', count, 1, MAX_DECK_SIZE));
  const total = copies.reduce((sum, count) => sum + count, 0);
  if (total > MAX_DECK_SIZE) throw new Error(`A deck can have at most ${MAX_DECK_SIZE} cards, not ${total}`);
}

function inRange(name: string, value: number, min: number, max: number): number {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${name} must be a number from ${min} to ${max}`);
  }
  return value;
}

function wholeNumber(name: string, value: number, min: number, max: number): number {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be a whole number from ${min} to ${max}`);
  }
  return value;
}
