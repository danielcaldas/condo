# Notes for every worker

Read this with the spec, the contracts and your own package. These are the coordinator's decisions where the spec is silent, plus lessons from earlier reviews.

## Working rules

- Failing test first for each rule, then code. No sleeps, skips, weakened assertions, or tests that cannot fail. Reviews break the code on purpose and expect a test to notice, so do the same for your key rules, then restore the code.
- Expected values in tests come from the spec, worked out by hand. Never re-derive them from `balance.ts` or copy them from your output. Avoid values that coincide with another rule's.
- Typical gaps reviewers found: order of events, only the first week tested, one lucky seed, factors that are 1 in the test, array order.
- Edit only the files your task names, plus your own copy file. Never edit `src/contracts`, `package.json` or another package's files. If you need a change there, or a number missing from `balance.ts`, ask in your final message.
- No balance number in logic. No `Math.random`, clock or browser API in the engine.
- Player text only in `src/copy/`, in European Portuguese (AO90, "tu", glossary in spec section 3). Accented letters fail the copy check elsewhere, escapes and regexes included.
- Code, comments, tests and commits in English. Simple code, no needless abstractions. Under 2,000 changed lines.
- Run typecheck, tests and copy check at the same time in one call, not one after the other. Keep a test file to a few seconds at most, and give anything over one second a generous explicit timeout: the machine is shared. Never drop a check to save time. Stop only processes you started.
- Start with `npm ci` (add `--cache` with a folder under `$TMPDIR` if the sandbox blocks the npm cache).
- `$TMPDIR` is shared between workers. Put scratch files in your own new folder from `mktemp -d`, never under a fixed name: one worker already ran another's script by mistake.
- Commit after each task, with a conventional message ending with `Co-Authored-By: Claude <noreply@anthropic.com>`. Leave the tree clean.
- Do not spawn subagents or reviewers; a review is arranged.
- If the spec is unclear or contradicts itself, ask in the final message instead of inventing a rule.
- Final message, short: status, commits, check results, exported signatures, concerns, and what the next worker must know.

## Engine modules

- Read the headers of `src/engine/engine.ts` and `src/engine/helpers.ts`. Modules run in the order core, trouble, business.
- **Validate a command fully, then change state.** On a rejection the engine restores only the random state and the events.
- Return `undefined` for commands that belong to another module.
- Read `ctx.state` each time; do not keep it between hooks.
- Replace arrays when removing (use the helpers), so loops over the old array skip nothing.
- A meeting or game over raised mid-tick lets that tick finish, `lateTick` included.
- When an earlier hook loses a building, later `taskCompleted` hooks still receive its task: check that the building still exists.
- State must survive JSON: no undefined, Infinity, NaN, Map or class instance. Randomness only through `ctx.random()`.
- Days are 0-based and day 0 is a Monday. A task is overdue when `tick >= dueTick`.
- Averages "per week" become an independent chance per tick, unless the spec gives fixed days.
- Speed matters: 200 buildings, 100 workers, about 1,500 tasks, under 2 ms per tick for the whole engine. `lotById` costs about 1.2 microseconds and `distanceToNearestShop` about 3, so never call them for every worker and task pair on every tick. Always pass the fixed place as `to` in `roadDistance` and `roadPath`.
- Test your module through `createEngine`, with your module plus small fakes, wherever a hook or command is involved.

## Who does what between modules

- **core**: `startTask`, `abandonTask`, `assignWorker`; travel, work, the accuracy check, completing tasks; bills, emails, cleaning and major repairs appearing; automatic assignment.
- **trouble**: issues, outages, returning issues, anger, meetings, promises.
- **business**: everything about shops, proposals, workers, money, districts, selling and game over, including the major repair commission and `absentToday`.
- A meeting task has 0 base seconds. Core completes it on arrival like any other task; trouble's `taskCompleted` hook then opens `state.meeting`.
- `loseBuilding` already takes the reputation loss. It does not clear `state.meeting`: trouble does, or the clock stays stopped.
- A proposal task completes in core; business's `taskCompleted` hook then sends the proposal.

## Decisions where the spec is silent

- Suggested fee lines follow the price formula's own parts; only the total matters to clients.
- Inspections have no department, take 10 s on site and add no daily anger. A broken promise costs 40 anger.
- The starter building's fee uses the 12-tile reference distance.
- After a sale the new company starts with exactly the carried cash.
- Someone on a route: tiles walked = `distance * elapsedTicks / totalTicks`. The teleport happens once walked is greater than `teleportAfter`, so exactly on that tile they are still at the departure shop. The map draws it the same way.

- While someone travels, the job's `elapsedTicks` and `totalTicks` equal the movement's; `pos` stays at the route's start until they arrive or are stopped. A travel job always has a movement, a work job never does. A movement without a job is a walk back to a shop.
- Work that starts on arrival is timed at the tick the trip ends (`state.tick + 1` inside a tick hook).
- An open proposal has exactly one office task, a sent one has none. A blocked task is never assigned.

## Look

- Polished clay, spec section 5, for the map and the windows. Reference images, for look and feel only, never to copy or commit: `/Users/danielcaldas/.o/artifacts/468/art-reference/1.png` and `2.png`. Our own first street: `/Users/danielcaldas/.o/artifacts/468/clay-street/street-1280.png`.

## Windows

- The frame, controls and pictures are ready: read `src/ui/clay/index.ts`, `src/ui/game.tsx`, `src/ui/windows/types.ts` and `src/ui/pictures/index.ts`, and open `/src/ui/dev/index.html` (options at the top of `src/ui/dev/main.tsx`; `?sheet` shows every control, `?pictures` the faces and buildings). Reuse them. A control that two windows would need goes in `src/ui/clay/`, small and in its own file.
- The state is changed in place. Follow the header of `game.tsx`: `useGameValue` for one plain value, `useGame` for lists with `memo` rows and plain props.
- Styles go in `windows/<name>.css`, every rule starting with `.<name>-window`. Tests go in `windows/<name>.test.tsx`.
- Several people work at the same time. In `src/copy/pt-PT/ui.ts` touch only your own block; in shared files (`GameUi.tsx`, `clay.css`, `clay/index.ts`) keep a change as small as possible and name it in your report.
- Windows never decide rules. Prices, times and chances come from `src/rules/`, limits from `balance.ts`, and the engine has the last word on a command.
- A button that cannot be used now stays visible and says why, in words, reachable by keyboard and not by colour alone. Anything permanent or costly to undo asks for confirmation first.
- The player acts in seconds, while the clock runs. Put what needs an answer now first, keep the usual action to one click, and never move a row under the pointer without need.
- Copy is short, warm and a little dry, as in the existing texts. Jokes never hide a number or a consequence.
- Everything works by keyboard, with visible focus and names for screen readers, at 1280 × 720, and with reduced motion.
- Test through the real component and a store: what the player reads, and the exact command sent. Then look at it in Chrome in the `new`, `early`, `busy` and `huge` states, and keep `huge` smooth: 200 buildings, 100 workers, 1,500 tasks. Close the browser and servers you started.
- Save screenshots in `/Users/danielcaldas/.o/artifacts/468/windows/`, named after the window.
