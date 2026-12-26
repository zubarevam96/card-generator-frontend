import { generateGuid, hashString, stableStringify } from '../shared/id-utils';

export class Canvas {
    id: string;
    name: string;
    cardWidth: number;
    cardHeight: number;
    canvasWidth: number;
    canvasHeight: number;
    distanceBetweenCards: number
    distanceFromBorders: number;
    hashValue: string;
    hashUpToDate: boolean;
    originalId: string;

    constructor(
        name: string = 'Canvas',
        cardWidth: number = 250,
        cardHeight: number = 350,
        canvasWidth: number = 794, // A4 at 96 px per inch
        canvasHeight: number = 1123,
        distanceBetweenCards: number = 5,
        distanceFromBorders: number = 10,
        id?: string,
        hashValue?: string,
        hashUpToDate: boolean = true,
        originalId?: string
    ) {
        this.id = id ?? generateGuid();
        this.originalId = originalId ?? this.id;
        this.name = name;
        this.cardWidth = cardWidth;
        this.cardHeight = cardHeight;
        this.canvasWidth = canvasWidth;
        this.canvasHeight = canvasHeight;
        this.distanceBetweenCards = distanceBetweenCards;
        this.distanceFromBorders = distanceFromBorders;
        if (hashUpToDate) {
            this.hashValue = hashValue ?? this.computeHash();
            this.hashUpToDate = true;
        } else {
            this.hashValue = hashValue ?? '';
            this.hashUpToDate = false;
        }
    }

    get hash(): string {
        return this.hashValue;
    }

    /** Why cards cannot be laid out on this canvas, or null if they can. */
    get layoutError(): string | null {
        const sizes = [this.cardWidth, this.cardHeight, this.canvasWidth, this.canvasHeight];
        if (!sizes.every(size => Number.isFinite(size) && size > 0)) {
            return 'Card and canvas width and height must be greater than 0.';
        }
        // Clearing a distance field stores null, which the layout treats as 0.
        if ([this.distanceBetweenCards, this.distanceFromBorders].some(distance => distance < 0)) {
            return 'Distances cannot be negative.';
        }
        return null;
    }

    refreshHash() {
        this.hashValue = this.computeHash();
        this.hashUpToDate = true;
    }

    markHashOutdated() {
        this.hashUpToDate = false;
    }

    private computeHash(): string {
        return hashString(
            stableStringify({
                name: this.name,
                cardWidth: this.cardWidth,
                cardHeight: this.cardHeight,
                canvasWidth: this.canvasWidth,
                canvasHeight: this.canvasHeight,
                distanceBetweenCards: this.distanceBetweenCards,
                distanceFromBorders: this.distanceFromBorders
            })
        );
    }
}
