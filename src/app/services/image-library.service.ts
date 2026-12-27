import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { ImageAsset } from '../models/image-asset.model';
import { generateGuid } from '../shared/id-utils';

@Injectable({
  providedIn: 'root'
})
export class ImageLibraryService {
  private readonly storageKey = 'savedImages';
  private readonly dbName = 'cardGeneratorDb';
  private readonly storeName = 'images';
  private imagesSubject = new BehaviorSubject<ImageAsset[]>([]);
  images$ = this.imagesSubject.asObservable();

  /** Null when IndexedDB is unavailable; images are then kept in localStorage. */
  private db: IDBDatabase | null = null;
  /** Changes wait for this, or the initial load would overwrite them. */
  private readonly ready = this.initializeImages();

  getImages(): ImageAsset[] {
    return this.imagesSubject.value;
  }

  /** Save each file as an image. Returns the names of files that are not images or could not be saved. */
  async addFiles(files: FileList | File[]): Promise<string[]> {
    const fileArray = Array.from(files);
    await this.ready;

    const failed: string[] = [];
    for (const file of fileArray) {
      try {
        await this.addFile(file);
      } catch (error) {
        console.error(`Failed to save image ${file.name}`, error);
        failed.push(file.name);
      }
    }
    return failed;
  }

  async deleteImage(id: ImageAsset['id']): Promise<void> {
    await this.ready;
    const updated = this.imagesSubject.value.filter(img => img.id !== id);
    await this.save(updated, store => store.delete(id));
    this.imagesSubject.next(updated);
  }

  private async addFile(file: File): Promise<void> {
    const dataUrl = await this.readAsDataUrl(file);
    await this.checkIsImage(dataUrl);
    const image: ImageAsset = {
      id: generateGuid(),
      name: file.name,
      dataUrl,
      createdAt: new Date().toISOString()
    };
    const updated = [...this.imagesSubject.value, image];
    await this.save(updated, store => store.add(image));
    this.imagesSubject.next(updated);
  }

  private readAsDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }

  /** Let the browser decode it: the file name and type can be wrong. */
  private checkIsImage(dataUrl: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('The browser cannot show this file as an image'));
      image.src = dataUrl;
    });
  }

  /**
   * With IndexedDB only the changed image is written, so that two open tabs cannot erase each
   * other's images. The localStorage fallback can only store the whole list.
   */
  private async save(images: ImageAsset[], change: (store: IDBObjectStore) => void): Promise<void> {
    if (this.db) {
      await this.runInTransaction(this.db, change);
    } else {
      localStorage.setItem(this.storageKey, JSON.stringify(images));
    }
  }

  private async initializeImages(): Promise<void> {
    let images = this.loadFromLocalStorage();
    try {
      const db = await this.openDb();
      if (images.length > 0) {
        // Move images saved by older versions, or while IndexedDB was unavailable.
        await this.runInTransaction(db, store => images.forEach(image => store.put(image)));
        localStorage.removeItem(this.storageKey);
      }
      images = await this.loadFromIndexedDb(db);
      this.db = db;
    } catch (error) {
      console.error('IndexedDB is unavailable, keeping images in localStorage', error);
    }

    // IndexedDB returns images in id order.
    images.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    this.imagesSubject.next(images);
  }

  private loadFromLocalStorage(): ImageAsset[] {
    const stored = localStorage.getItem(this.storageKey);
    if (!stored) return [];
    try {
      const parsed = JSON.parse(stored) as ImageAsset[];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.error('Failed to parse saved images', e);
      return [];
    }
  }

  private openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(this.dbName, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(this.storeName)) {
          db.createObjectStore(this.storeName, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  private loadFromIndexedDb(db: IDBDatabase): Promise<ImageAsset[]> {
    return new Promise((resolve, reject) => {
      const request = db.transaction(this.storeName, 'readonly').objectStore(this.storeName).getAll();
      request.onsuccess = () => resolve(request.result as ImageAsset[]);
      request.onerror = () => reject(request.error);
    });
  }

  private runInTransaction(db: IDBDatabase, change: (store: IDBObjectStore) => void): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.storeName, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
      change(tx.objectStore(this.storeName));
    });
  }
}
