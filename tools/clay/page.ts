// Runs in headless Chrome, driven by build.ts.
import { DRAWN, PAGES } from './catalogue.ts';
import { pack } from './pack.ts';
import { Studio, type Shot } from './studio.ts';

export interface Job { page: string; samples: number; only: string[]; resolution: number; background: string | null; quality: number }

declare global { interface Window { bake(job: Job): Promise<{ image: string; json: string }> } }

window.bake = async ({ page, samples, only, resolution, background, quality }) => {
  const studio = new Studio(samples);
  const wanted = ({ name }: { name: string }): boolean => only.length === 0 || only.some((o) => name.startsWith(o));
  const parts = PAGES[page]!().filter(wanted);
  const names = new Set(parts.map(({ name }) => name));
  if (names.size !== parts.length) throw new Error('Two parts share a name');
  const shots: Shot[] = (await DRAWN[page]?.() ?? []).filter(wanted);
  for (const part of parts) shots.push(studio.shoot(part, resolution));
  const { canvas, frames } = pack(shots, background);
  const blob = await new Promise<Blob>((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error('No image'))), 'image/webp', quality));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return { image: btoa(binary), json: JSON.stringify(frames) };
};
