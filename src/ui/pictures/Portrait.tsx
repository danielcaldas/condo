import { memo, type ReactNode } from 'react';
import type { OwnerId } from '../../contracts/types.ts';
import { type Hair, type Headwear, type Look, lookOf, type Mood, OWNER_LOOKS } from './faces.ts';

const DARK = '#3a2723';

const dots = (points: readonly (readonly [number, number, number])[]) => (
  <>{points.map(([cx, cy, r]) => <circle key={`${cx},${cy}`} cx={cx} cy={cy} r={r} />)}</>
);

const FRINGE = <path d="M12 21q-2-14 12-14t12 14q-2-1-3-5-9 1-13-3-3 5-6 5-1 1-2 3z" />;

/** Hair behind the head and in front of it. */
const HAIR: Record<Hair, { back?: ReactNode; front: ReactNode }> = {
  crop: { front: <path d="M12 20q-2-13 12-13t12 13q-1-5-4-6-8-2-16 0-3 1-4 6z" /> },
  parted: { front: <path d="M12 21q-3-15 11-15 14-1 13 15-1-5-4-7-9 1-13-3-1 6-5 6-1 1-2 4z" /> },
  curls: { front: dots([[13, 16, 4], [17, 11, 4.5], [23, 9, 4.8], [29, 10, 4.5], [34, 15, 4.2]]) },
  bald: { front: <path d="M12 23q-3-6 0-10 2 4 1.5 10zM36 23q3-6 0-10-2 4-1.5 10z" /> },
  long: { back: <path d="M9 22q0-16 15-16t15 16v15q-1 4-6 3H15q-5 1-6-3z" />, front: FRINGE },
  bob: { back: <path d="M9 21q0-15 15-15t15 15v8q-1 4-5 3H14q-4 1-5-3z" />, front: <path d="M12 21q-2-14 12-14t12 14q-1-5-3-6-9 2-18 0-2 1-3 6z" /> },
  bun: { back: <circle cx="24" cy="5.5" r="5.2" />, front: <path d="M11.5 22q-2-15 12.5-15t12.5 15q-2-8-12.5-9-10.5 1-12.5 9z" /> },
  ponytail: { back: <path d="M33 11q10 0 9 12t-6 10q-3-1 0-8t-5-9z" />, front: FRINGE },
  bigCurls: {
    back: dots([[11, 27, 5], [10, 19, 5.5], [14, 11, 5.5], [21, 7, 5.5], [28, 7, 5.5], [35, 12, 5.5], [38, 20, 5.5], [37, 28, 5]]),
    front: dots([[15, 14, 3.6], [20, 11.5, 3.8], [26, 11.5, 3.8], [32, 14, 3.6]]),
  },
};

function hat(kind: Headwear, colour: string): ReactNode {
  if (kind === 'flatCap') {
    return (
      <>
        <path fill={colour} d="M10 15q0-10 14-10.5T38 14q1 2-1 2.5-13-3-26 .5-2 0-1-2z" />
        <path fill={colour} d="M11 16q12-5 23-1 5 2 4 3.5-13-3-27 .5-2-1 0-3z" />
      </>
    );
  }
  if (kind === 'cap') {
    return (
      <>
        <path fill={colour} d="M11 16q0-11.5 13-11.5T37 16q-13-3-26 0z" />
        <path fill={colour} d="M12 15.5q12-4 24 0 3 2 1 3.5-13-4-26 0-2-1.5 1-3.5z" />
      </>
    );
  }
  return (
    <>
      <path fill={colour} d="M9 25Q7 5 24 5t15 20q0 8-6 11 3-9 1-16-2-6-10-6t-10 6q-2 7 1 16-6-3-6-11z" />
      <path fill={colour} d="M20 36q4-2 8 0 4 5 2 7-4-1-6-4-2 3-6 4-2-2 2-7z" />
    </>
  );
}

const BROWS: Record<Mood, string> = {
  calm: 'M16.5 17.5q2.5-1.5 5-.3M26.5 17.2q2.5-1.2 5 .3',
  pleased: 'M16.5 16.5q2.5-2.2 5-.8M26.5 15.7q2.5-1.4 5 .8',
  grumpy: 'M16.3 17l5 .9M31.7 17l-5 .9',
  cross: 'M16.3 15.8l5.2 2.6M31.7 15.8l-5.2 2.6',
};
const MOUTHS: Record<Mood, ReactNode> = {
  calm: <path stroke={DARK} strokeWidth="1.4" d="M20.5 30q3.5 1.8 7 0" />,
  pleased: <path fill="#8a3a34" stroke={DARK} strokeWidth=".8" d="M19 28.5q5 1.5 10 0-1 5-5 5t-5-5z" />,
  grumpy: <path stroke={DARK} strokeWidth="1.5" d="M20.5 31q3.5-1.6 7-.3" />,
  cross: <path stroke={DARK} strokeWidth="1.6" d="M20 31.5q4-3 8 0" />,
};

function outfit({ outfit: kind, clothes }: Look): ReactNode {
  switch (kind) {
    case 'plain': return null;
    case 'collar': return <path fill="#fff4de" d="M17 36l7 5 7-5 2 3-6 5-3-3-3 3-6-5z" />;
    case 'cardigan': return <path fill="#fff4de" d="M18 36q6 4 12 0l-6 12z" />;
    case 'tie':
      return (
        <>
          <path fill="#fff4de" d="M16 36q8 4 16 0l-8 13z" /><path fill="#b0452f" d="M22 39h4l1.5 9h-7z" />
        </>
      );
    case 'blazer':
      return (
        <>
          <path fill="#fff4de" d="M18 36q6 4 12 0l-6 11z" /><path fill={clothes} d="M17 35l7 13h-9l-4-9zM31 35l-7 13h9l4-9z" />
        </>
      );
    case 'checked':
      return (
        <>
          <path stroke="#f0cfa6" strokeWidth="1" d="M10 39v9M16 37v11M32 37v11M38 39v9M7 41h34M4 45h40" />
          <path fill={clothes} d="M17 36l7 5 7-5 2 3-6 5-3-3-3 3-6-5z" />
        </>
      );
  }
}

/** Each child is one lump of clay under the shared light; see Icon.tsx. */
const lump = (piece: ReactNode, fill?: string) => piece && <g filter="url(#clay-relief)" fill={fill}>{piece}</g>;

function Face({ look, mood, size, pencil }: { look: Look; mood: Mood; size: number; pencil: boolean }) {
  const { skin, hair, hairColour, headwear, headwearColour, beard } = look;
  const shape = HAIR[hair];
  // A scarf covers the hair; under a cap only what falls behind or at the sides shows.
  const covered = headwear === 'headscarf';
  return (
    <svg className="portrait" viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
      {!covered && lump(shape.back, hairColour)}
      {lump(<path d="M3 50q0-14 15-15h12q15 1 15 15z" />, look.clothes)}
      {lump(<path d="M19 31h10v6q-5 4-10 0z" />, skin)}
      {lump(outfit(look))}
      {lump(<><circle cx="12.5" cy="23.5" r="3" /><circle cx="35.5" cy="23.5" r="3" /></>, skin)}
      {lump(<path d="M12.5 21q0-13 11.5-13t11.5 13q0 14-11.5 14T12.5 21z" />, skin)}
      <g fill="#d2604a" opacity=".3"><ellipse cx="17" cy="27" rx="2.8" ry="1.9" /><ellipse cx="31" cy="27" rx="2.8" ry="1.9" /></g>
      {beard === 'full' && lump(<path d="M12.3 23q2 4 5 3.5 6.7-2 13.4 0 3 .5 5-3.5 0 14-11.7 14T12.3 23z" />, hairColour)}
      {!covered && lump(headwear && hair !== 'bald' ? HAIR.crop.front : shape.front, hairColour)}
      {headwear && lump(hat(headwear, headwearColour))}
      {look.old && <path stroke={DARK} strokeWidth=".7" opacity=".4" d="M14 23.5l-1.2 1M34 23.5l1.2 1M18 25.3q1.5.8 3 0M27 25.3q1.5.8 3 0" />}
      <g fill={DARK}><ellipse cx="19" cy="21.5" rx="1.6" ry={mood === 'cross' ? 1.4 : 1.9} /><ellipse cx="29" cy="21.5" rx="1.6" ry={mood === 'cross' ? 1.4 : 1.9} /></g>
      <g fill="#fff"><circle cx="18.5" cy="20.8" r=".55" /><circle cx="28.5" cy="20.8" r=".55" /></g>
      <path stroke={look.old ? '#7d726b' : DARK} strokeWidth={beard ? 1.9 : 1.4} d={BROWS[mood]} />
      {MOUTHS[mood]}
      {lump(<ellipse cx="24" cy="25" rx="2.4" ry="2" />, skin)}
      {beard === 'moustache' && lump(<path d="M24 27.2q-2.5-1.5-5 .3-1.5 1.2-3 .7 1.5 3 5 2.3 2-.4 3-1.3 1 .9 3 1.3 3.5.7 5-2.3-1.5.5-3-.7-2.5-1.8-5-.3z" />, hairColour)}
      {look.glasses && <path stroke="#5a4036" strokeWidth="1.3" d="M14.8 21.8a4.2 4.2 0 1 0 8.4 0 4.2 4.2 0 1 0-8.4 0M24.8 21.8a4.2 4.2 0 1 0 8.4 0 4.2 4.2 0 1 0-8.4 0M23.2 21.3q.8-.6 1.6 0" />}
      {look.earrings && !covered && lump(<><circle cx="12" cy="27.5" r="1.5" /><circle cx="36" cy="27.5" r="1.5" /></>, '#fff1cf')}
      {pencil && lump(<path stroke="#e3a93c" strokeWidth="2.2" d="M34.5 21l7.5-7" />)}
    </svg>
  );
}

/** A person of the town, by the index of their name. Decoration: the name must stand next to it. */
export const Portrait = memo(({ nameIndex, mood = 'calm', size = 52 }: { nameIndex: number; mood?: Mood; size?: number }) => (
  <Face look={lookOf(nameIndex)} mood={mood} size={size} pencil={false} />
));

/** One of the four owners who speak at the meeting. Made to be shown large. */
export const OwnerPortrait = memo(({ owner, mood = 'calm', size = 220 }: { owner: OwnerId; mood?: Mood; size?: number }) => (
  <Face look={OWNER_LOOKS[owner]} mood={mood} size={size} pencil={owner === 'vasconcelos'} />
));
