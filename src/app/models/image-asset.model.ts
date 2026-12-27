export interface ImageAsset {
  id: string | number; // Images saved by older versions have numeric ids
  name: string;
  dataUrl: string;
  createdAt: string;
}
