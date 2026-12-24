/** Plays many games in worker threads. The results come in the order of the games, whoever played them. */
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import type { Overrides } from './overrides.ts';
import type { GameResult } from './results.ts';
import type { GameOrder, WorkerSetup } from './worker.ts';

export interface Run {
  strategies: readonly string[];
  /** This many, from `firstSeed` on. */
  seeds: number;
  firstSeed: number;
  weeks: number;
  threads: number;
  overrides: Overrides;
}

/** One processor core stays free. */
export const defaultThreads = (): number => Math.max(1, availableParallelism() - 1);

export async function playAll(run: Run, onProgress: (done: number, all: number) => void = () => {}): Promise<GameResult[]> {
  // Seed by seed, so that long and short games are spread evenly to the end.
  const orders: GameOrder[] = [];
  for (let seed = run.firstSeed; seed < run.firstSeed + run.seeds; seed += 1) {
    for (const strategy of run.strategies) orders.push({ index: orders.length, strategy, seed });
  }
  const results = new Array<GameResult>(orders.length);
  const workerData: WorkerSetup = { overrides: run.overrides, weeks: run.weeks };
  let next = 0;
  let done = 0;

  await Promise.all(Array.from({ length: Math.min(run.threads, orders.length) }, () => new Promise<void>((resolve, reject) => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { workerData });
    const giveNext = () => {
      const order = orders[next];
      next += 1;
      if (order) worker.postMessage(order);
      else void worker.terminate().then(() => resolve());
    };
    worker.on('message', ({ index, result }: { index: number; result: GameResult }) => {
      results[index] = result;
      done += 1;
      onProgress(done, orders.length);
      giveNext();
    });
    worker.on('error', reject);
    giveNext();
  })));
  return results;
}
