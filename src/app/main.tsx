import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import type { CreateTownView } from '../contracts/view.ts';
import { App } from './App.tsx';
import { browserStorage, createSaves } from './saves.ts';

const host = document.getElementById('root');
if (!host) throw new Error('Missing #root element');

const options = import.meta.env.DEV ? (await import('./dev.ts')).readOptions(location.search) : null;

/** Whole and below 2^32, like the seeds the engine makes after a sale. */
const randomSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;
const newSeed = () => options?.seed ?? randomSeed();

/** The map is on its way (tasks 5.2 and 5.5). Without it the game is played through the computer. */
const createTownView: CreateTownView = () => Promise.reject(new Error('The town map is not here yet'));

createRoot(host).render(
  <StrictMode>
    <App
      saves={createSaves(browserStorage())} sample={options?.sample ?? undefined}
      newSeed={newSeed} createTownView={createTownView}
    />
  </StrictMode>,
);
