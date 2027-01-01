import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnDestroy, OnInit, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { Canvas } from '../../../models/canvas.model';
import { Card } from '../../../models/card.model';
import { CanvasService } from '../../../services/canvas.service';
import { OpenWindowsService } from '../../../services/open-windows.service';
import { TtsExportService } from '../../../tts/tts-export.service';

/** Window that collects the settings of a Tabletop Simulator deck. */
@Component({
  selector: 'app-tts-export',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './tts-export.component.html',
  styleUrls: ['./tts-export.component.css']
})
export class TtsExportComponent implements OnInit, OnDestroy {
  @Input() cards: Card[] = [];
  @Input() canvas = new Canvas();
  @Output() close = new EventEmitter<void>();

  deckName = '';
  imageBaseUrl = '';
  backCardId = '';
  copies: { [cardId: string]: number | null } = {};
  message = '';
  isExporting = false;

  constructor(
    private canvasService: CanvasService,
    private ttsExport: TtsExportService,
    private openWindows: OpenWindowsService
  ) {}

  ngOnInit(): void {
    this.openWindows.set(this, true);
    this.deckName = this.canvas.name;
    this.setAllCopies(1);
  }

  ngOnDestroy(): void {
    this.openWindows.set(this, false);
  }

  setAllCopies(copies: number): void {
    this.cards.forEach(card => (this.copies[card.id] = copies));
  }

  async export(): Promise<void> {
    this.isExporting = true;
    this.message = '';
    try {
      await this.canvasService.flushPendingTemplateUpdates();
      const cards = await firstValueFrom(this.canvasService.cards$); // The input may not be updated yet
      const deck = cards
        .filter(card => card.id !== this.backCardId)
        .map(card => ({ card, copies: this.copies[card.id] ?? 0 }))
        .filter(({ copies }) => copies !== 0);
      const back = cards.find(card => card.id === this.backCardId);
      const settings = { deckName: this.deckName, imageBaseUrl: this.imageBaseUrl };
      const { downloaded, missingImages } = await this.ttsExport.exportDeck(deck, this.canvas, settings, back);
      const missing = missingImages.slice(0, 5).map(url => `\n- ${url.slice(0, 100)}`).join('');
      this.message =
        `Downloaded: ${downloaded.join(', ')}` +
        (missing && `\nWithout ${missingImages.length} image(s) that could not be loaded:${missing}`);
    } catch (error) {
      this.message = `Could not export the deck. ${(error as Error)?.message ?? ''}`;
    } finally {
      this.isExporting = false;
    }
  }
}
