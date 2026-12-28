# Balance record

What was tuned, why, and what it did. Measured with the balance bots (`sim/`), 30 weeks a game.
Repeat it with `npm run sim:full`, or with other seeds: `npm run sim -- --seeds 200 --first-seed 1001`.
Try a number without editing anything: `npm run sim -- --set TASKS.email.perWeek.S=2`.

## Changes

All in `src/config/balance.ts`.

| Number | Old | New | Why |
|---|---|---|---|
| `TRAVEL.tilesPerSecond` | 4 | 5 | A company with one player stopped at 2 buildings; walking was the largest part it could not help |
| `TASKS.cleaning.seconds.S` | 10 | 7 | The same: three small buildings should about fill a week, not overfill it |
| `TASKS.email.perWeek.S` | 2 | 1 | The same, and the first hire comes later |
| `TASKS.issue.perWeek.S` | 1 | 0.7 | The same |
| `TASKS.issue.perWeek.M`, `.L` | 1.8, 3 | 3, 6 | Bigger buildings bring more trouble than they used to, so growth has a price |
| `SEVERITIES.severe.angerPerDayLate` | 15 | 25 | A neglected power cut or crash brings a meeting in days. The only number tried that brought meetings to staffed companies |
| `PROPOSALS.rateReputationOffset` | 0.5 | 0.1 | Requests depend more on reputation: 0.12 a day at 50 (was 0.2), 0.22 at 100 (was 0.3). The first hire comes later, and less money piles up |

Suggested fees follow from the work: at 12 tiles, 85, 265 and 550 euros for S, M and L (were 115, 230 and 445).
The example fees in the design spec are the old ones.

A small building 14 tiles from the shop now takes about 36 s of work, 10 s of pauses and 15 s of walks a week, of
the 210 s there are: three fit, four do not.

## The five conditions

200 games per strategy and seed set. "Before" is the old balance with the same bots. The three seed sets are with
the player's skills (below).

| Condition | Before, seeds 1-200 | 1-200 | 1001-1200 | 5001-5200 |
|---|---|---|---|---|
| 1. Mixed against the best rush (at least 1.15 x) | 10.68 x | 6.20 x | 6.44 x | 6.35 x |
| 2. Solo buildings, weeks 21 to 30 (3 to 5) | **2, fails** | 3 | 3 | 3 |
| 3. First hire of mixed: median week (3 to 6) | **2, fails** | 3 | 3 | 3 |
| 3. Games that hire first in weeks 3 to 6 | 20% | 55% | 56% | 60% |
| 4. Net worth at 90 / 100 / 110% | 75,305 / 92,049 / 94,967 | 40,003 / 46,251 / 47,228 | 40,565 / 49,113 / 49,488 | 37,485 / 45,982 / 46,832 |
| 4. Net worth at 60 / 140% | 3,534 / 20,895 | 3,346 / 5,315 | 3,399 / 6,798 | 3,328 / 5,508 |
| 5. Mixed games that end early (under 20%) | 0% | 0% | 0% | 0% |

The median of condition 3 would leave its range if half of the games hired before week 3; 33 to 35% do. Condition 3
is the one with the least room.

## Skills of the player

`SKILLS` in `balance.ts`. A finished task gives the player one point per second of its own time, in its department.

| Level | From points | Task time | Repairs that return |
|---|---|---|---|
| 1 | 0 | x 1.25 | 15% |
| 2 | 12 | x 1.1 | 12% |
| 3 | 80 | x 1 | 10% |
| 4 | 250 | x 0.9 | 7% |
| 5 | 700 | x 0.8 | 5% |

These are the starting values of the plan: all five conditions passed with them, so nothing was tuned. Level 3 is the
player as they were before, and stays.

### When each level comes

`npm run sim:full` prints this. Median week of 200 games for seeds from 1 / 1001 / 5001, by the end of week 30;
in brackets, the share of games that got there, where it is not all of them.

| | Level 2 | Level 3 | Level 4 | Level 5 |
|---|---|---|---|---|
| Solo, office | 1 / 1 / 1 | 3 / 3 / 3 | 8 / 7 / 7 | 18 / 18 / 18 |
| Solo, cleaning | 1 / 1 / 1 | 4 / 4 / 4 | 8 / 8 / 8 | 19 / 19 / 19 |
| Solo, maintenance | 2 / 2 / 2 | 5 / 5 / 5 | 13 / 12 / 12 | 29 / 29 / 29 (64, 64, 59%) |
| Mixed, office | 1 / 1 / 1 | 4 / 3 / 3 | 9 / 9 / 9 | 23 / 22 / 22 (83, 89, 87%) |
| Mixed, cleaning | 1 / 1 / 1 | 5 / 5 / 5 | 10 / 11 / 11 | 21 / 21 / 20.5 (99, 98, 99%) |
| Mixed, maintenance | 2 / 2 / 2 | 6 / 6 / 5 | 11 / 11 / 11 | 22 / 22 / 22 (96, 94, 96%) |

Level 2 in cleaning or office by the end of week 2: every game, solo and mixed, on all three seed sets. The median
game gets there in week 1, with its first building still the only one.

### How full the first two weeks are

Busy is the share of the player's time spent walking or working. "All alike" is the same game with every level at
level 3's numbers, which is the game before skills.

| Seeds from 1 | All alike | With levels |
|---|---|---|
| Busy, week 1, solo / mixed | 28 / 27% | 32 / 32% |
| Busy, week 2, solo / mixed | 36 / 34% | 40 / 37% |
| Time without any task, mixed: median / 90th percentile | 68 / 80% | 61 / 77% |
| Longest time without a task, s | 78 / 83 | 76 / 82 |
| First hire of mixed before week 3 / in 3 to 6 / later | 27 / 67 / 7% | 35 / 55 / 11% |

With levels, seeds from 1001 and 5001 give 32 to 33% busy in week 1 and 38 to 43% in week 2.

The two rows about time without a task come from `node sim/opening.ts 200 1`, the others from `npm run sim`; "all
alike" sets `SKILLS.levels.1.timeFactor=1` and the like, for both.

## What the game looks like

Mixed at the suggested fee, seeds 1 to 200, before and after the changes above, measured before the player had skills.

| Weeks | Buildings at the end | Meetings a week | Buildings upset | Cash, EUR |
|---|---|---|---|---|
| 6-10 | 8 → 6 | 0.00 → 0.01 | 1% → 2% | 574 → 525 |
| 11-15 | 14 → 9 | 0.01 → 0.08 | 2% → 5% | 1,713 → 794 |
| 16-20 | 22 → 13 | 0.00 → 0.14 | 2% → 6% | 6,282 → 1,803 |
| 21-25 | 29 → 17 | 0.00 → 0.13 | 2% → 6% | 18,407 → 5,070 |
| 26-30 | 36 → 23 | 0.01 → 0.16 | 2% → 6% | 37,396 → 13,356 |

A mixed game now has 2.6 meetings (was 0.1) and loses 0.4 buildings (was 0.0). Solo loses 0.1 and ends at
reputation 93 (was 80).

## The first two weeks

A new company played by the mixed bot, 200 games from seed 1: median and 90th percentile. "Short emails" was tried
and left out: emails of 2 s, 3, 8 and 16 a week, and 5 s of cleaning in S. Repeat with `node sim/opening.ts`.

| | Old | Now | Short emails |
|---|---|---|---|
| First email, s | 73 / 211 | 123 / 393 | 45 / 155 |
| First issue, s | 120 / 307 | 169 / 436 | 167 / 451 |
| First request, s | 108 / 400 | 193 / 606 | 188 / 658 |
| Time without any task | 45 / 67% | 68 / 80% | 68 / 80% |
| Longest time without a task, s | 56 / 77 | 78 / 83 | 67 / 83 |
| First hire in weeks 3 to 6, three seed sets | 20% (first set only) | 67, 60, 61% | 60, 60, 56% |

The first two weeks are quieter than before, and no set tried fixed that: the first hire comes when one more building
no longer fits in the week, so hiring after week 3 means having time to spare until then.

## What each change is worth

The new balance with one number put back, seeds 1 to 60. No single one decides whether the conditions pass.

| Put back | Hires in weeks 3 to 6 | Mixed, EUR | Buildings at week 30 | Meetings a week, 21-25 |
|---|---|---|---|---|
| nothing | 62% | 44,693 | 23 | 0.08 |
| `tilesPerSecond` 4 | 55% | 36,695 | 19 | 0.15 |
| `cleaning.seconds.S` 10 | 58% | 42,424 | 23 | 0.10 |
| `email.perWeek.S` 2 | 62% | 43,780 | 22 | 0.10 |
| `issue.perWeek.S` 1 | 53% | 38,607 | 21 | 0.07 |
| `issue.perWeek.M`, `.L` 1.8, 3 | 62% | 48,553 | 26 | 0.05 |
| `severe.angerPerDayLate` 15 | 62% | 54,572 | 26 | 0.01 |
| `rateReputationOffset` 0.5 | 52% | 69,722 | 29 | 0.16 |

The email shows only over all three sets of 200: without it 59, 52 and 53% hire in weeks 3 to 6, with it 67, 60 and 61%.

## Tried and left out

- Starting cash of 200 or 300 euros: no effect on the first hire.
- Wage per star of 40 or 45 euros, 170 cents a second, absence of 15%: they take money from the late game, but
  companies stay smaller and nothing more happens in them.
- Anger cooling of 1 or 2 a day, and moderate issues at 8 or 10: more upset buildings, but not many more meetings.

## Still open

- Money still piles up at the end: there is little left to buy once everybody is trained.
- A company that hires for one department only ends below one that never hires (about 7,000 against 8,600 euros).
