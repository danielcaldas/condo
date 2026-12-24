# Balance record

What was tuned, why, and what it did. Measured with the balance bots (`sim/`), 30 weeks a game.
Repeat it with `npm run sim:full`, or with other seeds: `npm run sim -- --seeds 200 --first-seed 1001`.
Try a number without editing anything: `npm run sim -- --set TASKS.email.perWeek.S=2`.

## Changes

All in `src/config/balance.ts`.

| Number | Old | New | Why |
|---|---|---|---|
| `TRAVEL.tilesPerSecond` | 4 | 5 | A company with one player stopped at 2 buildings; walking was the largest part it could not help |
| `TASKS.cleaning.seconds.S` | 10 | 5 | The same: three small buildings should about fill a week, not overfill it |
| `TASKS.email.seconds` | 4 | 2 | Shorter but more frequent: something small to do sooner and more often (see the first two weeks), for less time a week in a small building |
| `TASKS.email.perWeek` S, M, L | 2, 4, 8 | 3, 8, 16 | The same; M and L keep the same time a week |
| `TASKS.issue.perWeek.S` | 1 | 0.7 | The same |
| `TASKS.issue.perWeek.M`, `.L` | 1.8, 3 | 3, 6 | Bigger buildings bring more trouble than they used to, so growth has a price |
| `SEVERITIES.severe.angerPerDayLate` | 15 | 25 | A neglected power cut or crash brings a meeting in days. The only number tried that brought meetings to staffed companies |
| `PROPOSALS.rateReputationOffset` | 0.5 | 0.1 | Requests depend more on reputation: 0.12 a day at 50 (was 0.2), 0.22 at 100 (was 0.3). The first hire comes later, and less money piles up |

Suggested fees follow from the work: at 12 tiles, 80, 265 and 550 euros for S, M and L (were 115, 230 and 445).
The example fees in the design spec are the old ones.

A small building 14 tiles from the shop now takes about 34 s of work, 13 s of pauses and 15 s of walks a week, of
the 210 s there are: three fit, four do not.

## The five conditions

200 games per strategy and seed set. "Before" is the old balance with the same bots.

| Condition | Before, seeds 1-200 | 1-200 | 1001-1200 | 5001-5200 |
|---|---|---|---|---|
| 1. Mixed against the best rush (at least 1.15 x) | 10.68 x | 6.47 x | 7.17 x | 6.11 x |
| 2. Solo buildings, weeks 21 to 30 (3 to 5) | **2, fails** | 3 | 3 | 3 |
| 3. First hire of mixed: median week (3 to 6) | **2, fails** | 4 | 3 | 3 |
| 3. Games that hire first in weeks 3 to 6 | 20% | 60% | 60% | 56% |
| 4. Net worth at 90 / 100 / 110% | 75,305 / 92,049 / 94,967 | 34,249 / 39,307 / 43,967 | 31,592 / 44,896 / 40,136 | 33,564 / 40,660 / 42,086 |
| 4. Net worth at 60 / 140% | 3,534 / 20,895 | 3,364 / 6,296 | 3,291 / 4,299 | 3,357 / 5,309 |
| 5. Mixed games that end early (under 20%) | 0% | 0% | 0% | 0% |

The median of condition 3 would leave its range if half of the games hired before week 3; 26 to 32% do.
About 56 to 67% in range is as far as numbers alone got: the rest is the luck of when requests come.

## What the game looks like

Mixed at the suggested fee, seeds 1 to 200, before and after.

| Weeks | Buildings at the end | Meetings a week | Buildings upset | Cash, EUR |
|---|---|---|---|---|
| 6-10 | 8 → 6 | 0.00 → 0.01 | 1% → 2% | 574 → 569 |
| 11-15 | 14 → 9 | 0.01 → 0.05 | 2% → 5% | 1,713 → 783 |
| 16-20 | 22 → 13 | 0.00 → 0.12 | 2% → 7% | 6,282 → 1,680 |
| 21-25 | 29 → 16.5 | 0.00 → 0.13 | 2% → 7% | 18,407 → 5,100 |
| 26-30 | 36 → 22 | 0.01 → 0.16 | 2% → 6% | 37,396 → 12,895 |

A mixed game now has 2.3 meetings (was 0.1) and loses 0.3 buildings (was 0.0). Solo loses 0.1 and ends at
reputation 93 (was 80).

## The first two weeks

A new company played by the mixed bot, 200 games from seed 1: median and 90th percentile. "Quieter" is the
first tuned set (emails of 4 s once a week and 7 s of cleaning in S, the rest as now). Repeat with `node sim/opening.ts`.

| | Old | Quieter | Now |
|---|---|---|---|
| First email, s | 73 / 211 | 123 / 393 | 45 / 155 |
| First issue, s | 120 / 307 | 169 / 436 | 167 / 451 |
| First request, s | 108 / 400 | 193 / 606 | 188 / 658 |
| Time without any task | 45 / 67% | 68 / 80% | 68 / 80% |
| Longest time without a task, s | 56 / 77 | 78 / 83 | 67 / 83 |

The short emails cost some games their first hire in weeks 3 to 6: 60, 60 and 56%, where the quieter set had 67, 60 and 61%.

The start is still emptier than the old one, and numbers alone did not change that. The first hire comes when
one more building no longer fits in the week, so a hire after week 3 needs a player with time to spare before
it. Over all three sets of seeds the time without any task is 63% now, and no set tried that kept the
hires got below about 60%; the old 45% belongs to a set that fails conditions 2 and 3. Sets with faster requests
(first one at 130 to 150 s instead of 170, over all three) needed `midpointBase` near 1, which
makes the suggested fee a coin toss (50% instead of 70%). The tutorial must not count on an early issue or request.

## What each change is worth

The new balance with one number put back, seeds 1 to 60. No single one decides whether the conditions pass.

| Put back | Hires in weeks 3 to 6 | Mixed, EUR | Buildings at week 30 | Meetings a week, 21-25 |
|---|---|---|---|---|
| nothing | 63% | 40,097 | 20 | 0.14 |
| `tilesPerSecond` 4 | 53% | 34,548 | 20 | 0.11 |
| `cleaning.seconds.S` 10 | 55% | 43,556 | 23 | 0.17 |
| emails of 4 s, 2, 4 and 8 a week | 62% | 37,126 | 21 | 0.11 |
| `issue.perWeek.S` 1 | 63% | 36,352 | 19.5 | 0.10 |
| `issue.perWeek.M`, `.L` 1.8, 3 | 63% | 47,247 | 25 | 0.02 |
| `severe.angerPerDayLate` 15 | 63% | 61,808 | 24 | 0.02 |
| `rateReputationOffset` 0.5 | 50% | 71,813 | 31 | 0.29 |

## Tried and left out

- Starting cash of 200 or 300 euros: no effect on the first hire.
- Wage per star of 40 or 45 euros, 170 cents a second, absence of 15%: they take money from the late game, but
  companies stay smaller and nothing more happens in them.
- Anger cooling of 1 or 2 a day, and moderate issues at 8 or 10: more upset buildings, but not many more meetings.

## Still open

- Money still piles up at the end: there is little left to buy once everybody is trained.
- A company that hires for one department only ends below one that never hires (about 6,100 against 8,000 euros).
