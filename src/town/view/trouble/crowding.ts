// Which signs fit. Two hundred buildings can all be in trouble, and far away their signs would cover
// each other and the town. Then the worst keep theirs and the others shrink to a token of the same shape
// and colour, or make way where even that would sit on a worse one. Pure.
import type { Id } from '../../../contracts/types.ts';
import { STREET_ZOOM } from '../camera.ts';

/** `x`, `y`: world pixels of the tip. `rank`: higher is worse. `urgent`: cannot wait, so it stays large. */
export interface Post { id: Id; x: number; y: number; rank: number; urgent: boolean }
export type Form = 'whole' | 'token' | 'none';

/** View pixels across a sign at its largest, and the part of that two signs must keep apart. */
const ACROSS = 50;
const APART = 0.72;
const TOKEN = 20;
/** The size of signs when the whole of a great town is in view. */
const FAR = { zoom: 0.08, size: 0.56, urgent: 0.8 };

/** How large a sign is drawn. It keeps its size on screen, but from afar what can wait gets smaller. */
export function signSize(zoom: number, urgent: boolean): number {
  const near = Math.log(zoom / FAR.zoom) / Math.log(STREET_ZOOM / FAR.zoom);
  const far = urgent ? FAR.urgent : FAR.size;
  return far + (1 - far) * Math.min(Math.max(near, 0), 1);
}

/** Zooms close to each other give the same answer, so signs do not flicker while the camera moves. */
export const zoomStep = (zoom: number): number => 1.07 ** Math.round(Math.log(zoom) / Math.log(1.07));

export function formsAt(posts: readonly Post[], zoom: number): Map<Id, Form> {
  /** View pixels the middles of two signs must be apart, one of them `width` across. */
  const apart = (width: number, post: Post, other: Post): number =>
    ((width * signSize(zoom, post.urgent) + ACROSS * signSize(zoom, other.urgent)) / 2) * APART;
  const forms = new Map<Id, Form>();
  const whole: Post[] = [];
  const covered = (post: Post, width: number): boolean => whole.some((other) => {
    const least = apart(width, post, other);
    return Math.abs(other.x - post.x) * zoom < least && Math.abs(other.y - post.y) * zoom < least;
  });
  // Between equals the one in front wins, and then the id, so that the answer is always the same.
  for (const post of posts.toSorted((a, b) => b.rank - a.rank || b.y - a.y || (a.id < b.id ? -1 : 1))) {
    if (!covered(post, ACROSS)) {
      whole.push(post);
      forms.set(post.id, 'whole');
    } else forms.set(post.id, 'token');
  }
  for (const post of posts) if (forms.get(post.id) === 'token' && covered(post, TOKEN)) forms.set(post.id, 'none');
  return forms;
}
