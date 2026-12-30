import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import type { CreateTownView } from '../contracts/view.ts';
import { App } from './App.tsx';
import { createAwayMemory } from './away.ts';
import { browserStorage, createSaves } from './saves.ts';
import { createTutorialMemory } from './TutorialMemory.ts';

const host = document.getElementById('root');
if (!host) throw new Error('Missing #root element');

const options = import.meta.env.DEV ? (await import('./dev.ts')).readOptions(location.search) : null;

/** Whole and below 2^32, like the seeds the engine makes after a sale. */
const randomSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0]!;
const newSeed = () => options?.seed ?? randomSeed();

/** Loaded apart from the rest: without the map the game still works. */
const createTownView: CreateTownView = async (...args) =>
  (await import('../town/view/view.ts')).createTownView(...args);

createRoot(host).render(
  <StrictMode>
    <App
      saves={createSaves(browserStorage())} sample={options?.sample ?? undefined}
      tutorial={createTutorialMemory(browserStorage())} away={createAwayMemory(browserStorage())} newSeed={newSeed} createTownView={createTownView}
    />
  </StrictMode>,
);
