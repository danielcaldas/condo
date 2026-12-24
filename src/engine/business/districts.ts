/** The town grows: districts open in order as the company does, and never close. */
import { DISTRICT_OPENING, REPUTATION } from '../../config/balance.ts';
import type { Ctx } from '../../contracts/api.ts';
import { generateDistrict } from '../../town/generator.ts';

/** What it takes to open district `index`, which is 1 or more. */
function conditionFor(index: number): { buildings: number; reputation: number } {
  const { riverside, highRises } = DISTRICT_OPENING.thresholds;
  if (index === 1) return riverside;
  if (index === 2) return highRises;
  // Further ones need buildings only.
  const buildings = highRises.buildings + DISTRICT_OPENING.furtherEveryBuildings * (index - 2);
  return { buildings, reputation: REPUTATION.min };
}

/** Call it once a day. */
export function openNextDistrict({ state, emit }: Ctx): void {
  for (let opened = 0; opened < DISTRICT_OPENING.maxPerDay; opened += 1) {
    const index = state.town.districts.length;
    const { buildings, reputation } = conditionFor(index);
    if (state.buildings.length < buildings || state.reputation < reputation) return;
    // The town's seed is the state's: the same district whenever it opens.
    state.town.districts.push(generateDistrict(state.seed, index));
    emit({ type: 'districtOpened', index });
  }
}
