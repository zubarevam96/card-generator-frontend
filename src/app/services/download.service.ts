import { Injectable } from '@angular/core';
import { saveAs } from 'file-saver';
import { LoggingService } from './logging.service';
import { serializeError } from '../shared/export-utils';

/** Gives files made in the browser to the person as downloads. */
@Injectable({
  providedIn: 'root'
})
export class DownloadService {
  constructor(private loggingService: LoggingService) {}

  triggerDownload(blob: Blob, filename: string): void {
    try {
      saveAs(blob, filename);
      this.loggingService.log('exporting', 'debug', 'Triggered download with FileSaver', {
        filename,
        bytes: blob.size
      });
      return;
    } catch (error) {
      this.loggingService.log('exporting', 'error', 'FileSaver download failed, using fallback', {
        error: serializeError(error)
      });
    }

    const navigatorWithLegacyDownload = window.navigator as Navigator & {
      msSaveOrOpenBlob?: (blobData: Blob, defaultName?: string) => boolean;
    };

    if (navigatorWithLegacyDownload.msSaveOrOpenBlob) {
      navigatorWithLegacyDownload.msSaveOrOpenBlob(blob, filename);
      return;
    }

    const url = URL.createObjectURL(blob);
    let clicked = false;

    try {
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.rel = 'noopener noreferrer';
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      clicked = true;
    } catch (error) {
      this.loggingService.log('exporting', 'error', 'Anchor download failed, trying new-tab fallback', {
        error: serializeError(error)
      });
    }

    if (!clicked) {
      // No 'noopener' here: with it, window.open returns null even when the tab opens.
      const opened = window.open(url, '_blank');
      if (!opened) {
        this.loggingService.log('exporting', 'error', 'Browser blocked download fallback', {
          filename
        });
        URL.revokeObjectURL(url);
        throw new Error('Browser blocked the download. Please allow downloads/pop-ups for this site.');
      }
    }

    // Revoke asynchronously so browsers can start the download first.
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}
