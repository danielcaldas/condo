/** The same building as on the map, small: put together from the map's own pieces, without PixiJS. */
import { memo, useEffect, useRef } from 'react';
import type { Id, Size } from '../../contracts/types.ts';
import frames from '../../town/view/atlas/clay.json' with { type: 'json' };
import sheetUrl from '../../town/view/atlas/clay.webp';
import type { Piece } from '../../town/view/parts.ts';
import { buildingPieces, buildingShadow, type Face } from '../../town/view/recipe.ts';
import { SHADOW_STRENGTH } from '../../town/view/scene.ts';

type Frame = [x: number, y: number, w: number, h: number, anchorX: number, anchorY: number, scale: number];
const frameOf = ({ part }: Piece) => frames[part] as Frame;

/** The pieces from the ground up, and the box around them, in the map's pixels. */
export function pictureOf(id: Id, size: Size, front: Face) {
  const pieces: Piece[] = [{ ...buildingShadow(id, size), alpha: SHADOW_STRENGTH }, ...buildingPieces(id, size, front)];
  const box = { left: 0, top: 0, right: 0, bottom: 0 };
  for (const piece of pieces) {
    const [, , w, h, anchorX, anchorY, scale] = frameOf(piece);
    box.left = Math.min(box.left, piece.x - anchorX * scale);
    box.top = Math.min(box.top, piece.y - anchorY * scale);
    box.right = Math.max(box.right, piece.x + (w - anchorX) * scale);
    box.bottom = Math.max(box.bottom, piece.y + (h - anchorY) * scale);
  }
  return { pieces, box };
}

let sheet: Promise<ImageBitmap | null> | undefined;

/** The map's image, or null when it did not load. The next call then tries again. */
function loadSheet(): Promise<ImageBitmap | null> {
  sheet ??= (async () => {
    const image = new Image();
    image.src = sheetUrl;
    await image.decode();
    // Decoded once and for all: a plain image may be decoded again for every picture.
    return createImageBitmap(image);
  })().catch((error: unknown) => {
    console.warn('The building pictures did not load', error);
    sheet = undefined;
    return null;
  });
  return sheet;
}

/** Half the map's size is still sharper than any picture here, for a quarter of the work. */
const WORK_SCALE = 0.5;
/** In main memory: faster for many tiny steps than going back and forth to the graphics card. */
const contextOf = (canvas: HTMLCanvasElement) => canvas.getContext('2d', { willReadFrequently: true })!;

/** Two canvases kept for all pictures: one piece being coloured, and the whole building. */
let bench: { tinted: CanvasRenderingContext2D; whole: CanvasRenderingContext2D } | undefined;

function newBench() {
  const [tinted, whole] = [document.createElement('canvas'), document.createElement('canvas')];
  // Room for the largest piece.
  [tinted.width, tinted.height] = [128, 128];
  return { tinted: contextOf(tinted), whole: contextOf(whole) };
}

function draw(canvas: HTMLCanvasElement, image: ImageBitmap, id: Id, size: Size, front: Face): void {
  bench ??= newBench();
  const { tinted, whole } = bench;
  const { pieces, box } = pictureOf(id, size, front);
  whole.canvas.width = Math.ceil((box.right - box.left) * WORK_SCALE);
  whole.canvas.height = Math.ceil((box.bottom - box.top) * WORK_SCALE);
  whole.scale(WORK_SCALE, WORK_SCALE);
  whole.translate(-box.left, -box.top);
  for (const piece of pieces) {
    const [x, y, w, h, anchorX, anchorY, scale] = frameOf(piece);
    const place = [piece.x - anchorX * scale, piece.y - anchorY * scale, w * scale, h * scale] as const;
    whole.globalAlpha = piece.alpha ?? 1;
    if (piece.tint === undefined) {
      whole.drawImage(image, x, y, w, h, ...place);
      continue;
    }
    // As the map does it: multiply by the colour, inside the piece only.
    const [width, height] = [w * WORK_SCALE, h * WORK_SCALE];
    tinted.globalCompositeOperation = 'copy';
    tinted.drawImage(image, x, y, w, h, 0, 0, width, height);
    tinted.globalCompositeOperation = 'multiply';
    tinted.fillStyle = `#${piece.tint.toString(16).padStart(6, '0')}`;
    tinted.fillRect(0, 0, width, height);
    tinted.globalCompositeOperation = 'destination-in';
    tinted.drawImage(image, x, y, w, h, 0, 0, width, height);
    whole.drawImage(tinted.canvas, 0, 0, width, height, ...place);
  }

  const context = contextOf(canvas);
  const fit = Math.min(canvas.width / whole.canvas.width, canvas.height / whole.canvas.height);
  const [width, height] = [whole.canvas.width * fit, whole.canvas.height * fit];
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(whole.canvas, (canvas.width - width) / 2, canvas.height - height, width, height);
}

/** Pictures waiting to be drawn: a few in each frame, so that scrolling stays smooth. */
const waiting = new Set<() => void>();
const MS_PER_FRAME = 4;
let scheduled = false;

function schedule(): void {
  if (scheduled || !waiting.size) return;
  scheduled = true;
  requestAnimationFrame(drawSome);
}

function drawSome(): void {
  scheduled = false;
  const start = performance.now();
  try {
    for (const job of waiting) {
      waiting.delete(job);
      job();
      if (performance.now() - start > MS_PER_FRAME) break;
    }
  } finally {
    // One that fails does not hold up the others.
    schedule();
  }
}

function enqueue(job: () => void): void {
  waiting.add(job);
  schedule();
}

/**
 * Drawn once, when it first scrolls into view. Decoration: the name must stand next to it.
 * `front` comes from the map's `frontOf(lot)`, so that the door is where the map has it.
 */
export const BuildingPicture = memo(({ id, size, front, width = 52, height = 68 }: {
  id: Id; size: Size; front: Face; width?: number; height?: number;
}) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    // Not in jsdom, which has no canvas either.
    if (!('IntersectionObserver' in window)) return undefined;
    let done = false;
    let job = () => {};
    const observer = new IntersectionObserver(async (entries) => {
      if (!entries.some(({ isIntersecting }) => isIntersecting)) return;
      const image = await loadSheet();
      // Without the image, keep watching: the next time it is seen it tries again.
      if (!image || done) return;
      done = true;
      observer.disconnect();
      job = () => draw(canvas, image, id, size, front);
      enqueue(job);
    });
    observer.observe(canvas);
    return () => {
      done = true;
      waiting.delete(job);
      observer.disconnect();
    };
  }, [id, size, front, width, height]);
  // Twice the size, for sharp screens.
  return <canvas ref={ref} className="building-picture" width={width * 2} height={height * 2} style={{ width, height }} aria-hidden="true" />;
});
