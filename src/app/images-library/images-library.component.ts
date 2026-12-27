import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { ImageAsset } from '../models/image-asset.model';
import { ImageLibraryService } from '../services/image-library.service';

@Component({
  selector: 'app-images-library',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './images-library.component.html',
  styleUrls: ['./images-library.component.css']
})
export class ImagesLibraryComponent {
  get images$() {
    return this.imageLibrary.images$;
  }
  isUploading = false;
  copiedId: ImageAsset['id'] | null = null;

  constructor(private imageLibrary: ImageLibraryService) {}

  async onFilesSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) return;

    this.isUploading = true;
    try {
      const failed = await this.imageLibrary.addFiles(input.files);
      if (failed.length > 0) {
        alert(`These files could not be added as images: ${failed.join(', ')}`);
      }
    } finally {
      input.value = '';
      this.isUploading = false;
    }
  }

  async deleteImage(id: ImageAsset['id']) {
    try {
      await this.imageLibrary.deleteImage(id);
    } catch (error) {
      console.error('Failed to delete image', error);
      alert('The image could not be deleted. Please try again.');
    }
  }

  async copyUrl(image: ImageAsset) {
    if (!navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(image.dataUrl);
      this.copiedId = image.id;
      window.setTimeout(() => {
        if (this.copiedId === image.id) {
          this.copiedId = null;
        }
      }, 1500);
    } catch (error) {
      console.error('Failed to copy image url', error);
    }
  }
}
