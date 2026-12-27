/** The people on the payroll: hiring, dismissal, departments, upgrades, specialization and absence. */
import { HIRING, SPECIALIZATION, TRAITS, UPGRADES, type UpgradeLevel } from '../../config/balance.ts';
import type { Command, CommandResult, Ctx } from '../../contracts/api.ts';
import type { Candidate, Department, GameState, Id, Specialty, Worker } from '../../contracts/types.ts';
import { weeklyWageCents } from '../../rules/money.ts';
import { isWeekend } from '../../rules/time.ts';
import { nearestShopAccess } from '../core/routes.ts';
import { newId, stopActor, tileOf } from '../helpers.ts';
import { DEPARTMENTS } from './departments.ts';
import { OK, rejected } from '../result.ts';
import { chargeToday } from './weekend.ts';

const SPECIALTIES: readonly Specialty[] = ['electricity', 'water'];
const LEVEL_OF = { speed: 'speedLevel', accuracy: 'accuracyLevel' } as const;

/** A new worker, at the shop nearest the player. */
function makeWorker(state: GameState, { nameIndex, stars, trait }: Candidate): Worker {
  const weekends = trait !== null && TRAITS[trait].noWeekendPenalty;
  return {
    id: newId(state, 'worker'),
    nameIndex,
    stars: { ...stars },
    trait,
    pos: { ...nearestShopAccess(state, tileOf(state.player))! },
    movement: null,
    job: null,
    speedLevel: 1,
    accuracyLevel: 1,
    specialty: null,
    departments: DEPARTMENTS.filter((department) => stars[department] > 0),
    absentToday: false,
    weekend: { sat: weekends, sun: weekends },
  };
}

function hire(ctx: Ctx, candidateId: Id): CommandResult {
  const { state } = ctx;
  const candidate = state.candidates.find(({ id }) => id === candidateId);
  if (!candidate) return rejected('notFound');
  const cost = weeklyWageCents(candidate) * HIRING.hiringCostWeeks;
  if (state.cashCents < cost) return rejected('notEnoughCash');
  state.cashCents -= cost;
  state.candidates = state.candidates.filter(({ id }) => id !== candidateId);
  const worker = makeWorker(state, candidate);
  state.workers.push(worker);
  // Switched on during a weekend day, so that day is owed.
  chargeToday(state, worker);
  ctx.emit({ type: 'workerHired', workerId: worker.id });
  return OK;
}

function dismiss(state: GameState, worker: Worker): CommandResult {
  stopActor(state, worker);
  state.workers = state.workers.filter(({ id }) => id !== worker.id);
  return OK;
}

/** Whoever is working finishes the task. */
function setDepartments(worker: Worker, departments: readonly Department[]): CommandResult {
  const chosen = DEPARTMENTS.filter((department) => departments.includes(department));
  // A repeated or unknown name makes the sent list longer than what it chose.
  if (chosen.length !== departments.length) return rejected('invalidValue');
  worker.departments = chosen;
  return OK;
}

function upgrade(state: GameState, worker: Worker, stat: 'speed' | 'accuracy'): CommandResult {
  if (!Object.hasOwn(LEVEL_OF, stat)) return rejected('invalidValue');
  const level = LEVEL_OF[stat];
  if (worker[level] >= UPGRADES.maxLevel) return rejected('maxLevel');
  const { costCents } = UPGRADES[stat][(worker[level] + 1) as UpgradeLevel];
  if (state.cashCents < costCents) return rejected('notEnoughCash');
  state.cashCents -= costCents;
  worker[level] += 1;
  return OK;
}

function specialize(state: GameState, worker: Worker, specialty: Specialty): CommandResult {
  if (!SPECIALTIES.includes(specialty)) return rejected('invalidValue');
  if (worker.specialty !== null) return rejected('alreadySpecialized');
  if (worker.stars.maintenance < SPECIALIZATION.minMaintenanceStars) return rejected('notQualified');
  if (state.cashCents < SPECIALIZATION.costCents) return rejected('notEnoughCash');
  state.cashCents -= SPECIALIZATION.costCents;
  worker.specialty = specialty;
  return OK;
}

export function staffCommand(ctx: Ctx, command: Command): CommandResult | undefined {
  const { state } = ctx;
  if (command.type === 'hire') return hire(ctx, command.candidateId);
  if (command.type !== 'dismiss' && command.type !== 'setDepartments'
    && command.type !== 'upgrade' && command.type !== 'specialize') return undefined;

  const worker = state.workers.find(({ id }) => id === command.workerId);
  if (!worker) return rejected('notFound');
  switch (command.type) {
    case 'dismiss': return dismiss(state, worker);
    case 'setDepartments': return setDepartments(worker, command.departments);
    case 'upgrade': return upgrade(state, worker, command.stat);
    case 'specialize': return specialize(state, worker, command.specialty);
  }
}

/** Monday to Friday each worker may stay away for the day. Those who never do draw nothing. */
export function rollAbsences(ctx: Ctx, day: number): void {
  const workingDay = !isWeekend(day);
  for (const worker of ctx.state.workers) {
    const spared = worker.trait !== null && TRAITS[worker.trait].neverAbsent;
    worker.absentToday = workingDay && !spared && ctx.random() < HIRING.absenceChance;
  }
}
