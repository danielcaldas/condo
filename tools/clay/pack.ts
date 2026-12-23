// Packs images on shelves, tallest first, into one power-of-two sheet.
import type { Shot } from './studio.ts';

/** x, y, width, height in the sheet; anchor inside the frame; size in the world per sheet pixel. */
export type Frame = [x: number, y: number, w: number, h: number, anchorX: number, anchorY: number, size: number];

/** Room between images, so smaller copies made for zooming out do not mix neighbours. */
const GAP = 6;

export function pack(shots: Shot[], background: string | null): { canvas: HTMLCanvasElement; frames: Record<string, Frame> } {
  const sorted = [...shots].sort((a, b) => b.image.height - a.image.height || (a.name < b.name ? -1 : 1));
  const area = shots.reduce((sum, { image }) => sum + (image.width + GAP) * (image.height + GAP), 0);
  let width = 256;
  while (width * width < area) width *= 2;
  const frames: Record<string, Frame> = {};
  const shelves: { y: number; height: number; used: number }[] = [];
  let bottom = GAP;
  for (const { name, image, anchorX, anchorY, scale } of sorted) {
    let shelf = shelves.find((s) => s.used + image.width + GAP <= width && s.height >= image.height);
    if (!shelf) {
      shelf = { y: bottom, height: image.height, used: GAP };
      shelves.push(shelf);
      bottom += image.height + GAP;
    }
    const round = (v: number): number => Math.round(v * 100) / 100;
    frames[name] = [shelf.used, shelf.y, image.width, image.height, round(anchorX), round(anchorY), round(1 / scale)];
    shelf.used += image.width + GAP;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = bottom;
  const context = canvas.getContext('2d')!;
  for (const { name, image } of shots) context.putImageData(image, frames[name]![0], frames[name]![1]);
  if (background) {
    context.globalCompositeOperation = 'destination-over';
    context.fillStyle = background;
    context.fillRect(0, 0, width, bottom);
  }
  return { canvas, frames: Object.fromEntries(Object.entries(frames).sort(([a], [b]) => (a < b ? -1 : 1))) };
}
