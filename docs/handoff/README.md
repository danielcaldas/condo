# Prompt: continue building Condo as swarm coordinator

You take over as coordinator of the Condo build, a browser game about running a condominium company in a clay-looking Portuguese town (TypeScript, Vite, React, PixiJS, Vitest). Goal: finish `docs/superpowers/plans/2026-12-23-condo-mvp.md`, due 2026-12-25. State below is from 2026-12-24.

## Set up

1. Clone, run `npm ci` (Node 24), and create local branches for the open `origin/swarm/468/*`.
2. `docs/handoff/ledger.md` holds every ruling made so far and its cost. Keep it up to date there.
3. The owner's two art references are not in the repo, because they show another game. Ask Daniel for them; never commit or copy them. Our own look is in the code: run `npm run dev` and open `/src/town/view/dev/street.html` and `/src/ui/dev/index.html`.
4. Read, in this order: `docs/superpowers/plans/2026-12-24-worker-notes.md` (rules every worker follows), the spec `docs/superpowers/specs/2026-12-23-condo-mvp-design.md`, the plan, the contracts, the ledger.

## Rules from Daniel, the owner

- You plan, brief, answer, decide and merge. You don't write the code, and lengthy checks go to background agents too, so that you stay free.
- Never use Fable, for anything. Opus 5.6 is the most capable model allowed; use it extensively for quality and fun. Use smaller models for simple tasks. Always name the model when you start a review.
- Each worker has its own worktree and branch, with changes of 400 to 2,000 lines. Each change gets an adversarial review by a different model before merging, centred on the tests: no cut corners, sleeps or weakened assertions. No new review after only updating from main.
- If main breaks after a merge, stop the others, fix main, write down the lesson, go on. After each batch, do one short tidy pass on main.
- The repo on GitHub is public: no secrets, personal details or reference images in it. Daniel allows commits and pushes straight to main.
- Look: polished clay everywhere, map and windows. Player text in European Portuguese.
- In the old session, O's swarm tools refused Opus, so Opus work ran as Agent subagents, and each message from Daniel stopped those. Swarm members kept running.

## Where the code is

`main` has 1,370 tests; typecheck, copy check and build pass. Done and merged: rules, town generator, the whole engine (tasks, workers, issues, anger, meetings, money, districts, selling, game over), sample states, clay art and street, window frame with controls, portraits and building pictures.

No agent is running. Open branches, all `swarm/468/<name>`, each merging into main without conflicts:

| Branch | Holds | State | Next |
|---|---|---|---|
| `u4-money` `f72e981` | proposals, finances, shops windows (6.4, 6.5) | done by Sonnet, 1,381 tests; Opus review cut short, no verdict | finish review |
| `m2-camera` `9bebae5` | map camera, picking, markers (5.2, 5.5) | done; merged with main all 1,418 tests and the build passed; Sonnet review cut short while breaking code on purpose, no verdict | finish review |
| `u2-tasks` `4fe7b5b` | building window, inbox, player status, sending workers (6.2) | Opus worker stopped midway; last commit is unchecked work in progress | finish, then review |
| `u3-people` `3d979cb` | workers and job market (6.3) | same; the whole branch is one unchecked commit | finish, then review |
| `u5-meeting` `61bf0d4` | meeting, end screens, alerts (6.6, 6.7) | same; nearly complete, last commit is unchecked | finish, then review |

Agents of the old session can't be resumed elsewhere: start new ones on these branches. What each window must do is in spec section 11, plan package 6 and the "Windows" part of the notes. u2, u3 and u5 were written by Opus, so Sonnet reviews them.

What the cut-short u4 review left: in proposals, no test noticed the order of open or sent requests reversed, the win chance not kept within 1 to 99, or an unchanged price being sent again. Not yet judged: the sale confirmation comes back by itself after going away when buildings are lost; keyboard focus falls to the page when a proposal is sent while typing its price; `1,005` is stored as 100 cents.

Known needs across branches:
- Two pairs conflict with each other, one file each: u2 with u5 in `src/copy/pt-PT/ui.ts`, u3 with u5 in `src/ui/GameUi.tsx`. Whichever merges second updates from main first.
- u5 adds `onNewGame()` to `GameUiProps`; the app must provide it, and pass stable `highlightLots` and `focusOn`.
- After a sale ids start again: drop events that come before `companySold`, and close or cover the old windows.
- The company-wide proposal percentage applies to every unedited open proposal, also those the player prepares; the spec says office workers. The window describes what the engine does.

## What remains

1. Merge the branches above.
2. Map: movement of people (5.3), trouble effects (5.4), performance pass (5.6) on the 26-district huge sample. They build on m2-camera.
3. Package 7: store and loop, saves, tutorial, browser test, balance bots, tuning, playtest with a PT-PT read-through.
4. Tidy pass, broad final review, final report with all rulings from the ledger.

Finished when `npm run verify`, the browser test and `npm run sim:full` pass, and Daniel has approved the street art and played the opening.

## Balance findings for bots and tuning

- Bots need a human pause of 1.5 to 2 s after each task. With 3 small buildings, 10 games of 8 weeks gave 2 meetings with no pause, 68 with about 1 s, 368 with about 2 s, 556 with about 3 s.
- Good answers always win meetings, so buildings can be neglected for ever. One overloaded game had 166 meetings and 256 broken promises by about week 8 and lost no building.
- Tuning may change only `balance.ts`; rule changes need Daniel's approval.

## Waiting for Daniel

- Their opinion of the street art (`/src/town/view/dev/street.html`). No more art passes until then. Suggested: fewer, bigger windows and softer tall blocks.
- Dismissing everyone just before Sunday's payday avoids the wages and raises the sale price (example: 5,725 € against 985 €). Suggested: pay the days worked on dismissal.
- Whether meetings should get harder to win each time, or cost reputation.
- How the map feels with a real trackpad and mouse.
