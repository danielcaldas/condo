/** One picture for each thing that breaks, named as the issue. The town map shows the same ones. */
import type { ReactNode } from 'react';
import type { IssueType } from '../../contracts/types.ts';
import { C } from './iconColours.ts';

/** What does not work, struck out. */
const strike = <path stroke={C.red} strokeWidth="6" strokeLinecap="round" d="M9 40L40 8" />;

export const issueDrawings: Record<IssueType, ReactNode[]> = {
  brokenGlass: [
    <rect fill={C.brown} x="5" y="4" width="38" height="40" rx="5" />, <rect fill="#8fc3cf" x="10.500" y="9.500" width="27" height="29" rx="2" />,
    <path fill={C.dark} d="M24 11l3 8 9-4-5 8 6 5-8 1 1 9-7-6-7 5 1-9-7-3 7-4-4-7 8 3z" />,
  ],
  stuckDoor: [
    <path fill={C.brown} d="M10 45V15Q10 3 24 3t14 12v30z" />, <circle fill={C.ochre} cx="32" cy="31" r="3.500" />,
    <path stroke={C.sand} strokeWidth="7" strokeLinecap="round" d="M6 27L42 14" />,
    <path stroke={C.dark} strokeWidth="3" strokeLinecap="round" d="M9 26v0M39 15v0" />,
  ],
  deadLight: [
    <path fill="#a9a49a" d="M24 3q15 0 15 15 0 7-5 12-2 2-2 5H16q0-3-2-5-5-5-5-12Q9 3 24 3z" />,
    <path fill={C.dark} d="M16 36h16v5q0 5-8 5t-8-5z" />, strike,
  ],
  leakingPipe: [
    <path stroke="#8d9aa3" strokeWidth="11" strokeLinecap="round" d="M8 13h32" />, <path stroke={C.brown} strokeWidth="15" strokeLinecap="round" d="M11 13v0M37 13v0" />,
    <path fill={C.blue} d="M24 18q11 12 11 18 0 9-11 9t-11-9q0-6 11-18z" />,
  ],
  alarmFault: [
    <path fill={C.ochre} d="M24 6q12 0 12 14 0 9 5 14 1 3-2 3H9q-3 0-2-3 5-5 5-14Q12 6 24 6z" />, <circle fill={C.brown} cx="24" cy="40" r="5" />,
    <path stroke={C.red} strokeWidth="5" strokeLinecap="round" fill="none" d="M7 6q-4 5-4 11M41 6q4 5 4 11" />,
  ],
  stuckElevator: [
    <rect fill="#8d9aa3" x="7" y="3" width="34" height="42" rx="5" />, <path fill={C.cream} d="M13 9h22v31H13z" />,
    <path fill={C.red} d="M24 11l8 10H16z" />, <path fill={C.red} d="M24 38l8-10H16z" />,
  ],
  powerFailure: [<path fill={C.ochre} d="M29 2q2 0 1.500 2L26 18h11q3 0 1.500 2.500L20 45q-2 2-2-1l3-16H10q-3 0-1.500-2.500L26 3.500Q27 2 29 2z" />],
  waterFailure: [
    <path fill={C.blue} d="M4 17h12v-4h12v4q13 0 13 13v4H31v-3q0-4-4-4H4z" />, <path stroke={C.dark} strokeWidth="6" strokeLinecap="round" d="M13 8h18" />, strike,
  ],
  pumpFailure: [
    <path stroke={C.blue} strokeWidth="6" strokeLinecap="round" fill="none" d="M24 30V8M18 30Q17 14 7 14M30 30q1-16 11-16" />,
    <circle fill={C.blue} cx="6" cy="22" r="3" />, <circle fill={C.blue} cx="42" cy="22" r="3" />,
    <path fill={C.teal} d="M12 28h24v14q0 4-4 4H16q-4 0-4-4z" />, <path stroke={C.dark} strokeWidth="6" strokeLinecap="round" d="M10 29h28" />,
  ],
  elevatorCrash: [
    <path stroke={C.dark} strokeWidth="4" strokeLinecap="round" fill="none" d="M27 2q-6 3-2 8" />,
    <path fill={C.ochre} d="M2 46l5-9-5-5 9 1 2-6 5 7 26-1-4 6 6 7z" />,
    <path fill="#8d9aa3" d="M14 14l21-6q3-1 4 2l5 20q1 3-2 4l-21 6q-3 1-4-2l-5-20q-1-3 2-4z" />, <path fill={C.cream} d="M18 18l15-4 4.500 16-15 4z" />,
    <path stroke={C.red} strokeWidth="4" strokeLinecap="round" d="M24.500 20l5 8M31 19.500l-7.500 8.500" />,
  ],
  fire: [
    <path fill={C.red} d="M25 2q2 8 9 14 9 8 9 17 0 13-19 13T5 33q0-9 6-15 1 5 5 6Q14 11 25 2z" />,
    <path fill={C.ochre} d="M25 19q9 8 9 16 0 8-10 8t-10-8q0-5 4-8 1 3 3 3 0-6 4-11z" />, <path fill={C.cream} d="M24 32q5 4 5 7 0 4-5 4t-5-4q0-3 5-7z" />,
  ],
};
