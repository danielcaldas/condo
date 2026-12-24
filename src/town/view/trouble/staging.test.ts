import { describe, expect, it } from 'vitest';
import type { IssueType, Size } from '../../../contracts/types.ts';
import { project } from '../iso.ts';
import { frames } from '../parts.ts';
import { buildingLook, type Face } from '../recipe.ts';
import { KINDS } from '../shape.ts';
import type { Trouble } from './facts.ts';
import { signHeight, stageOf, type Prop } from './staging.ts';

const SIZES: readonly Size[] = ['S', 'M', 'L'];
const FACES: readonly Face[] = ['l', 'r'];
const trouble = (issues: IssueType[], more: Partial<Trouble> = {}): Trouble => ({ issues, dirty: false, anger: 0, sign: null, ...more });
const stage = (issues: IssueType[], more: Partial<Trouble> = {}, id = 'b1', size: Size = 'M', front: Face = 'l') => stageOf({ id, size }, front, trouble(issues, more));
const names = (props: Prop[]): string[] => props.map(({ poses }) => poses[0]!);
const has = (props: Prop[], start: string): boolean => names(props).some((name) => name.startsWith(start));

/** The clay that stands for each issue; a power failure is darkness and candles. */
const SIGNS_OF: Record<IssueType, string[]> = {
  brokenGlass: ['M-broken', 'shards'], stuckDoor: ['pull'], deadLight: ['M-dark'], leakingPipe: ['leak', 'puddle'], alarmFault: ['siren'],
  stuckElevator: ['lift'], powerFailure: ['M-candle'], waterFailure: ['thirsty'], pumpFailure: ['geyser', 'puddle'],
  elevatorCrash: ['crash', 'shaft'], fire: ['fire', 'blaze', 'puff'],
};
const ISSUES = Object.keys(SIGNS_OF) as IssueType[];
/** Small buildings have no lift, pump or alarm to break. */
const POSSIBLE: Record<Size, IssueType[]> = {
  S: ['brokenGlass', 'stuckDoor', 'deadLight', 'leakingPipe', 'powerFailure', 'waterFailure', 'fire'], M: ISSUES, L: ISSUES,
};

describe('staging', () => {
  it('shows nothing where nothing is wrong', () => {
    expect(stage([])).toEqual({ dark: false, props: [] });
  });

  it.each(ISSUES)('shows %s with its own things and no others', (issue) => {
    for (const front of FACES) {
      const { props } = stage([issue], {}, 'b1', 'M', front);
      for (const start of SIGNS_OF[issue]) expect(names(props).join()).toContain(start);
      const all = Object.values(SIGNS_OF).flat();
      for (const start of all.filter((name) => !SIGNS_OF[issue].includes(name))) expect(has(props, start)).toBe(false);
    }
  });

  it('turns the lights out only in a power failure', () => {
    for (const issue of ISSUES) expect(stage([issue]).dark).toBe(issue === 'powerFailure');
  });

  it('shows everything at once when everything breaks, in every size', () => {
    for (const size of SIZES) {
      const { props, dark } = stage(POSSIBLE[size], { dirty: true, anger: 100 }, 'b1', size);
      expect(dark).toBe(true);
      for (const start of POSSIBLE[size].flatMap((issue) => SIGNS_OF[issue])) expect([start, has(props, start.replace('M-', `${size}-`))]).toEqual([start, true]);
      for (const start of ['rubbish', 'crowd']) expect(has(props, start)).toBe(true);
    }
  });

  it('piles up the rubbish when the cleaning is late', () => {
    expect(names(stage([], { dirty: true }).props)).toEqual(['rubbish']);
  });

  it('makes a scene at 100 and not before', () => {
    for (const size of SIZES) {
      for (const start of ['crowd', 'banner']) {
        expect(has(stage([], { anger: 99 }, 'b2', size).props, start)).toBe(false);
        expect(has(stage([], { anger: 100 }, 'b2', size).props, start)).toBe(true);
      }
      expect(names(stage([], { anger: 100 }, 'b2', size).props).join()).not.toMatch(/cross|(balcony|window|veranda)-shout/);
    }
  });

  it('sends neighbours to their balconies first, and to the windows after', () => {
    for (let i = 0; i < 60; i += 1) {
      for (const size of SIZES) {
        const { extras } = buildingLook(`h${i}`, size);
        // One bay over the front door stays free.
        const balconies = extras.flat().filter((name) => name === 'balcony' || name === 'veranda').length;
        const props = names(stage([], { anger: 99 }, `h${i}`, size).props);
        if (balconies > props.length) expect(props.join()).not.toContain('window');
        if (balconies === 0) expect(props.every((name) => name.startsWith('window'))).toBe(true);
        expect(props.length).toBeGreaterThan(2);
      }
    }
  });

  it('gives every wall spot to one thing at a time', () => {
    for (let i = 0; i < 40; i += 1) {
      for (const size of SIZES) {
        const { props } = stage(POSSIBLE[size], { anger: 100 }, `h${i}`, size, FACES[i % 2]);
        const onWall = props.filter(({ poses: [name] }) => /-(l|r)(-1)?$/.test(name!) && !/pull|dark/.test(name!));
        const places = onWall.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`);
        expect(new Set(places).size).toBe(places.length);
      }
    }
  });

  it('hangs nothing over the front door, nor over the open shaft of a lift', () => {
    const doorName = { S: 'S-dark', M: 'M-dark', L: 'L-dark' } as const;
    // A floor is 0.34 tiles high.
    const storey = -project(0, 0, 0.34).y;
    for (let i = 0; i < 40; i += 1) {
      for (const size of SIZES) {
        const { props } = stage(['deadLight', ...(size === 'S' ? [] : ['stuckElevator', 'elevatorCrash'] as const)], { anger: 100 }, `h${i}`, size, FACES[i % 2]);
        const others = props.filter(({ poses: [name] }) => !/^(crash|crowd)/.test(name!));
        for (const { x, y } of others.filter(({ poses: [name] }) => name!.startsWith(doorName[size]) || /^(lift|shaft)/.test(name!))) {
          const above = others.filter((other) => Math.abs(other.x - x) < 1 && other.y < y - 1 && other.y > y - storey * 1.5);
          expect(above).toEqual([]);
        }
      }
    }
  });

  it('keeps everything where it is while other things break and are mended', () => {
    for (const issue of ISSUES) {
      const alone = stage([issue]).props.filter(({ poses: [name] }) => !/candle|fire/.test(name!));
      const among = stage(ISSUES).props;
      for (const prop of alone) expect(among).toContainEqual(prop);
    }
  });

  it('keeps the same neighbours where they are as more come out', () => {
    const place = ({ poses: [name], x, y }: Prop): string => `${name!.replace(/-(cross|shout|rage)|-1$/g, '')} ${x} ${y}`;
    for (let anger = 30; anger < 99; anger += 1) {
      const next = stage([], { anger: anger + 1 }).props.map(place);
      for (const who of stage([], { anger }).props.map(place)) expect(next).toContain(who);
    }
  });

  it('is the same every time and different from one building to the next', () => {
    expect(stage(['fire'], { anger: 80 })).toEqual(stage(['fire'], { anger: 80 }));
    expect(stage(['fire'], { anger: 80 }, 'b3')).not.toEqual(stage(['fire'], { anger: 80 }));
  });

  it('puts things on the wall they are made for, and what is on the ground in front of the door', () => {
    for (const size of SIZES) {
      const wall = KINDS[size].width / 2;
      for (const front of FACES) {
        const { props } = stage(ISSUES, { anger: 100, dirty: true }, 'b4', size, front);
        for (const { poses: [name], x } of props) {
          const face = /-(l|r)(-1)?$/.exec(name!)?.[1];
          // The left wall is on the left half of the picture, up to the corner between both.
          if (face) expect(face === 'l' ? -x : x).toBeGreaterThan(0);
        }
        const feet = props.filter(({ poses: [name] }) => /^(crash|thirsty|rubbish|shards|crowd)/.test(name!));
        expect(feet.length).toBeGreaterThan(5);
        for (const { x, y } of feet) {
          // Back from pixels to the ground: outside the front wall, and on the lot or the pavement.
          const [across, down] = [x / 256, y / 128];
          const out = front === 'l' ? down - across : down + across;
          expect(out).toBeGreaterThan(wall);
          expect(out).toBeLessThan(0.7);
        }
      }
    }
  });

  it('shows in its first pose what the others do, for reduced motion', () => {
    for (const { poses } of stage(ISSUES, { anger: 80, dirty: true }).props) {
      expect(poses.length).toBeGreaterThan(0);
      for (const name of poses) {
        expect(frames).toHaveProperty([name]);
        expect(name.replace(/-\d$/, '')).toBe(poses[0]!.replace(/-\d$/, ''));
      }
    }
  });

  it('puts a sign above the roof', () => {
    // Every floor is 0.34 tiles high.
    for (const size of SIZES) {
      expect(signHeight({ id: 'b1', size })).toBeGreaterThan(-project(0, 0, buildingLook('b1', size).floors * 0.34).y);
    }
  });
});
