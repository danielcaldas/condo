/** Things drawn over the windows. Each file shows itself when the game calls for it, and null otherwise. */
import type { FC } from 'react';
import { Alerts } from './alerts.tsx';
import { Endings } from './endings.tsx';
import { Meeting } from './meeting.tsx';

export const overlays: readonly FC[] = [Alerts, Meeting, Endings];
