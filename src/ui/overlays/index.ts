/** Things drawn over the windows. Each shows itself when the game calls for it, and nothing otherwise. */
import type { FC } from 'react';
import { Alerts } from './alerts.tsx';
import { Scenes } from './Scenes.tsx';

export const overlays: readonly FC[] = [Alerts, Scenes];
