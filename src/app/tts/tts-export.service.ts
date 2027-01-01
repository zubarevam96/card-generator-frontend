import { Injectable } from '@angular/core';
import { toCanvas } from 'html-to-image';
import { Canvas } from '../models/canvas.model';
import { Card } from '../models/card.model';
import { AliasService } from '../services/alias.service';
import { DownloadService } from '../services/download.service';
import { ImagePreparationService, TRANSPARENT_PIXEL } from '../services/image-preparation.service';
import { LoggingService } from '../services/logging.service';
import { serializeError, withTimeout } from '../shared/export-utils';
import { sanitizeCardHtml } from '../shared/sanitize-card-html';
import { TtsPlan, TtsSettings, TtsSheet, buildSavedObject, planDeck } from './tts-deck';

export interface TtsDeckCard {
  card: Card;
  copies: number;
}

export interface TtsExportResult extends TtsPlan {
  /** Names of all downloaded files */
  downloaded: string[];
  missingImages: string[];
}

/** Renders cards as Tabletop Simulator sheets and downloads them with a saved object file. */
@Injectable({
  providedIn: 'root'
})
export class TtsExportService {
  constructor(
    private aliasService: AliasService,
    private loggingService: LoggingService,
    private imagePreparation: ImagePreparationService,
    private downloads: DownloadService
  ) {}

  /** @param back - Card to use as the back of the deck; a plain back when left out */
  async exportDeck(
    deck: TtsDeckCard[],
    canvas: Canvas,
    settings: TtsSettings,
    back?: Card
  ): Promise<TtsExportResult> {
    if (canvas.layoutError) throw new Error(canvas.layoutError);
    const { cardWidth, cardHeight } = canvas;
    const plan = planDeck(settings, deck.map(({ copies }) => copies), cardWidth, cardHeight);
    this.loggingService.log('exporting', 'info', 'Starting Tabletop Simulator export', {
      cards: deck.length,
      canvasId: canvas.id,
      files: plan.jsonFile
    });

    try {
      const missingImages = new Set<string>();
      const render = (card: Card, width: number, height: number) =>
        this.renderCard(card, canvas, width, height, missingImages);

      const files: { name: string; blob: Blob }[] = [];
      const backImage = (width: number, height: number) =>
        back ? render(back, width, height) : this.plainBack(width, height);
      files.push({
        name: plan.back.file,
        blob: await this.toBlob(await backImage(plan.back.width, plan.back.height), plan)
      });
      for (const sheet of plan.sheets) {
        const cards = deck.slice(sheet.start, sheet.start + sheet.count).map(({ card }) => card);
        const image = await this.renderSheet(sheet, cards, render, backImage);
        files.push({ name: sheet.file, blob: await this.toBlob(image, plan) });
      }
      const savedObject = buildSavedObject(
        plan,
        deck.map(({ card, copies }) => ({ name: card.name, copies })),
        cardWidth > cardHeight
      );
      const json = JSON.stringify(savedObject, null, 2);
      files.push({ name: plan.jsonFile, blob: new Blob([json], { type: 'application/json' }) });

      // Download only once everything is ready, so that a failure leaves no half deck behind.
      for (const { name, blob } of files) {
        this.downloads.triggerDownload(blob, name);
        // Browsers drop downloads that start at the same moment.
        await new Promise(resolve => setTimeout(resolve, 200));
      }
      this.loggingService.log('exporting', 'info', 'Tabletop Simulator export completed', {
        files: files.map(({ name }) => name)
      });
      return { ...plan, downloaded: files.map(({ name }) => name), missingImages: [...missingImages] };
    } catch (error) {
      this.loggingService.log('exporting', 'error', 'Tabletop Simulator export failed', {
        error: serializeError(error)
      });
      throw error;
    }
  }

  private async renderSheet(
    { columns, rows, cellWidth, cellHeight }: TtsSheet,
    cards: Card[],
    render: (card: Card, width: number, height: number) => Promise<HTMLCanvasElement>,
    backImage: (width: number, height: number) => HTMLCanvasElement | Promise<HTMLCanvasElement>
  ): Promise<HTMLCanvasElement> {
    const { canvas, context } = this.newCanvas(columns * cellWidth, rows * cellHeight);
    const draw = (image: HTMLCanvasElement, cell: number) =>
      context.drawImage(image, (cell % columns) * cellWidth, Math.floor(cell / columns) * cellHeight);

    // One by one: many cards at once need a lot of memory and can mix up their <style> elements.
    for (const [index, card] of cards.entries()) {
      draw(await render(card, cellWidth, cellHeight), index);
    }
    // The hidden face, for people who turn off "Back is hidden" in the game
    draw(await backImage(cellWidth, cellHeight), columns * rows - 1);
    return canvas;
  }

  /** Render one card to exactly the given size, without the border that the PDF adds. */
  private async renderCard(
    card: Card,
    { cardWidth, cardHeight }: Canvas,
    width: number,
    height: number,
    missingImages: Set<string>
  ): Promise<HTMLCanvasElement> {
    // The card is moved out of view by its parent, because its own position would be in the picture.
    const host = document.createElement('div');
    host.style.cssText = 'position: fixed; left: -100000px; top: 0; pointer-events: none;';
    const element = document.createElement('div');
    element.style.cssText = 'position: relative; box-sizing: border-box; overflow: hidden; background-color: #fff;';
    element.style.width = `${cardWidth}px`;
    element.style.height = `${cardHeight}px`;
    element.innerHTML = sanitizeCardHtml(this.aliasService.applyAliasesToHtml(card.renderedHtml));
    host.appendChild(element);
    document.body.appendChild(host);
    try {
      const failed = await withTimeout(
        this.imagePreparation.prepareImages(element),
        8000,
        `prepare images of card "${card.name}"`
      );
      failed.forEach(url => missingImages.add(url));
      return await withTimeout(
        toCanvas(element, {
          backgroundColor: '#ffffff',
          cacheBust: true,
          imagePlaceholder: TRANSPARENT_PIXEL,
          skipFonts: true,
          pixelRatio: 1,
          width: cardWidth,
          height: cardHeight,
          canvasWidth: width,
          canvasHeight: height
        }),
        15000,
        `render card "${card.name}"`
      );
    } finally {
      host.remove();
    }
  }

  private plainBack(width: number, height: number): HTMLCanvasElement {
    const { canvas, context } = this.newCanvas(width, height);
    const unit = Math.min(width, height) / 20;
    context.fillStyle = '#2f3e55';
    context.fillRect(0, 0, width, height);
    context.strokeStyle = '#8fa3bf';
    context.lineWidth = unit / 3;
    context.strokeRect(unit * 1.5, unit * 1.5, width - unit * 3, height - unit * 3);
    return canvas;
  }

  private newCanvas(width: number, height: number) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('The browser could not create an image of this size');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    return { canvas, context };
  }

  private toBlob(canvas: HTMLCanvasElement, { format }: TtsPlan): Promise<Blob> {
    return new Promise((resolve, reject) =>
      canvas.toBlob(
        blob => (blob ? resolve(blob) : reject(new Error('The browser could not save the image'))),
        `image/${format}`,
        0.95
      )
    );
  }
}
