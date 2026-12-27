# Feedback Round 1: Implementation Spec and Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development or superpowers:executing-plans.
> Read this file up to and including "Package 0", then your own package. Steps use checkboxes for tracking.

**Goal:** build the eight points of the first feedback round: the team in sight, a clear selected building, explanations, a
player who learns, a save that travels, and fewer trees.

**Architecture:** a short foundation lands first and fixes every shared type, file and connection. Five packages then run in
parallel, each owning its own files, and a last step merges them and tunes the balance.

**Tech stack:** as today. TypeScript, React, PixiJS, Vite, Vitest, Playwright. No new dependency.

**Feedback:** `docs/feedback/2026-12-27-feedback.md` (F1 to F8)
**Game rules:** `docs/superpowers/specs/2026-12-23-condo-mvp-design.md`; where the two differ, this file wins.
**Working rules:** `docs/superpowers/plans/2026-12-24-worker-notes.md` apply to every agent.

Like the MVP plan, this one fixes behaviour, interfaces, tests and order. Each agent writes the code test-first.

## Global constraints

- Node 22.22.2 or newer in version 22, or 24.15 or newer. `node --version` on this Mac said 24.22.1.
- Code, comments, tests and commits in English. What the player reads: European Portuguese, only in `src/copy/`.
- Every balance number in `src/config/balance.ts`. Texts take numbers as parameters.
- The engine uses no browser API, clock or `Math.random`.
- Everything works by keyboard, at 1280 × 720, at 150 % zoom, and with reduced motion.
- With the `huge` sample (200 buildings, 100 workers, 1,500 tasks) nothing gets visibly slower.
- An agent edits only files its package owns. A need elsewhere goes in its final message.
- `npm run verify` passes before handing over. The repository is public: no names, personal details or reference images.

## Order

```
0 Foundation ──┬─> 1 Team in sight      (F1, F2) ──┐
               ├─> 2 Map                (F3, F8) ──┤
               ├─> 3 Tasks and help     (F7, F4) ──┼─> 6 Merge, balance, playtest
               ├─> 4 Skills in the engine (F5)   ──┤
               └─> 5 Player and saves   (F5, F6) ──┘
```

Package 0 is one agent and is merged before the others start. Packages 1 to 5 each get a worktree and a branch
`feedback-1/<number>-<name>`. The coordinator does package 6. **With four agents:** give packages 4 and 5 to one agent, 4 first.

## Decisions

Decided by the owner: totals from 5 employees, a player who starts slower than today and grows past it, skills that survive a
sale. The rest are choices of this spec, each cheap to change:

| Topic | Choice |
|---|---|
| Team and windows | The team stands over the map, above the player's corner. An open window goes in front of it |
| Small screens | Below 1280 CSS pixels of width, as with 150 % zoom, the totals show from the first employee |
| Skill points | One per second of the finished task's `baseSeconds`, in its department. Tasks without a department give none |
| Who learns | Only the player, only for tasks they finish themselves |
| Level 3 | Exactly today's player. It stays that way, so samples, tests and old saves keep their pace |
| Old saves | Open at level 3 in everything, so nobody gets slower overnight |
| When skills are lost | Only with "Começar de novo" or after a game over. A sale keeps them |
| Not in this round | Courses to buy, automatic sync, publishing the game |

---

## Package 0: Foundation

**One agent, first and alone.** The game plays exactly as before when it is done.

**Owns:** everything it names below. Afterwards those files belong to the packages in the ownership table.

- [ ] **0.1 The player has skills.** In `src/contracts/types.ts`:

  ```ts
  /** Points earned in each department. */
  export interface Player extends Actor { skills: Record<Department, number> }
  // GameState: version: 2; player: Player;
  ```

  In `src/config/balance.ts`, in place of `PLAYER.stars` (`PLAYER.accuracy` stays):

  ```ts
  export type SkillLevel = 1 | 2 | 3 | 4 | 5;
  export const SKILLS: {
    maxLevel: SkillLevel; pointsPerSecond: number;
    levels: Record<SkillLevel, { fromPoints: number; timeFactor: number; returnChance: number }>;
  }
  ```

  Thresholds 0, 12, 80, 250, 700. For now every level has `timeFactor: 1` and `returnChance: 0.1`; package 4 changes that.

- [ ] **0.2 The rules read them.** New `src/rules/skills.ts`:

  ```ts
  export function skillLevel(points: number): SkillLevel;
  /** Points inside this level and how many it takes; `needed` is null at the top. */
  export function skillProgress(points: number): { level: SkillLevel; gained: number; needed: number | null };
  export function skillsAt(level: SkillLevel): Record<Department, number>;
  ```

  In `src/rules/work.ts`, `null` no longer stands for the player:

  ```ts
  export type Doer = Worker | Player;
  export function workTicks(task: Task, who: Doer, tick: number): number;
  export function relapseChance(issue: IssueType, who: Doer, tick: number): number;
  export function accuracyOf(who: Doer): number;
  ```

  A `Doer` with `skills` is the player. Update every caller: `src/engine/core/jobs.ts`, `src/engine/trouble/relapses.ts`,
  `src/testing/samples.ts`, `sim/bot.ts`, `src/ui/windows/{Person,SendSomeone,proposals}.tsx`, `src/ui/windows/taskFacts.ts`.
  Tests: levels at 11, 12, 79, 80, 249, 250, 699, 700 and 5,000 points are 1, 2, 2, 3, 3, 4, 4, 5, 5.

- [ ] **0.3 States and saves.** `createBaseState` gives 0 points in all three. Samples and test helpers give the player
  `skillsAt(3)`. `readState.ts` and `src/testing/check.ts` check the new field. New `src/app/upgradeSave.ts`:

  ```ts
  /** Brings an older save to today's shape, or returns it as it is. Runs before readState. */
  export function upgradeSave(saved: unknown): unknown;
  ```

  Version 1 becomes 2 with `skillsAt(3)`. `saves.ts` uses it and accepts both. Tests: a version 1 save, kept as a fixture,
  opens with the same week, cash, buildings and workers; version 3 is still refused and kept under the backup key.

- [ ] **0.4 Events.** Add to `GameEvent`: `{ type: 'workerHired'; workerId: Id }`, emitted by `hire` in `staff.ts`, and
  `{ type: 'skillUp'; department: Department; level: number }`, which nobody emits yet.

- [ ] **0.5 The map's contract.** In `src/contracts/view.ts`:

  ```ts
  // TownView
  /** Moves to a place, into the middle of `free`, the part of the map that nothing covers. */
  focusOn(tile: Tile, free: Box): void;
  /** The building that stands out until told otherwise; null for none. */
  select(buildingId: Id | null): void;
  /** Marks a place for a few seconds. */
  point(tile: Tile): void;
  // GameUiProps and GameAccess
  /** `mark` is true unless the place is only a rough one, such as a district. */
  focusOn(tile: Tile, mark?: boolean): void;
  ```

  `townMap.ts` passes them on and repeats the last selection to a view that loads late. In `view.ts`, `select` and `point` do
  nothing yet and `focusOn` ignores `free`. The district notice in `alerts.tsx` calls `focusOn(place, false)`.

- [ ] **0.6 Moving a game.** In `src/contracts/view.ts`, and as `progress` in `GameUiProps` and `GameAccess`:

  ```ts
  export interface OtherGame { state: GameState; learnt: { done: readonly string[]; over: boolean } | null }
  export type ReadGame = { status: 'ok'; game: OtherGame } | { status: 'broken'; problem: 'corrupt' | 'version' };
  export interface ProgressFiles {
    /** Downloads the game as it is now. */
    exportGame(): void;
    read(file: File): Promise<ReadGame>;
    /** Plays the other game. False, with nothing changed, when the current one could not be kept first. */
    open(game: OtherGame): boolean;
    /** The game the last import replaced, or null. */
    previous(): OtherGame | null;
  }
  ```

  New `src/app/progressFiles.ts`:

  ```ts
  export function createProgressFiles(parts: {
    store: AppStore; saves: Saves | null; tutorial: TutorialMemory | null;
    /** Saves now. */
    save(): void;
    /** Puts the other game in the place of this one, tutorial included, and saves it. */
    load(game: OtherGame): void;
  }): ProgressFiles;
  ```

  Its body is a stand-in: `exportGame` does nothing, `read` says `corrupt`, `open` says false, `previous` says null. `App.tsx`
  builds it once and supplies `load`: store, tutorial memory, a new `key` for `Tutorial`, no selection, then a save.

- [ ] **0.7 Places to fill in.** Each stand-in renders nothing and has its real name and place:
  - `src/ui/frame/TeamStatus.tsx`, shown by `GameUi.tsx` just before `PlayerStatus`. Add `.team-status` to the covers in
    `src/app/screen.ts` and, with weight 6, to `MINDS` in `src/app/TutorialPlace.ts`.
  - `src/ui/clay/Help.tsx`, exported by `clay/index.ts`: `Help({ about, text }: { about: string; text: string })`.
  - `'player'` in `WindowId`.
  - Copy files `team.ts`, `help.ts` and `player.ts` in `src/copy/pt-PT/`, registered in `src/copy/index.ts`.
- [ ] **0.8 Check and commit:** `npm run verify`, `npm run test:e2e`, and `npm run sim` with the same results as before the change.

## Who owns what

Tests and styles go with their file. A file not listed belongs to the coordinator.

| Package | Files |
|---|---|
| 1 Team | `src/ui/frame/TeamStatus.*`, `src/ui/windows/workers.*`, `src/ui/overlays/notices.ts`, `src/ui/overlays/alerts.*`, `copy/pt-PT/team.ts` |
| 2 Map | `src/town/view/**`, `src/app/App.*`, `src/app/townMap.*`, `src/app/screen.*` |
| 3 Tasks and help | `src/ui/clay/Help.*`, `src/ui/frame/TopBar.tsx`, `src/ui/windows/{TaskRow,TaskBoard,taskFacts,building,inbox,Skills,Person,proposals,jobs}.*`, `copy/pt-PT/help.ts` |
| 4 Engine | `src/engine/**`, `src/rules/**`, `src/config/**`, `src/testing/**`, `sim/**`, `docs/balance.md`, `e2e/firstBuilding.spec.ts` |
| 5 Player and saves | `src/ui/frame/{PlayerStatus,Computer}.*`, `src/ui/windows/player.*`, `src/ui/windows/index.ts`, `src/ui/windows/{finances,StartAgain,ProgressFile}.*`, `src/app/{progressFiles,saves,upgradeSave,TutorialMemory}.*`, new `e2e/progress.spec.ts`, `copy/pt-PT/player.ts` |

`src/copy/pt-PT/ui.ts` is shared: change only lines about your own files, and put new keys in your own copy file. `workers.test.tsx`
also tests `Person.tsx`; it stays with package 1, and package 3 puts its new tests in `Person.help.test.tsx`.

---

## Package 1: Team in sight (F1, F2)

- [ ] **1.1 One pill per employee.** `TeamStatus` stands at the right edge, right 18 px, bottom 168 px, above the row of notices,
  in the order they were hired, oldest at the top. 1 to 4 employees get a pill each: 300 × 46 px, 6 px apart.
  - Portrait at 32 px, name, and one line with task and building, cut with an ellipsis. Whoever has no task shows the same words
    as the Funcionários window: `doing` and `whatAndWhere` from `Person.tsx`, unchanged.
  - While busy, a progress bar and the seconds left. Travelling and working differ in words and in tone, as in the player's pill.
  - A click opens that person: `selectWorker(id)`, then `openWindow('workers')`. The accessible name says who and what.
- [ ] **1.2 Totals.** From 5 employees, or below 1280 px of width from the first, one pill takes the place of the others:
  `2 livres, 3 a caminho, 5 a trabalhar`. Then absent and off, in that order; a zero is left out. A click opens the whole team.
  The threshold is a constant in `TeamStatus.tsx`: it is layout, not balance. `FILTERS_FROM` in `workers.tsx` goes from 8 to 5,
  so that the window filters from the same size.
- [ ] **1.3 When it hides.** Without employees, while choosing a shop, during a meeting and after a game over.
- [ ] **1.4 The rule becomes visible.** In the Funcionários list each person's row names the departments switched on:
  `Trata por si: Limpeza, Escritório`. With none on, the existing badge stays.
- [ ] **1.5 First hire.** When `workerHired` arrives and the company then has exactly one worker, a notice says
  `{name} trata por si de: {departments}. Podes mudar isso na ficha.` It opens that person's details, so `Place` gets
  `{ worker: Id }`. It is the last in `KINDS`, so real trouble goes first.
- [ ] **1.6 Speed.** Pills are `memo` with plain props. In `huge` only the totals render, and only when a number changes.

**Tests:** 4 employees give four pills and 5 give one; exact totals for a team of one free, two travelling, one working, one absent;
a click opens the right person; a dismissed employee's pill goes; the notice comes on the first hire, not on the second, and again
in the next company.

**Done when:** with all windows closed, a look at the map says who is free, travelling or working on what.

## Package 2: Map (F3, F8)

- [ ] **2.1 The selected building stands out.** New `src/town/view/selection.ts`, used by `select` in `view.ts`:
  - everything else dims: one dark, see-through shape over the view, about 30 %;
  - over it, a copy of the building's own images, so it shows through whatever stands in front;
  - around the copy, a cream and terracotta outline that stays about 4 screen pixels wide at any zoom. Build it from tinted copies,
    not from a PixiJS filter, which would cost a pass over the screen on every frame;
  - a large pin over the roof, the same size at any zoom, that rises and sinks. With reduced motion it stands still.
  Trouble signs stay above the dimming. The hover glow keeps its look. A building that is lost takes its mark with it.
- [ ] **2.2 A place for a moment.** `point` puts the ring and pin of 2.1 on the tile for 3 seconds of real time, also while paused,
  without dimming. A second call moves it. `App` does not call it for the tile of the selected building.
- [ ] **2.3 Into the free part.** `focusOn(tile, free)` brings the place to the middle of `free`. It comes in to the street from far
  away, as now, and never zooms out. `roomIn` and `cameraLimits` in `camera.ts` already know about a free part.
- [ ] **2.4 The app connects it.** In `App.tsx`:
  - `focusOn` passes `freeMap()` and then calls `point`, unless `mark` is false or the first shop is being chosen;
  - the selection goes to `map.select`, and null on closing the window, on a sale and on a new game;
  - after a selection, once its window is on the page, move only if `isInSight(map.boxOf(id))` is false.
- [ ] **2.5 Fewer trees.** In `scenery.ts`, a third fewer trees on open ground and in the meadow: fewer in a grove, with low plants
  or bare lawn in their place, and fewer beside houses. Pavements and squares stay as they are. Starting point: in `grove`, the
  limits 0.42 / 0.62 / 0.9 become 0.27 / 0.4 / 0.85; beside houses 0.7 becomes 0.5.

**Tests:** selecting, changing and clearing leaves exactly one mark or none; the pin has the same screen size at two zooms; nothing
moves with reduced motion; `focusOn` lands in the middle of a free part on the left, and keeps a closer zoom; a click on a building
in sight moves nothing, and one under the new window does. Trees on open ground for the test seed are 60 to 72 % of the number
before, which is counted first and written in the test; pavements are the same as before.

**Hand over:** pictures of one town before and after, near and far; and one of a selected building, running and paused, one of
them behind a taller block. They go outside the repository. Measure `huge` with `node src/town/view/dev/measure.ts --gpu`.

**Done when:** at 1280 × 720 with its details open, the selected building is obvious within a second, and no window covers it.

## Package 3: Tasks and help (F7, F4)

- [ ] **3.1 Who is on it.** `taskRowProps` adds `whoId: Id | null` and `whoNameIndex: number | null`, null for the player and for a
  free task. While someone has the task, one button takes the place of `Entregue` and `Enviar`: portrait at 40 px and name. It opens
  that person. The player's own task shows the `workers` icon and `Tu`, and is no button. The width and the row's height do not change.
- [ ] **3.2 The keyboard still lands well.** `TaskBoard` moves the focus to the next task that can be started. Only rows with buttons to
  start or send keep `data-task`, so it never lands on a portrait. When a worker takes the row that has the focus, it goes to the next one.
- [ ] **3.3 Who is in this building.** Under the facts of the building window, a line of fixed height with the portraits of the
  employees busy with it, at 28 px, at most four and then `+{count}`. Each is a button with a name. Empty when there is nobody.
- [ ] **3.4 The "?".** `Help` is a round button, 20 px to look at and at least 24 px to hit, inside a `Hint`. It opens on hover, on focus
  and on click, and closes on `Esc` without closing the window behind it. Its accessible name is `O que é: {about}`.
- [ ] **3.5 Five places,** in `help.ts`. `{...}` comes from `balance.ts`:

  | Next to | Text |
  |---|---|
  | Reputação, top bar | Com boa reputação, há mais pedidos, aceitam melhor os teus preços e abrem-se bairros novos. Sobe com condomínios calmos e desce {loss} pontos por cada um que perdes. |
  | Irritação, building window | Sobe todos os dias com o que está fora do prazo. Num dia sem atrasos, desce {cool}. |
  | Stars: head of the Funcionários list, and once in the job market | Mais estrelas, trabalho mais rápido. Na manutenção, também há menos avarias que voltam. |
  | Precisão, employee | A hipótese de acertar à primeira. Se falhar, faz tudo outra vez, e à segunda acerta sempre. |
  | Preço sugerido, proposals | Vem do trabalho e das viagens que o condomínio deve dar. Se pedires mais, é menos provável que aceitem. |

  `SkillsHead` is hidden from screen readers, so its "?" goes beside it and not inside. A "?" never goes inside a row that is a button.

**Tests:** a row in each state: free, a worker travelling, a worker working, the player; the row's height is the same in all; the click
opens the right person; focus after a task is taken; five employees in one building show four and `+1`; each "?" opens by keyboard,
and `Esc` closes only it; the numbers in the texts follow `balance.ts`.

**Done when:** with a building open, each task in hand has a face, and a new player can find out what reputation is for.

## Package 4: Skills in the engine (F5)

- [ ] **4.1 Learning.** New `src/engine/business/skills.ts`, called from `taskCompleted` in `business/index.ts`:
  `learn(ctx: Ctx, task: Task, actorId: Id): void`. For the player and a task with a department, add
  `baseSeconds × SKILLS.pointsPerSecond`. When the level goes up, emit one `skillUp` with the new level.
- [ ] **4.2 Levels count.** Starting values; level 3 must stay as it is:

  | Level | From points | Task time | Repairs that return |
  |---|---|---|---|
  | 1 | 0 | × 1.25 | 15% |
  | 2 | 12 | × 1.1 | 12% |
  | 3 | 80 | × 1 | 10% |
  | 4 | 250 | × 0.9 | 7% |
  | 5 | 700 | × 0.8 | 5% |

  Work already started keeps its time; the new level counts from the next task. Tests that start from a new company and now take longer
  get new expected values, worked out by hand; no other test may change.
- [ ] **4.3 A sale keeps them.** `restart` in `engine.ts` carries `player.skills` over. `create` starts at 0.
- [ ] **4.4 Balance.** Run `npm run sim:full` on seeds 1, 1001 and 5001, as in `docs/balance.md`. All five conditions must pass. If one
  fails, change `fromPoints`, `timeFactor` or `returnChance`, never level 3 and no rule. If that is not enough, stop and report the
  numbers. Write in `docs/balance.md`: the results, how full the first two weeks are, and the week of each level-up for solo and mixed.

**Tests:** 4 s of email gives 4 office points; an overdue bill gives 5, not 10; an inspection and a meeting give none; a worker's task
gives none; a task dropped halfway gives none; one large task that passes two thresholds emits one event; a sale keeps the points and a
new company does not; the same seed and commands still give the same game.

**Done when:** in the first building the player reaches level 2 in cleaning or office by the end of week 2, and the conditions pass.

## Package 5: Player and saves (F5, F6)

- [ ] **5.1 The pill shows growth.** The player's picture becomes a button that opens the player's window. Under it, the level and a
  thin bar for the department of the current task, or of the last one when idle; before the first task, none. On `skillUp`, the pill says
  `{department}: nível {level}!` for four seconds of game time, like `Feito`, and a screen reader hears it once. The pill's size stays.
- [ ] **5.2 The player's window.** `src/ui/windows/player.tsx`, id `player`, title `A tua ficha`. For each department: name, level of
  five, bar, points to the next level, and what the level does: time compared with level 3, and for maintenance the share of
  repairs that return. One line says that skills grow with your own work and stay with you when you sell. `Computer.tsx`
  shows its program only while it is open, as with the building, so the bar still fits at 1280 px.
- [ ] **5.3 The file.** Fill in `progressFiles.ts`. The file is JSON, `{ app: 'condo', format: 1, game, learnt }`, named
  `condo-semana-{week}.json`. `exportGame` first runs `store.flush()`. `read` refuses files over 20 MB unread, then uses
  `upgradeSave` and `readState`; another `app` or bad JSON is `corrupt`, an unknown `format` or game version is `version`.
- [ ] **5.4 Opening and going back.** `open` saves the current game, copies it to the backup key together with its tutorial memory, and only
  then loads the other one. If the copy fails, it returns false. `previous` reads that copy; opening it swaps the two, so going back can be
  undone as well. A backup of a broken save is not a previous game. `Saves` gets what this needs; its behaviour on a broken save stays.
- [ ] **5.5 In Finanças,** above `Começar de novo`, new `ProgressFile.tsx`: `Guardar num ficheiro`, `Abrir um ficheiro` and, when there is
  one, `Voltar ao jogo anterior`. Before opening, a dialog shows both games side by side: week, buildings, employees, cash. A bad file,
  or no room for the copy, gets a clear message in place. In a sample game, or while another tab has the game, opening is off and says why;
  saving to a file still works.
- [ ] **5.6 True texts.** `ui.finances.sellLoses` says that skills stay. `ui.startAgain.forGood` says that they go.

**Tests:** level and bar at 0, 11, 12 and 700 points; the message on a level-up; export then read gives an equal game, tutorial included;
a version 1 file opens; broken JSON, a foreign file and a future version change nothing; open then back gives the first game again; a
full storage refuses and keeps the current game. In the browser (`e2e/progress.spec.ts`): export in one context, open in a
fresh one, and find the same week, cash, buildings and employees.

**Done when:** a game goes from one browser to another and back, and the player sees a skill rise in the first building.

---

## Package 6: Merge, balance, playtest

Done by the coordinator.

- [ ] **6.1 Review** each branch against its package before merging it. Reviewers get the code and this file, not the agent's summary.
- [ ] **6.2 Merge** in this order, with `npm run verify` after each: 2, 3, 1, 5, 4. The engine goes last because it changes how a new
  game plays.
- [ ] **6.3 Together:** `npm run test:e2e`, `npm run build`, and `npm run sim:full` once more on the merged code.
- [ ] **6.4 Look,** at 1280 × 720 and at 150 % zoom, in a new game and in `?sample=early`, `busy` and `huge`:
  - four pills, three notices, a window and the player's pill at the same time;
  - the tutorial still points at things nothing covers;
  - a building selected from the map, from its window and from a notice, running and paused;
  - every new part by keyboard alone, and with reduced motion.
- [ ] **6.5 Write it down:** the handoff notes, the ledger, and in the feedback file what was built. Section 11 of the design spec gets the
  team on screen, section 10 the player's skills.
- [ ] **6.6 For the owner:** the pictures of the trees and of the selected building, and a playtest of the first two weeks. Pushing and
  publishing wait for the owner.

## Where each point went

| Feedback | Package |
|---|---|
| F1 team at all times | 1.1 to 1.3, 1.6 |
| F2 own initiative made visible | 1.4, 1.5 |
| F3 selected building | 2.1 to 2.4 |
| F4 "?" | 3.4, 3.5 |
| F5 the player grows | 0.1 to 0.3, 4, 5.1, 5.2 |
| F6 another device | 0.6, 5.3 to 5.5 |
| F7 who is on a task | 3.1 to 3.3 |
| F8 fewer trees | 2.5 |

## Risks

- **A slower start may bore or frustrate.** Level 1 costs a quarter more time. Package 4 measures it; the owner's playtest decides.
- **Level 4 and 5 may delay the first hire** past week 6. Raise their thresholds first.
- **The right edge gets busy:** pills, notices, windows. 6.4 looks at them together.
- **Skills matter less once employees do the work.** Courses were left out on purpose; the late game stays an open point.
