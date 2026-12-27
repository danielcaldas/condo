// The signs above buildings in trouble. They keep their size on screen, and the worst are never covered.
import { Container, Sprite } from 'pixi.js';
import type { Id } from '../../../contracts/types.ts';
import type { Box } from '../camera.ts';
import type { Point } from '../iso.ts';
import { part, sizeOf, type PartName } from '../parts.ts';
import type { Art } from '../sprites.ts';
import { formsAt, signSize, zoomStep, type Form, type Post } from './crowding.ts';
import { rankOf, type Sign } from './facts.ts';

/** From the tip up to the middle of a sign, and how far from there a click still counts, in view pixels. */
const MIDDLE = 30;
const TOUCH = 27;
/** From the tip up to the top of a sign with its badges and hop, and of a token. */
const TALL = { whole: 72, token: 24 };
/** The largest count that has a badge of its own. */
const MOST = 9;
/** The hop of the signs that cannot wait: how high in view pixels, and how often a second. */
const URGENT = ['severe', 'meeting'];
const HOP = { severe: { height: 4, pace: 0.9 }, meeting: { height: 7, pace: 1.3 } } as const;

export interface Signs {
  /** Puts up, changes or, with null, takes down the sign of a building. `at` is where its tip goes. */
  post(id: Id, at: Point, sign: Sign | null): void;
  /** `time` in seconds, or null when nothing may move. Returns whether the picture changed. */
  update(time: number | null, zoom: number, view: Box): boolean;
  /** The building whose sign is at a world point. */
  at(point: Point, zoom: number): Id | null;
  /** The world y of the top of a building's sign as it shows now, hop and badges included; null without one. */
  top(id: Id, zoom: number): number | null;
  destroy(): void;
}

interface Posted { post: Post; sign: Sign; root: Container; body: Container; form: Form }

export function createSigns(layer: Container, art: Art): Signs {
  // Above the marks that lie on the ground, below the pins of the lots to pick.
  const root = new Container({ zIndex: -2e8, sortableChildren: true });
  const posted = new Map<Id, Posted>();
  let settled: number | null = null;
  let scaled: number | null = null;
  let stale = false;

  const image = (name: PartName, x = 0, y = 0): Sprite => {
    const texture = art.texture(name);
    return new Sprite({ texture, anchor: texture.defaultAnchor!, scale: sizeOf(name), x, y });
  };
  const dress = ({ body, form, sign: { shape, icon, late, count } }: Posted): void => {
    for (const child of body.removeChildren()) child.destroy();
    if (form === 'token') body.addChild(image(part(`token-${shape}`), 0, -10));
    if (form !== 'whole') return;
    body.addChild(image(part(`sign-${icon}`)));
    if (late) body.addChild(image('late', -20, -48));
    if (count > 1) body.addChild(image(part(count > MOST ? `count-${MOST}+` : `count-${count}`), 20, -48));
  };

  return {
    post(id, { x, y }, sign) {
      const old = posted.get(id);
      if (!old && !sign) return;
      stale = true;
      settled = null;
      if (!sign) {
        old!.root.destroy({ children: true });
        posted.delete(id);
        if (posted.size === 0) root.removeFromParent();
        return;
      }
      const rank = rankOf(sign.shape) * 2 + Number(sign.late);
      const body = old?.body ?? new Container();
      const made: Posted = {
        post: { id, x, y, rank, urgent: URGENT.includes(sign.shape) }, sign, body, form: 'none',
        root: old?.root ?? root.addChild(new Container({ children: [body] })),
      };
      made.root.position.set(x, y);
      made.root.zIndex = rank * 1e6 + y;
      made.body.y = 0;
      scaled = null;
      posted.set(id, made);
      if (!root.parent) layer.addChild(root);
      dress(made);
    },
    update(time, zoom, view) {
      let changed = stale;
      stale = false;
      const step = zoomStep(zoom);
      if (settled !== step) {
        settled = step;
        const forms = formsAt([...posted.values()].map(({ post }) => post), step);
        for (const one of posted.values()) {
          const form = forms.get(one.post.id)!;
          if (form === one.form) continue;
          one.form = form;
          dress(one);
          changed = true;
        }
      }
      if (scaled !== zoom) {
        scaled = zoom;
        for (const { root: own, post: { urgent } } of posted.values()) own.scale.set(signSize(zoom, urgent) / zoom);
        changed ||= posted.size > 0;
      }
      const reach = 80 / zoom;
      for (const { post: { x, y }, root: own, body, form, sign: { shape } } of posted.values()) {
        const seen = form !== 'none' && x > view.left - reach && x < view.right + reach && y > view.top - reach && y < view.bottom + reach;
        if (own.visible !== seen) {
          own.visible = seen;
          changed = true;
        }
        if (!seen || (shape !== 'severe' && shape !== 'meeting')) continue;
        const { height, pace } = HOP[shape];
        // Each at its own time, by where it stands.
        const up = time === null || form === 'token' ? 0 : -height * Math.abs(Math.sin((time * pace + x * 0.0013) * Math.PI));
        if (body.y === up) continue;
        body.y = up;
        changed = true;
      }
      return changed;
    },
    at(point, zoom) {
      let best: Posted | null = null;
      for (const one of posted.values()) {
        if (one.form === 'none') continue;
        const size = signSize(zoom, one.post.urgent) / zoom;
        const [middle, touch] = one.form === 'whole' ? [MIDDLE, TOUCH] : [10, 11];
        const away = Math.hypot(point.x - one.post.x, point.y - (one.post.y - middle * size));
        if (away <= touch * size && (!best || one.root.zIndex > best.root.zIndex)) best = one;
      }
      return best && best.post.id;
    },
    top(id, zoom) {
      const one = posted.get(id);
      if (!one || one.form === 'none') return null;
      return one.post.y - (TALL[one.form] * signSize(zoom, one.post.urgent)) / zoom;
    },
    destroy() {
      root.destroy({ children: true });
      posted.clear();
    },
  };
}
