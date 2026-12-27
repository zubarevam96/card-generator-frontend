import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { LocalStorageWriterService } from './local-storage-writer.service';

describe('LocalStorageWriterService', () => {
  let writer: LocalStorageWriterService;
  let limit: number;
  const hasUnsaved = () => firstValueFrom(writer.hasUnsavedChanges$);

  beforeEach(() => {
    localStorage.clear();
    limit = Infinity;
    const setItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      const others = Object.keys(this).filter(k => k !== key).reduce((sum, k) => sum + this.getItem(k)!.length, 0);
      if (others + value.length > limit) throw new DOMException('full', 'QuotaExceededError');
      setItem.call(this, key, value);
    });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    writer = TestBed.inject(LocalStorageWriterService);
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('saves values', async () => {
    writer.write('a', '123');
    expect(localStorage.getItem('a')).toBe('123');
    expect(await hasUnsaved()).toBe(false);
  });

  it('reports a full storage, keeps the old value and recovers', async () => {
    limit = 5;
    writer.write('a', '123');
    writer.write('a', '1234567');
    expect(localStorage.getItem('a')).toBe('123');
    expect(await hasUnsaved()).toBe(true);
    writer.write('a', '12345');
    expect(await hasUnsaved()).toBe(false);
  });

  it('saves a failed value once another key frees space', async () => {
    limit = 6;
    writer.write('big', '12345');
    writer.write('cards', '1234');
    expect(localStorage.getItem('cards')).toBeNull();
    writer.write('big', '');
    expect(localStorage.getItem('cards')).toBe('1234');
    expect(await hasUnsaved()).toBe(false);
  });

  it('asks before leaving only while something is unsaved', () => {
    const leaves = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
    expect(leaves()).toBe(true);
    limit = 0;
    writer.write('a', '1');
    expect(leaves()).toBe(false);
  });

  it('reports changes from other tabs, except to keys with unsaved work', () => {
    const changed = vi.fn();
    writer.externalChanges('a').subscribe(changed);
    const otherTab = (key: string | null) => window.dispatchEvent(new StorageEvent('storage', { key, newValue: 'x' }));
    otherTab('a');
    otherTab('b');
    otherTab(null);
    expect(changed).toHaveBeenCalledTimes(1);
    limit = 0;
    writer.write('a', '1');
    otherTab('a');
    expect(changed).toHaveBeenCalledTimes(1);
  });
});
