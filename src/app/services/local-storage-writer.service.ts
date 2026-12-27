import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable, Subject, filter } from 'rxjs';

/**
 * Writes to localStorage without losing track of failures. When the browser's quota is full, the
 * unsaved value is kept and retried after the next write that succeeds. Also reports what other tabs
 * save, so that services can reload instead of overwriting it with their own older copy.
 */
@Injectable({
  providedIn: 'root'
})
export class LocalStorageWriterService {
  private readonly pending = new Map<string, string>();
  private readonly hasUnsavedSubject = new BehaviorSubject<boolean>(false);
  readonly hasUnsavedChanges$ = this.hasUnsavedSubject.asObservable();

  private readonly externalChangeSubject = new Subject<string>();

  constructor() {
    // Fires only for changes made by other tabs.
    window.addEventListener('storage', event => {
      if (event.key !== null && event.newValue !== null) {
        this.externalChangeSubject.next(event.key);
      }
    });
    // A page restored by the Back button was frozen and missed those events.
    window.addEventListener('pageshow', event => {
      if (event.persisted && this.pending.size === 0) {
        location.reload();
      }
    });
    window.addEventListener('beforeunload', event => {
      if (this.pending.size > 0) {
        event.preventDefault();
      }
    });
  }

  /**
   * Emits when another tab saved one of these keys. Values this tab has not managed to save yet are
   * skipped, because reloading would discard them.
   */
  externalChanges(...keys: string[]): Observable<string> {
    return this.externalChangeSubject.pipe(filter(key => keys.includes(key) && !this.pending.has(key)));
  }

  write(key: string, value: string): void {
    this.pending.set(key, value);
    if (this.tryWrite(key, value)) {
      // This write may have freed space for others that failed earlier.
      for (const [otherKey, otherValue] of [...this.pending]) {
        this.tryWrite(otherKey, otherValue);
      }
    }

    const hasUnsaved = this.pending.size > 0;
    if (hasUnsaved !== this.hasUnsavedSubject.value) {
      this.hasUnsavedSubject.next(hasUnsaved);
    }
  }

  private tryWrite(key: string, value: string): boolean {
    try {
      localStorage.setItem(key, value);
      this.pending.delete(key);
      return true;
    } catch (error) {
      console.error(`Failed to save ${key}`, error);
      return false;
    }
  }
}
