// Which signs fit. Two hundred buildings can all be in trouble, and far away their signs would cover
// each other and the town. Then the worst keep theirs and the others shrink to a token of the same shape
// and colour, or make way where even that would sit on a worse one. Pure.
import type { Id } from '../../../contracts/types.ts';
import { STREET_ZOOM } from '../camera.ts';

/** `x`, `y`: world pixels of the tip. `rank`: higher is worse. */
export interface Post { id: Id; x: number; y: number; rank: number }
export type Form = 'whole' | 'token' | 'none';

/** View pixels across a sign at its largest, and the part of that two signs must keep apart. */
const ACROSS = 50;
const APART = 0.72;
const TOKEN = 20;
/** The size of signs when the whole of a great town is in view. */
const FAR = { zoom: 0.08, size: 0.62 };

/** How large signs are drawn. They keep their size on screen, more or less: a little less from afar. */
export function signSize(zoom: number): number {
  const near = Math.log(zoom / FAR.zoom) / Math.log(STREET_ZOOM / FAR.zoom);
  return FAR.size + (1 - FAR.size) * Math.min(Math.max(near, 0), 1);
}

/** Zooms close to each other give the same answer, so signs do not flicker while the camera moves. */
export const zoomStep = (zoom: number): number => 1.07 ** Math.round(Math.log(zoom) / Math.log(1.07));

export function formsAt(posts: readonly Post[], zoom: number): Map<Id, Form> {
  const size = signSize(zoom);
  const apart = ACROSS * APART * size;
  const tokenApart = ((ACROSS + TOKEN) / 2) * APART * size;
  const forms = new Map<Id, Form>();
  const whole: Post[] = [];
  const near = (post: Post, distance: number): boolean =>
    whole.some(({ x, y }) => Math.abs(x - post.x) * zoom < distance && Math.abs(y - post.y) * zoom < distance);
  // Between equals the one in front wins, and then the id, so that the answer is always the same.
  for (const post of posts.toSorted((a, b) => b.rank - a.rank || b.y - a.y || (a.id < b.id ? -1 : 1))) {
    if (!near(post, apart)) {
      whole.push(post);
      forms.set(post.id, 'whole');
    } else forms.set(post.id, 'token');
  }
  for (const post of posts) if (forms.get(post.id) === 'token' && near(post, tokenApart)) forms.set(post.id, 'none');
  return forms;
}
