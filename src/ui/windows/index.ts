/** Every window, in the order of the computer's programs. Each worker edits only their own window files. */
import { building } from './building.tsx';
import { buildings } from './buildings.tsx';
import { finances } from './finances.tsx';
import { inbox } from './inbox.tsx';
import { jobs } from './jobs.tsx';
import { proposals } from './proposals.tsx';
import { shops } from './shops.tsx';
import type { WindowDef } from './types.ts';
import { workers } from './workers.tsx';

export const windows: readonly WindowDef[] = [building, buildings, inbox, workers, jobs, proposals, finances, shops];
