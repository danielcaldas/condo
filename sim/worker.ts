/** A thread that plays the games it is given, one after another. */
import { parentPort, workerData } from 'node:worker_threads';
import { applyOverrides, type Overrides } from './overrides.ts';

export interface WorkerSetup { overrides: Overrides; weeks: number }
export interface GameOrder { index: number; strategy: string; seed: number }

const { overrides, weeks } = workerData as WorkerSetup;
applyOverrides(overrides);
const { playGame, realEngine } = await import('./play.ts');
const { strategyByName } = await import('./strategies.ts');

const engine = realEngine();
parentPort!.on('message', ({ index, strategy, seed }: GameOrder) => {
  parentPort!.postMessage({ index, result: playGame(engine, strategyByName(strategy), seed, weeks) });
});
