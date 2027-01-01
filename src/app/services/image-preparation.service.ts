import { Injectable } from '@angular/core';

export const TRANSPARENT_PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGMAAQAABQABDQottAAAAABJRU5ErkJggg==';

/** Loads the images of card HTML before it is turned into a picture. Shared by all exports. */
@Injectable({
  providedIn: 'root'
})
export class ImagePreparationService {
  /**
   * Remove images that cannot be loaded, because one of them would fail the whole export.
   * @returns URLs of the images that were removed
   */
  async prepareImages(container: HTMLElement): Promise<string[]> {
    const images = Array.from(container.querySelectorAll('img'));
    const failed: string[] = [];

    await Promise.all(
      images.map(async (img) => {
        const src = img.getAttribute('src') ?? '';
        if (!src) return;

        img.setAttribute('crossorigin', 'anonymous');
        img.setAttribute('referrerpolicy', 'no-referrer');

        const ok = await this.preloadImage(src);
        if (!ok) {
          failed.push(src);
          img.setAttribute('src', TRANSPARENT_PIXEL);
        }
      })
    );

    const failedBackgrounds = await this.prepareBackgroundImages(container);
    failed.push(...failedBackgrounds);

    return failed;
  }

  private async prepareBackgroundImages(container: HTMLElement): Promise<string[]> {
    const elements = Array.from(container.querySelectorAll<HTMLElement>('*'));
    if (elements.length === 0) return [];

    const usage = new Map<string, HTMLElement[]>();
    for (const element of elements) {
      const style = getComputedStyle(element);
      const background = style.backgroundImage;
      if (!background || background === 'none') continue;

      const urls = this.extractCssUrls(background);
      for (const url of urls) {
        if (!usage.has(url)) usage.set(url, []);
        usage.get(url)?.push(element);
      }
    }

    if (usage.size === 0) return [];

    const failed: string[] = [];
    await Promise.all(
      Array.from(usage.keys()).map(async (url) => {
        const ok = await this.preloadImage(url);
        if (!ok) {
          failed.push(url);
          const targets = usage.get(url) ?? [];
          for (const target of targets) {
            target.style.backgroundImage = 'none';
          }
        }
      })
    );

    return failed;
  }

  private extractCssUrls(value: string): string[] {
    const urls: string[] = [];
    const regex = /url\((['"]?)(.*?)\1\)/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(value))) {
      if (match[2]) urls.push(match[2]);
    }
    return urls;
  }

  private preloadImage(src: string, timeoutMs: number = 5000): Promise<boolean> {
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.referrerPolicy = 'no-referrer';
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        resolve(false);
      }, timeoutMs);
      img.onload = () => resolve(true);
      img.onerror = () => resolve(false);
      img.src = src;
      const finalize = (ok: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(ok);
      };
      img.onload = () => finalize(true);
      img.onerror = () => finalize(false);
    });
  }
}
