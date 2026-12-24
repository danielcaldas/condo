/** Icons modelled from flat shapes: the shared light below gives each piece its rounded clay relief. */
import type { ReactNode } from 'react';

const C = {
  red: '#cf5a36', roof: '#b9472a', blue: '#5b83ad', cream: '#f7e8c9', sand: '#e2c391', ochre: '#e3a93c',
  teal: '#2f9490', green: '#7fa04a', dark: '#4b3a36', brown: '#8a5a3c', pink: '#e39c86', lilac: '#a98bc4',
};

const drawings = {
  computer: [
    <path fill={C.brown} d="M17 33h14l3 9H14z" />, <rect fill={C.cream} x="4" y="5" width="40" height="31" rx="8" />,
    <rect fill={C.teal} x="10" y="10" width="28" height="19" rx="5" />,
    <path stroke={C.cream} strokeWidth="3" strokeLinecap="round" fill="none" d="M16 17h9M16 23h14" />,
  ],
  buildings: [
    <rect fill={C.cream} x="9" y="14" width="30" height="30" rx="3" />, <path fill={C.red} d="M24 2l20 13q0 4-4 4H8q-4 0-4-4z" />,
    <path stroke={C.dark} strokeWidth="5" strokeLinecap="round" d="M17 26v2M31 26v2M17 36v1M31 36v1" />,
    <rect fill={C.teal} x="21" y="33" width="6" height="11" rx="3" />,
  ],
  inbox: [
    <rect fill={C.cream} x="4" y="10" width="40" height="29" rx="6" />,
    <path fill={C.sand} d="M6 13q0-3 4-3h28q4 0 4 3L27 27q-3 2.5-6 0z" />, <circle fill={C.red} cx="24" cy="26" r="5" />,
  ],
  workers: [
    <path fill={C.blue} d="M7 44q0-16 17-16t17 16z" />, <circle fill={C.pink} cx="24" cy="21" r="11" />,
    <path fill={C.ochre} d="M11 18q0-14 13-14t13 14q5 0 5 2t-5 2H11q-5 0-5-2t5-2z" />,
  ],
  jobs: [
    <rect fill={C.brown} x="3" y="6" width="42" height="33" rx="6" />, <rect fill={C.cream} x="9" y="12" width="13" height="19" rx="2" />,
    <rect fill={C.ochre} x="26" y="11" width="13" height="15" rx="2" />, <circle fill={C.red} cx="15.5" cy="13" r="3" />,
    <circle fill={C.teal} cx="32.5" cy="12" r="3" />,
  ],
  proposals: [
    <rect fill={C.cream} x="7" y="4" width="29" height="40" rx="5" />,
    <path stroke={C.brown} strokeWidth="3" strokeLinecap="round" d="M14 14h15M14 21h15M14 28h8" />,
    <path fill={C.red} d="M38 15l6 5-17 20-8 3 2-8z" />,
  ],
  finances: [
    <ellipse fill={C.ochre} cx="19" cy="38" rx="15" ry="6" />, <ellipse fill={C.ochre} cx="21" cy="31" rx="15" ry="6" />,
    <ellipse fill={C.ochre} cx="18" cy="24" rx="15" ry="6" />, <circle fill={C.ochre} cx="32" cy="15" r="12" />,
    <path stroke={C.brown} strokeWidth="3" strokeLinecap="round" fill="none" d="M36 10q-7-3-8 5t8 5M25 13.5h7M25 17h7" />,
  ],
  shops: [
    <rect fill={C.cream} x="8" y="18" width="32" height="26" rx="3" />, <rect fill={C.teal} x="13" y="28" width="9" height="16" rx="3" />,
    <rect fill={C.blue} x="26" y="28" width="10" height="9" rx="2" />,
    <path fill={C.red} d="M8 6h32l5 14q0 5-4.5 5T36 21q0 4-4 4t-4-4q0 4-4 4t-4-4q0 4-4 4t-4-4q0 4-4.5 4T3 20z" />,
  ],
  coin: [
    <circle fill={C.ochre} cx="24" cy="24" r="21" />,
    <path stroke={C.brown} strokeWidth="4" strokeLinecap="round" fill="none" d="M32 15q-13-5-15 9t15 9M12 20.5h13M12 27.5h13" />,
  ],
  medal: [
    <path fill={C.blue} d="M12 26l-5 17 8-2 5 5 5-18zM36 26l5 17-8-2-5 5-5-18z" />, <circle fill={C.ochre} cx="24" cy="19" r="16" />,
    <path fill={C.cream} d="M24 9l3 6 7 1-5 5 1 7-6-3.5-6 3.5 1-7-5-5 7-1z" />,
  ],
  star: [<path fill={C.ochre} d="M24 3q2 0 3 2.5l4.5 10 11 1.5q5 1 1.5 5l-8 8 2 11q0 5-4.5 3L24 38.5 14.5 44q-4.5 2-4.5-3l2-11-8-8q-3.5-4 1.5-5l11-1.5L21 5.5Q22 3 24 3z" />],
  starEmpty: [<path fill="#d9c19a" d="M24 10q1.5 0 2.300 2l3 6.5 7.5 1q3.5 1 1 3.5L32.5 28l1.3 7.5q0 3.5-3 2L24 34l-6.800 3.5q-3 1.5-3-2L15.5 28l-5.300-5q-2.5-2.5 1-3.5l7.5-1 3-6.5q.8-2 2.300-2z" />],
  pause: [<rect fill="currentColor" x="9" y="7" width="11" height="34" rx="5" />, <rect fill="currentColor" x="28" y="7" width="11" height="34" rx="5" />],
  play: [<path fill="currentColor" d="M12 11q0-7 6-4l21 13q5 4 0 8L18 41q-6 3-6-4z" />],
  fast: [
    <path fill="currentColor" d="M4 13q0-7 6-3l13 10q5 4 0 8L10 38q-6 4-6-3z" />,
    <path fill="currentColor" d="M24 13q0-7 6-3l13 10q5 4 0 8L30 38q-6 4-6-3z" />,
  ],
  close: [<path stroke="currentColor" strokeWidth="8" strokeLinecap="round" d="M12 12l24 24M36 12L12 36" />],
  pin: [<path fill={C.teal} d="M24 46Q7 28 7 18a17 16 0 0 1 34 0q0 10-17 28z" />, <circle fill={C.cream} cx="24" cy="18" r="7" />],
  tools: [
    <path stroke={C.brown} strokeWidth="8" strokeLinecap="round" d="M11 38l17-17" />,
    <path fill={C.blue} d="M23 11l12-7q3 5 9 11-3 3-7 1l-8 10-8-8z" />,
  ],
  broom: [
    <path stroke={C.brown} strokeWidth="5" strokeLinecap="round" d="M40 5L25 24" />,
    <path fill={C.ochre} d="M21 19l10 8-7 16q-12 0-20-9z" />, <path stroke={C.red} strokeWidth="5" strokeLinecap="round" d="M19 21l11 9" />,
  ],
} satisfies Record<string, ReactNode[]>;

export type IconName = keyof typeof drawings;
export const iconNames = Object.keys(drawings) as IconName[];

/** Decoration only: put the meaning in the text next to it. */
export function Icon({ name, size = 28 }: { name: IconName; size?: number }) {
  return (
    <svg className="clay-icon" viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
      {drawings[name].map((piece, i) => <g key={i} filter="url(#clay-relief)">{piece}</g>)}
    </svg>
  );
}

/** Soft light from the upper left. Each piece bulges like a pressed lump and shades what is under it. */
export function ClayLight() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <filter id="clay-relief" filterUnits="userSpaceOnUse" x="-4" y="-4" width="56" height="56" colorInterpolationFilters="sRGB">
        <feGaussianBlur in="SourceAlpha" stdDeviation="2" result="bulge" />
        <feDiffuseLighting in="bulge" surfaceScale="4.5" diffuseConstant="1.15" lightingColor="#fff" result="shade">
          <feDistantLight azimuth="235" elevation="58" />
        </feDiffuseLighting>
        <feSpecularLighting in="bulge" surfaceScale="3" specularConstant=".3" specularExponent="14" lightingColor="#fff3d6" result="sheen">
          <feDistantLight azimuth="235" elevation="50" />
        </feSpecularLighting>
        <feComposite in="SourceGraphic" in2="shade" operator="arithmetic" k1=".85" k2=".17" result="lit" />
        <feComposite in="lit" in2="sheen" operator="arithmetic" k2="1" k3=".6" result="glowing" />
        <feComposite in="glowing" in2="SourceAlpha" operator="in" result="lump" />
        <feDropShadow in="lump" dx=".7" dy="1.3" stdDeviation=".9" floodColor="#3b2219" floodOpacity=".38" />
      </filter>
    </svg>
  );
}
