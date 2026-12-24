// The signs over buildings in trouble: a clay shape that says how bad it is, with an icon of the windows
// on it. Drawn from the same SVG and light as the windows' icons, so the two always match.
import fontUrl from '@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2?url';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ClayLight, Icon, type IconName } from '../../src/ui/clay/Icon.tsx';
import { ISSUES } from '../../src/config/balance.ts';
import type { IssueType } from '../../src/contracts/types.ts';
import type { Shot } from './studio.ts';

/** Image pixels per CSS pixel. */
const DETAIL = 3;
const CREAM = '#fff3da';
const el = createElement;
const path = (d: string, fill: string, extra = {}): ReactNode => el('path', { d, fill, ...extra });

/** Ten points, for what cannot wait. */
const burst = (outer: number, inner: number): string => `M${Array.from({ length: 20 }, (_, i) => {
  const angle = (i * Math.PI) / 10 - Math.PI / 2;
  const r = i % 2 ? inner : outer;
  return `${(50 + r * Math.cos(angle)).toFixed(1)} ${(50 + r * Math.sin(angle)).toFixed(1)}`;
}).join('L')}z`;
const round = (r: number): string => `M${50 - r} 50a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const diamond = (r: number): string => `M50 ${50 - r}L${50 + r} 50L50 ${50 + r}L${50 - r} 50z`;
const box = (x: number, y: number, w: number, h: number): string => `M${x} ${y}h${w}v${h}h${-w}z`;

/** Each shape twice: its coloured edge and the pale face the icon sits on. In a 100 by 100 box, with a tip below. */
const SHAPES = {
  meeting: { colour: '#7a3f86', edge: 'M15 13h70v57H61L50 92 39 70H15z', face: 'M18 16h64v51H18z', join: 12, icon: 48, y: 41 },
  severe: { colour: '#c02f2a', edge: burst(43, 36), face: round(31), join: 4, icon: 50, y: 50 },
  moderate: { colour: '#e07f1f', edge: diamond(39), face: diamond(31), join: 9, icon: 44, y: 50 },
  minor: { colour: '#4d7f95', edge: round(38), face: round(31), join: 1, icon: 48, y: 50 },
  late: { colour: '#96703f', edge: box(17, 17, 66, 66), face: box(22, 22, 56, 56), join: 9, icon: 52, y: 50 },
} as const;
type Shape = keyof typeof SHAPES;

/** How large a sign is on screen, in CSS pixels. */
const SIZE: Record<Shape, number> = { meeting: 68, severe: 60, moderate: 52, minor: 46, late: 48 };
const TOKEN = 20;

const light = (id: string, spread: number, raise: number): ReactNode => el('filter', { id, x: '-20%', y: '-20%', width: '140%', height: '140%', colorInterpolationFilters: 'sRGB' },
  el('feGaussianBlur', { in: 'SourceAlpha', stdDeviation: spread, result: 'bulge' }),
  el('feDiffuseLighting', { in: 'bulge', surfaceScale: raise, diffuseConstant: 1.15, lightingColor: '#fff', result: 'shade' }, el('feDistantLight', { azimuth: 235, elevation: 58 })),
  el('feComposite', { in: 'SourceGraphic', in2: 'shade', operator: 'arithmetic', k1: 0.85, k2: 0.2, result: 'lit' }),
  el('feComposite', { in: 'lit', in2: 'SourceAlpha', operator: 'in', result: 'lump' }),
  el('feDropShadow', { in: 'lump', dx: 0.8, dy: 2.2, stdDeviation: 1.8, floodColor: '#2c1a14', floodOpacity: 0.5 }));

const lump = (d: string, colour: string, join: number, filter: string): ReactNode =>
  path(d, colour, { stroke: colour, strokeWidth: join, strokeLinejoin: 'round', filter: `url(#${filter})` });

/** The windows' icon as it is, placed on the sign. */
const placed = (name: IconName, size: number, y: number): ReactNode =>
  el('svg', { x: 50 - size / 2, y: y - size / 2, width: size, height: size, viewBox: '0 0 48 48', overflow: 'visible' },
    el(Icon, { name, size: 48 }));

const tip = (colour: string): ReactNode => lump('M40 78h20L50 94z', colour, 5, 'big');

function sign(shape: Shape, icon: IconName, crowd = false): ReactNode[] {
  const { colour, edge, face, join, icon: size, y } = SHAPES[shape];
  const parts: ReactNode[] = [];
  if (shape !== 'meeting') parts.push(tip(colour));
  // A pale rim, so that the sign stands out from any roof.
  parts.push(path(edge, CREAM, { stroke: CREAM, strokeWidth: join + 7, strokeLinejoin: 'round', filter: 'url(#big)' }));
  parts.push(lump(edge, colour, join, 'big'), lump(face, CREAM, Math.max(2, join - 4), 'soft'));
  if (crowd) parts.push(...[-19, 19].map((x) => el('g', { transform: `translate(${x} 1)` }, placed(icon, size * 0.75, y))));
  parts.push(placed(icon, size, y));
  return parts;
}

const clock = (): ReactNode[] => [
  path(round(46), CREAM, { filter: 'url(#big)' }), lump(round(38), '#c02f2a', 1, 'big'), lump(round(26), CREAM, 1, 'soft'),
  path('M50 34v18l12 8', 'none', { stroke: '#3b2a26', strokeWidth: 9, strokeLinecap: 'round', strokeLinejoin: 'round' }),
];

const token = (shape: Shape): ReactNode[] => {
  const { colour, edge, join } = SHAPES[shape];
  return [path(edge, CREAM, { stroke: CREAM, strokeWidth: join + 16, strokeLinejoin: 'round', filter: 'url(#big)' }), lump(edge, colour, join, 'big')];
};

async function shoot(name: string, size: number, content: ReactNode[], foot: number, write?: (context: CanvasRenderingContext2D) => void): Promise<Shot> {
  const pixels = Math.round(size * DETAIL);
  const drawing = el('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: '0 0 100 100', width: pixels, height: pixels },
    el('defs', null, light('big', 3, 7), light('soft', 2, 3)), el(ClayLight), ...content);
  // The markup of React says `aria-hidden` and `style`, which an SVG image allows.
  const image = new Image();
  image.src = `data:image/svg+xml,${encodeURIComponent(renderToStaticMarkup(drawing))}`;
  await image.decode();
  const canvas = Object.assign(document.createElement('canvas'), { width: pixels, height: pixels });
  const context = canvas.getContext('2d')!;
  context.drawImage(image, 0, 0, pixels, pixels);
  write?.(context);
  return { name, image: context.getImageData(0, 0, pixels, pixels), anchorX: pixels / 2, anchorY: (pixels * foot) / 100, scale: DETAIL };
}

export async function signShots(): Promise<Shot[]> {
  document.fonts.add(await new FontFace('Sign', `url(${fontUrl})`, { weight: '300 700' }).load());
  const count = (text: string) => (context: CanvasRenderingContext2D): void => {
    context.scale(context.canvas.width / 100, context.canvas.width / 100);
    context.font = `700 ${text.length > 1 ? 50 : 64}px Sign`;
    context.textAlign = 'center';
    context.textBaseline = 'alphabetic';
    context.fillStyle = '#fff8e8';
    const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = context.measureText(text);
    context.fillText(text, 50, 50 + (up - down) / 2);
  };
  const badge = [path(round(46), CREAM, { filter: 'url(#big)' }), lump(round(38), '#45302a', 1, 'big')];
  return Promise.all([
    shoot('sign-meeting', SIZE.meeting, sign('meeting', 'workers', true), 95),
    ...(Object.keys(ISSUES) as IssueType[]).map((issue) => shoot(`sign-${issue}`, SIZE[ISSUES[issue].severity], sign(ISSUES[issue].severity, issue), 98)),
    // Power or water cut off for an unpaid bill: as bad as any outage, and paying is what helps.
    shoot('sign-cut', SIZE.severe, sign('severe', 'coin'), 98),
    ...([['bill', 'coin'], ['email', 'inbox'], ['cleaning', 'broom'], ['majorRepair', 'tools'], ['inspection', 'buildings']] as const)
      .map(([kind, icon]) => shoot(`sign-${kind}`, SIZE.late, sign('late', icon), 98)),
    ...(Object.keys(SHAPES) as Shape[]).map((shape) => shoot(`token-${shape}`, TOKEN, token(shape), 50)),
    shoot('late', 24, clock(), 50),
    ...['2', '3', '4', '5', '6', '7', '8', '9', '9+'].map((text) => shoot(`count-${text}`, 24, badge, 50, count(text))),
  ]);
}
