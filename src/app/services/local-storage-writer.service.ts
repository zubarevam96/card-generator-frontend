import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

/**
 * Writes to localStorage without losing track of failures. When the browser's quota is full, the
 * unsaved value is kept and retried after the next write that succeeds.
 */
@Injectable({
  providedIn: 'root'
})
export class LocalStorageWriterService {
  private readonly pending = new Map<string, string>();
  private readonly hasUnsavedSubject = new BehaviorSubject<boolean>(false);
  readonly hasUnsavedChanges$ = this.hasUnsavedSubject.asObservable();

  constructor() {
    window.addEventListener('beforeunload', event => {
      if (this.pending.size > 0) {
        event.preventDefault();
      }
    });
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
