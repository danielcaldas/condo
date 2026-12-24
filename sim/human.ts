/**
 * What makes a bot a person: the limits and habits every strategy shares. These are guesses about
 * people, not balance numbers, so they live here and tuning must leave them alone.
 */
export const HUMAN = {
  /** Finding and starting the next thing, after a task, a meeting or any click in the office. */
  pauseSeconds: { min: 1.5, max: 2 },
  /** How long somebody with nothing to do takes to look again. */
  lookAgainSeconds: 0.5,
  /** Chance of giving an owner another answer than the best one. */
  meetingSlip: 0.1,
  /** From this anger on a building is upset: it stops bringing reputation. */
  upsetFromAnger: 30,
  /** Things go well while no more than this share of the buildings is upset. */
  upsetShareAllowed: 0.1,
  /** The share of the staff's time to count on. When things go wrong the plan was too hopeful. */
  staffShare: { coping: 0.8, notCoping: 0.5 },
  /** What is spent should come back in this many weeks. */
  paybackWeeks: 8,
  /** The share of it that the plan must show: with only `staffShare` of the time counted, it shows too little. */
  paybackShown: 0.8,
  /** Asked, as a percentage of the suggested fee, when no more work is wanted. Nobody says yes. */
  fullPricePercent: 300,
} as const;
