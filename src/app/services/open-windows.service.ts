import { Injectable } from '@angular/core';

/** Knows whether a window covers the page, so that card shortcuts don't act on the cards behind it. */
@Injectable({
  providedIn: 'root'
})
export class OpenWindowsService {
  private readonly windows = new Set<object>();

  get isAnyOpen(): boolean {
    return this.windows.size > 0;
  }

  set(window: object, isOpen: boolean): void {
    if (isOpen) this.windows.add(window);
    else this.windows.delete(window);
  }
}
