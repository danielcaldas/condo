# SDD ledger — plan: docs/superpowers/plans/2026-12-23-condo-mvp.md
Execution: O swarm (swarm_* tools). Merge to local main from repo root. No remote, no push.

## Iterations
P1 (serial start): f1-setup = 1.1 1.2 1.8 + t/formatMoney/copy layout | then parallel f2-rules = 1.3, f3-town = 1.4 | then f4-engine = 1.5 1.6 | then f5-samples = rest of 1.7
P2: c1 = 2.1 2.2 | c2 = 2.3 2.4 2.5
P3: t1 = 3.1 3.2 3.3 | t2 = 3.4 3.5 | t3 = 3.6 3.7
P4: b1 = 4.1 4.2 | b2 = 4.3 4.4 | b3 = 4.5 4.6 4.7
P5: m1 = 5.1 (Daniel gate: screenshot) | m2 = 5.2 5.5 | m3 = 5.3 | m4 = 5.4 5.6
P6: u1 = 6.1 | u2 = 6.2 | u3 = 6.3 | u4 = 6.4 6.5 | u5 = 6.6 6.7
P7: i1 = 7.1 7.2 | i2 = 7.3 7.4 | i3 = 7.5 | i4 = 7.6 7.7
P2-P6 lanes run in parallel; inside a lane, serial.

## Pre-flight rulings
Ruling: contracts file wins over spec prose on names; days are 0-based inside the engine, shown as day 1 — contracts/plan 2.3 say day 0 is Monday, spec says Day 1 is Monday — cost if wrong: display offset only.
Ruling: all npm dependencies for every package installed in f1 — avoids package.json/lockfile conflicts between lanes — cost: an unused dependency.
Ruling: P4 split so each worker change stays under 2,000 lines; same for P2, P3, P5, P6.

## Progress
User preference (2026-12-23, this session): use Opus 5.6 extensively for quality and fun; lower tiers or Mistral only for simple tasks. swarm_harnesses lists only haiku/sonnet for workers (fable for reviews): try model "opus" at the next spawn; if refused, use sonnet at high effort + fable reviews.
f1-setup: spawned on sonnet, branch swarm/468/f1-setup, base 9345c94
f1-setup: DONE by worker (e276ec7 8cb65c4 c0e3e7f 50ce4ea), 49 tests; in review on fable
Ruling: suggested fee lines follow the price formula: management = bills+emails share, cleaning = cleaning share, maintenance = issues share, others = travel share; whole euros, rounding remainder to management, sum equals suggestedFee — spec silent — cost if wrong: small change in money.ts, only the total affects answers.
Ruling: inspection has department null, 10s, on site, no daily anger; only the broken promise's +40 applies — spec section 8 — cost: late inspections feel mild.
Ruling: meeting task baseSeconds 0; the meeting opens on arrival — spec gives travel deadline only — cost: none known.
Ruling: candidate trait chance 30%, in balance.ts (added by f2) — spec says "at most one trait", no number — tunable in 7.6.
Ruling: riverside/old quarter/high-rise weights read as leakingPipe; pumpFailure; stuckElevator+elevatorCrash+alarmFault. Major repair is office work.
USER RULE (2026-12-23): NEVER use Fable in this session, for workers, reviews or subagents. Most capable model allowed: Opus 5.6. Overrides the earlier "fable for reviews" note. ALWAYS pass model explicitly to swarm_review (its default may pick fable).
f1-setup-review (fable) stopped on this rule; its verdict is not used.
f1 fix needed: PLAYER comment in balance.ts wrongly says player repairs never return; spec: 2 stars, so 10%.
swarm_review refuses opus (accepts haiku/sonnet/fable only). Ruling: when Opus-level review is wanted, use the Agent tool with model opus, read-only, on the worker's worktree — user wants Opus and bans Fable — cost: that spend may not show in the swarm budget.
f1-setup: opus review running as an Agent subagent
f1-setup: opus review = fix first (3 important, 5 minor, 0 critical). Fix round 1/5 sent, all 8 findings + HIRING.traitChance 0.3
Note for P5: src/town/view tests run in node; put `// @vitest-environment jsdom` at top of file instead of editing vite.config.ts
f1-setup: complete (9345c94..b5a3852, opus review, 8/8 fixed, checked by coordinator), merged as 1ffc964
Note for all: escapes of accented letters fail check:copy outside src/copy, regexes included.
swarm_spawn refuses opus too (haiku/sonnet only). Ruling: workers on sonnet high, reviews on Opus via Agent.
Ruling: random.ts moved from f2 (1.3) to f3 (1.4), since the generator needs it — lets both run in parallel.
Ruling: speed bonuses multiply; no-department tasks use star factor 1; specialist x0.7 time still applies at weekends — spec names only the 2% as lost.
f1-setup: finished. f2-rules, f3-town: spawned from main (sonnet high), in progress
f2-rules: DONE by worker (568dacc 1557b44 7022e12), 173 tests; opus review running (Agent)
Accepted from f2: issueWeights = shares summing to 1, impossible issues absent; ticks round to nearest; weekdayOf/isWeekend take a day, not a tick.
Balance watch (7.6): large suggested fee raw 447.49, just under the 447.50 rounding edge; small changes flip 445 to 450.
f2-rules: opus review = code clean, 2 test gaps; fix round 1/5 sent. After the fix: coordinator checks diff, merges, no re-review.
Note for f4: distanceToNearestShop must never feed Infinity into suggestedLines (gives NaN); averageIssueSeconds ~3.3us, not for every building every tick.
f3-town: DONE by worker (8a6b6c1 3bcdec0 e06a500), 121 tests; opus review running (Agent)
Ruling: road spacing 4 and shop spacing 8 stay in generator.ts as layout, not balance — cost: move two constants.
Notes for P5 (map): world coordinates go negative; 24 lots leave long empty stretches, so fill blocks with decoration (background houses, squares, trees, gardens) that is clearly not clickable.
Note for engine: road cache keyed by town object; step() clones, so it rebuilds each call; loop and bots use advance().
f3-town: opus review = no spec violation, test gaps + seed collision + stale cache on replaced districts array; fix round 1/5 sent (6 items)
Note for c1 (routes) and helpers: always pass the FIXED place as `to` in roadDistance/roadPath, never a moving person: each new destination costs ~0.23 ms and is cached for good.
Note for 7.6: in ~5% of seeds the three first-shop lots differ by under 1.4 tiles in average distance, so the choice hardly matters there; raise shop spacing if playtest confirms.
f2-rules: complete (..1661ed6, opus review, 2/2 fixed, 174 tests), merged as 2ded3ef
USER ART DIRECTION (2026-12-23): polished clay "across the board", map AND windows. References: two private pictures, not in the repo (Little Horizons; look and feel only, don't copy assets, don't commit the images). Spec section 5 updated. Every m* and u* brief must point to the images and the spec text.
m1 idea: model the building parts in 3D code, bake them to sprites, draw sprites in PixiJS (keeps the 60 fps target). Prototype in m1 before the rest. Day-to-night light appears in reference 2 but was not requested: idea for after the MVP.
f3-town: complete (..268ae44, opus review, 6/6 fixed), merged 2341b33; main verified 226 tests at 0ffb133
f4-engine: spawned (sonnet high), tasks 1.5 1.6
m1-clay: started early (needs only town + contracts). Written by an Opus Agent of mine, branch swarm/468/m1-clay, created by hand: remove it by hand after merge.
Ruling: starter building fee uses the 12-tile reference distance, as no shop exists yet — cost: one line in createBaseState.
Ruling: carried cash after a sale replaces the 500 start cash, not added — spec "player keeps cash plus sale value".
Working rule: run typecheck/test/check:copy in parallel, not npm run verify in sequence.
m1-clay: DONE by Opus agent (28db2ab 636844d), 249 tests, 2,201 lines (limit 2,000: accepted, mostly part models). Sonnet review running. Daniel asked for his verdict via swarm_notify; m2+ that don't depend on style may go on.
Coordinator critique: windows many and small, tall blocks too neat; suggested fewer, bigger windows. Zoomed-out frame rate 53 fps, street zoom 41 fps at 2560x1440 with 214 buildings and no culling: fix in 5.6 by skipping off-screen chunks.
f4-engine: worker done, Opus review running
m1-clay: sonnet review = fix first: new district re-dresses old scenery at its x=23/y=23 edge; 42 of 51 mutations survive the view tests. Fix round 1/5 goes to the same Opus agent. Line overage accepted (tests may add more).
For m2: createTownView.destroy must free the scene and atlas textures; handle atlas load failure.
m1-clay: fix round 1/5 sent to the Opus agent
f4-engine: opus review = no code defect; tests-only fix round 1/5 sent (9 items)
MUST GO IN every P2-P4 brief:
- Commands: validate first, then change. The engine restores only random state and events on a rejection.
- trouble: after losing a building through a meeting, clear state.meeting, or the clock stays stopped. In taskCompleted, check the building still exists before scheduling a relapse.
- Replace arrays or loop safely: loseBuilding/removeTasks replace arrays while others loop.
- core: distanceToNearestShop ~3us and lotById ~1.2us: not per worker x task pair every tick.
m1-clay: complete (..7cdfc95, sonnet review, 4/4 fixed, 56/56 mutations caught), merged 217b177, main 272 tests; worktree removed. Its Opus agent (id aa2c60a5ba2b64e5a) can be resumed for m2+.
Known tiny flaw: 2 plant pairs per 60 districts drawn in wrong order by <=20 px; fix with the next art pass.
f4-engine: complete (..6af0723, opus review, 9/9 fixed, 383 tests), merged. Shared notes for workers: docs/superpowers/plans/2026-12-24-worker-notes.md
Ruling: packages 2-4 start before samples (f5), as they need only the engine; u1 waits for f5; m2 (camera, picking) starts as it is not style-dependent.
f5-samples, c1-tasks, t1-issues, b1-contracts: spawned from cc09abe (sonnet)
m2-camera: DONE by Opus agent (6003ea7 bbae6e6 9bebae5), 506 tests, 60 fps at both zooms in headless Chrome; sonnet review running. Art flaw noted: black specks at pavement corners where districts meet; plain green beyond the meadow. Real trackpad/mouse untested: Daniel to try.
For m3/m4: set `stale` in view.ts when something moves; layers.stand(container, depthAt(x,y)); layers.signs for icons; onLots.get(lotId)?.placed.thing for a building's container; picking.ts instead of Pixi events.
Four workers DONE, Opus reviews running (Agent): f5-samples 868a48b | c1-tasks 848e81f | t1-issues 7bc56a6 | b1-contracts f031dfa
Pending fixes regardless of review: f5: travelling job ticks equal the movement's (samples use 0). b1: move AUTO_PRICE_PERCENT 1..500 to balance PROPOSALS (b1 may edit balance.ts for that).
Accepted: c1 times work at state.tick+1 on arrival; meeting at the door completes inside the command.
Incident: b1 ran t1's same-named script from shared $TMPDIR; both trees clean; notes now ask for mktemp -d. Full story in b1's final message.
f5-samples: opus review = fix first (8 important); fix round 1/5 sent (14 items). huge grows to 26 districts: re-measure map fps (5.6) and tick time (2.5) on it.
Ruling: a meeting is called as soon as anger reaches 100, broken promise included (t2/t3 brief). Absent worker still working is legal.
b1-contracts: opus review = code sound, test gaps; fix round 1/5 sent (11 items)
Performance note: first road search after a district opens ~26 ms with 10 districts (roads.ts rebuild); watch with 26 districts in c2's speed check.
c1-tasks: opus review = code right, test gaps; fix round 1/5 sent (8 items)
Ruling: in a tick, each person finishes travel/work/completion before the next (player, then workers in list order), not three global passes as spec section 12 lists — difference at most one tick of walking — cost if wrong: two passes in core/index.ts.
For b2 (dismiss): stopActor first, then remove from workers via a new array.
For c2: first path to each destination ~0.2 ms; many new ones in one tick (after loading a save) exceed 2 ms.
t1-issues: opus review = follows decisions, test gaps; fix round 1/5 sent (10 items)
Ruling: in a pump building water never stays on while power is off: dayStart re-adds the blocked water failure — spec section 7 "a power failure also cuts the water" — cost if wrong: one pass in outages.ts.
For t3: inspections must leave task.issue null (or rely on the kind check).
c1-tasks: complete (..8dd2861, opus review, 8/8 fixed, 505 tests), merged 065fbd1. c2-assign spawned next.
Ruling: major repairs: one 25% draw per building every 28 days, on a day staggered by building id, so they don't all come at once — plan 2.3 "once per 28 days per building" — cost: one line.
b1-contracts, t1-issues, f5-samples: complete, fixes checked, merged (cd70c0b); main 893 tests; 20 real 3-week games, no checkState problem.
c2-assign: worker done (5dd5c8c 42734b5 ca1cf4d), Opus review running. Core avg <0.4 ms/tick; Monday rollover tick 4-9 ms warm: accepted (one tick per 30 s).
m2-camera: branch ready (9bebae5) but its sonnet review was STOPPED by the user/app during an interrupt. Do not restart unless the user asks. NOT merged; m3/m4 wait on it.
Ruling: t2 covers 3.4 to 3.7 in one change (one review instead of two). b2 = 4.3 4.4, b3 = 4.5 4.6 4.7.
Ruling: weekend call-in is a standing switch per worker and day; it stays on until changed — "work weekends by default" for relentless implies it — cost: reset flags on Mondays.
Ruling: broken promise about an inspection also removes that inspection.
u1-frame: written by an Opus Agent (sets the clay look for all windows), hand-made worktree.
c2-assign: opus review = MERGE (2 small test gaps). Held for one improvement of my own ruling, sent as round 1:
Ruling (replaces "workers choose in list order"): when several workers are free, each task in priority order goes to the one who would finish it soonest (travel + work) — players would notice a beginner fixing the power beside an idle specialist; spec only orders tasks, not workers — cost if wrong: restore the simple loop in assign.ts.
Idea for p7 store: warm road searches at load and when a district opens (cold spikes 12 ms).
Asked Daniel whether to restart the m2-camera review: awaiting answer.
c2-assign: complete (..6cf0b69), new pairing read by coordinator, merged. Tick with 100 free workers and 200 equal cleanings ~10 ms: accepted, rare.
u1-frame: DONE by Opus agent (a73bf5b 674978f), sonnet review running. Alerts, meeting, endings are stubs for u5. Its critique: give each window one modelled centrepiece (faces for workers, building drawn by size). Watch: second window once marked open but not drawn.
t2-meetings: DONE (tip 406beaa), Opus review running. b2-workers: DONE (tip 6c695d8), Opus review running.
Daniel talked to t2 and b2 directly and accepted: two inspections may be pending for one fixed task; a relentless worker hired at a weekend is charged that day at once.
b3 must: reset overtimeCents after paying; weekEnd runs after Monday's dayStart; quitting = stopActor, then a new workers array.
After t2/b2 merge: rerun trouble/game.test.ts and business/game.test.ts with real routine tasks.
b2-workers: opus review = small fixes; round 1/5 sent (6 items)
FOR DANIEL (design, follows from the spec): dismissing someone on Sunday before payday avoids that week's wage, since dismissal is free. Options if it matters: pay days worked on dismissal. Watch in 7.5 bots.
u1-frame: sonnet review = fix first (1 critical: interface scrolls away; 5 important). Fix round 1/5 sent to the same Opus agent (id ac98d65760afaff74), plus per-window files and two shared pieces: Portrait (people + 4 owners) and BuildingPicture. u2-u5 start after this merges.
t2-meetings: opus review = engine code sound, test gaps; round 1/5 sent (6 items)
Ruling (replaces mine): a repeated promise about the same task keeps the EARLIER deadline — otherwise promises renew for ever — cost: one line in promises.ts.
BALANCE, IMPORTANT for 7.5/7.6: with 3 small buildings, a bot with no pause gets 2 meetings in 10 games of 8 weeks; ~1 s pause after each task: 68; ~2 s: 368; ~3 s: 556. Bots must include a human pause (about 1.5 to 2 s), or tuning will be too hard for people.
FOR DANIEL (design): perfect answers always win a meeting (926 of 981 called, none lost), so a player who learns the owners can neglect a building for ever. Options: win sets anger higher each time, or reputation cost per meeting.
b2-workers: complete (..30cb910, opus review, 6/6 fixed, 15/15 breaks caught), merged b630874, main 1037 tests. helpers.tileOf(actor) = tile really reached.
b3-money: spawned (4.5 4.6 4.7, completes the engine)
Ruling: payday pays full weeks only (fees, wages, rent), nothing pro rata — spec "at the end of Sunday" — cost: payday.ts.
Ruling: districts from the 4th on need buildings only, no reputation; opened strictly in order.
u1-frame: fix round 1 done (tip 91e4666: 7cf6728 fixes, a202cf1 split per window, 91e4666 pictures). Coordinator read the fixes; sonnet review of 69acebc..91e4666 running (pictures are new code). Suspect: NumberField `sent` never cleared. No conflict with main b630874.
Notes for u2..u5: windows/<name>.css with rules under .<name>-window; TaskRow shared by building+inbox, Skills by workers+jobs (one worker per pair); Portrait/OwnerPortrait/BuildingPicture in src/ui/pictures; dev page ?pictures; faces.ts table follows peopleNames.
u1-frame: sonnet review of 91e4666: fix first (NumberField sent stale, picture front wrong for 38/200, failed atlas load cached, picture drawing untested; 14 of 29 breaks caught). Fix round 2 sent to the Opus author.
t2-meetings: complete (..c63d1cd, 6/6 fixed, 18/19 breaks caught, survivor equivalent), merged a7ab1d6, main 1150 tests.
b3-money: author done at 47c880b (1098 tests, 26/27 breaks). Author merging main now; Opus review running in its own copy.
u1-frame: complete (..31f86f3, 35/36 breaks caught + 1 test added, second fixes read by coordinator), merged, main 1280 tests. Worktree removed.
Windows started from main after notes commit: u2-tasks (6.2, Opus agent), u3-people (6.3, Opus agent), u4-money (6.4 6.5, sonnet via swarm), u5-meeting (6.6 6.7, Opus agent; may add onNewGame to GameUiProps).
Ruling: contract gains GameUiProps.onNewGame() for the game over screen — the store had no way to start again — cost: one prop.
Ruling: meeting timer runs on real time and stops while the page is hidden — cost: one listener.
P7 app must: pass stable highlightLots/focusOn, provide onNewGame.
b3-money: opus review = MERGE, no production bug (60 games, 49 breaks: 35 caught, 10 real test gaps). Merged at e59a2bd; follow-up of test gaps sent on the same branch.
BALANCE for 7.5/7.6: an overloaded company loops through meetings without losing buildings (seed 8: 166 meetings, 256 broken promises by week 8; broken promise +40 after a win at 40 calls the next one fast).
FOR DANIEL: the Sunday dismissal trick also raises the sale value (avoided wages count as profit): 5 buildings, 3 workers: 985 vs 5,725 euros. Selling late on Sunday also skips that week's wages and rent.
UI/store: ids restart after a sale; listeners must drop events before companySold in the same batch (tell u5 and i1).
Opening the 27th district costs ~16 ms, payday ~10 ms on huge.
USER RULE (2026-12-24): delegate lengthy verification to background agents; coordinator stays free. v1-verify (sonnet, swarm) checks each branch merged with main; I only merge what it reports ready.
User messages/interruptions kill Agent-tool subagents; swarm members survive. Prefer swarm members.
KILLED by interruption, work kept in worktrees: u2-tasks (2 commits + 4 edited files), u3-people (all uncommitted, 14 files), u5-meeting (3 commits + css). Resume by SendMessage to a7a60a47cc45a569d / ae2d4d457b579472f / ae52b1799f3a8d766 only once the user says so.
b3 follow-up e1e5b3e: with v1-verify. u4-money f72e981: opus review running. m2-camera 9bebae5: sonnet review restarted as m2-camera-review.
HANDOFF 2026-12-24: user stopped the session to continue on another device. main f53c447. b3 follow-up e1e5b3e verified READY by v1-verify, not merged. WIP commits (unchecked): u2 4fe7b5b, u3 3d979cb, u5 61bf0d4. u4 f72e981 opus review and m2-camera 9bebae5 sonnet review both cut short, no verdict.

## Cloud session, from 2026-12-24 (Claude Code on the web)
Daniel's prompt: finish everything autonomously; push main after each merge; Opus 5.6 freely, never Fable; street art opinion and playtest don't block. If balance conditions can't pass with balance.ts alone, the smallest rule change, in its own commit.
Setup: one worktree per branch, Node 22, all agents run as background Agent subagents with an explicit model. main verified at 00e2d20: 1,370 tests, typecheck and copy check pass.
Ruling: i3-bots (7.5) starts now, in parallel with the windows, because it needs only the engine — cost: bots may need small updates if later work changes a rule.
Wave 1: m2-camera review (Sonnet), u4-money review (Opus), u2-tasks, u3-people, u5-meeting (Opus workers), i3-bots (Opus worker).
u4-money: complete (..7156625, Opus review + re-check, 33/33 breaks caught), merged 850838b.
u5-meeting: complete (..120fbd3, Sonnet review + re-check), merged 88b5961.
m2-camera: complete (..4018444, Sonnet review + re-check, 42/44 breaks caught, 2 equivalent), merged f42a585; main 1,674 tests.
u3-people, i1-app: reviewed FIX FIRST, fixes sent to their authors. m3-people (5.3) and m4-trouble (5.4, 5.6): started from f42a585 (Opus).
Ruling (u4): `1,005` in a price field is 1.00 euro, `120,` reads as 120 — comma is the PT-PT decimal sign — cost: one parser line.
Ruling (u4): pausing, a meeting or dropping below 5 buildings cancels the sale question — it never reopens by itself — cost: asking again.
Ruling (u5): evidence can't be pressed while the problem is open — it can only cost a point — cost: one condition.
Ruling (u5): the meeting result closes after 8 s, as the clock already runs — cost: slow readers miss it.
Ruling (u5): notices group by kind and last half a game day; called meetings stay — cost: constants.
Ruling (u3): a hired person's card stays until Monday or the window reopens — nothing moves under the pointer — cost: small.
Ruling (i1): a long frame catches up 500 ms at most; the clock waits up to 10 s for the map — cost: constants.
Ruling (i1): loading a save checks structure and links, not balance numbers — tuning must not break old saves — cost: one validator.
Ruling (i1): an existing save beats `?seed=`; `?seed=` and `?sample=` exist only on the dev server — cost: a few lines.
Ruling (m2): walkers draw in front of the far half of their tile and behind the near half — 25 to 9 ms per frame — cost: small overlap errors near trees.
Note: under load the 5 s test limit trips in GameUi.test.tsx; merges run with --testTimeout=60000 on the command line only.
u3-people: complete (..4fda984, Sonnet review + re-check), merged aa1bd51.
i1-app: complete (..03f1cbf, Sonnet review + re-check, 19/19 breaks caught), merged 4594ed3; main 1,907 tests, the game is playable from here.
u2-tasks: review FIX FIRST (8 items), sent to its author. i2-tutorial (7.3, 7.4): started from i1-app (Opus); also frames the three first-shop lots.
i3-bots: review says honest; fixes then tuning (7.6) with the same author. First sim:full with the original numbers: conditions 1, 3, 4, 5 pass, 2 fails (solo falls to 2 buildings).
Ruling (i3): a bot takes a building only if the company would still cope with it added; hiring uses the same test — a sensible person looks ahead — cost: one rule in sim/bot.ts.
Ruling (i3): net worth counts the sale formula even under 5 buildings — strategies stay comparable — cost: sim/conditions.ts.
Ruling (i1): a loading page covers the game until the map draws, at most 10 s; the older of two tabs stops saving and offers a reload — cost: its later progress.
Ruling (u3): buy buttons ignore clicks for 500 ms after one that counted — a double click bought two levels — cost: one constant.
Ruling (u2): rows hold still while the pointer is on them, new ones wait at the end; one list by urgency, workers' tasks below; major repairs show in the inbox — cost: useStill.ts, urgency().
Known, minor: one backup slot for broken saves; a tab that gave way stays so until reload.
u2-tasks: complete (..1533ab6, Sonnet review + two re-checks), merged 3eb8483 and 927c392.
m3-people (5.3): complete (..86c0b19, Sonnet review + re-check), merged d45b47d; main 2,083 tests.
u6-desk (new: notices covered window buttons, windows hid each other), i2-tutorial: in review. m4-trouble: finishing. i3-bots: tuning.
Ruling (u2): the hold on rows ends after 4 s at rest or when nothing in view can be clicked; clicks within 400 ms of a row change are ignored — cost: constants.
Ruling (m3): scooters before the vehicle upgrade, then cars, then vans; the map runs about 0.1 s behind the engine; a building shows at most two workers and two cars, a shop four idle workers; paperwork, absent and off-duty staff are hidden, the player always shows; traffic stops with pause and is hidden with reduced motion; a pin at the edge points to an off-screen player — cost: constants or pictures.
Known, minor: passers-by walk through people at doors; a very short trip between two frames may leave a car at the old door.
u6-desk: complete (..082f6b1, Sonnet review + re-check), merged 66cbe15. i2-tutorial (7.3, 7.4): complete (..f792111, Sonnet review + re-check), merged ff9c38e; main 2,215 tests and the browser test pass.
Ruling (u6): notices have a reserved row above the computer; windows open where they hide least — cost: windows 38 px shorter at 1280x720.
Ruling (i2): the tutorial has its own storage key; severe issues and meetings jump its order; a worker's task counts; a sale ends it; saves that already know the job get none — cost: copy and conditions.
Ruling (i2): Dona Amélia is the guide; quiet cards fold after 8 s; a red house pin shows the first building while choosing the shop — cost: small.
Contract change: TownView gains `Box`, `frame` and `boxOf` (framing lots, pointing at things) — contracts doc to be updated in the tidy pass.
i3 tuning (7.6): done with numbers alone, five conditions pass on 3 x 200 seeds (d0e56db); opening pace being measured before the review. m4-trouble (5.4, 5.6): review FIX FIRST (ground drawing order, test gaps).
i4-play (7.7): first playtest and PT-PT read-through starts on main.
i3-bots (7.5, 7.6): complete (..7d7f4e4, two Sonnet reviews), merged fdda918. sim:full passes: 6.1x, solo 3 buildings, first hire week 4 (67% in weeks 3 to 6), fair prices 35 to 46 k EUR against 3 and 5, no early ends.
Ruling (7.6): balance passes with numbers alone, no rule changed: travel 4 to 5 tiles/s; small cleaning 10 to 7 s; small emails 2 to 1 and issues 1 to 0.7 a week; medium and large issues 1.8/3 to 3/6; severe anger 15 to 25 a day; request rate offset 0.5 to 0.1 — cost: the first two weeks are emptier (no open task 68% of the time, was 45%); no set tried cured it.
Ruling: a fast-forward for idle moments (i5-forward), stopping by itself when the player is needed — bots and playtest agree the first weeks are quiet, and numbers can't fix it — app only, no engine rule; one commit, easy to undo.
m4-trouble (5.4, 5.6): complete (..3c5af12, Sonnet review + re-check), merged 8f763a0; main 2,446 tests.
Ruling (m4): one sign per building: meeting, severe, moderate, late paperwork, minor; blocked issues show effects but are not counted; crowded signs shrink or hide, severe ones win; effects stop far out and in pauses; the trouble atlas is baked at 160 samples (a full bake takes over 40 min here) — cost: cheap to undo.
Known: script per drawn frame about 6 ms with the whole 26-district town in view; real GPU frame rate unmeasured: `node src/town/view/dev/measure.ts --gpu` on Daniel's Mac.
i4-play (7.7): review FIX FIRST (two test gaps), fixed. Broad final review started on 8f763a0: part A spec and engine, part B app, UI, map (both Opus).
Broad final review on 8f763a0: part A (spec, engine) FIX FIRST, 1 item: a player without buildings but with cash is stuck. Part B (app, UI, map) FIX FIRST, 4 items: first-shop framing after a sale and after one resize, build only works at a site's root, wording of these docs (fixed).
Ruling: "start again" with confirmation, reachable at any time — the spec has no way out for a company without buildings but with cash — UI only, no rule changed.
Ruling: no sound in the MVP: the spec lists sound "beyond simple effects" as later and no task plans any — cost: simple effects can be added on the events the interface already gets.
Ruling (i5): the fast-forward does not stop when a trip ends — nothing to decide there, only extra key presses — one line.
i4-play (7.7): complete (..3ce7018, Sonnet review + re-check), merged 7dedb8d. i5-forward: complete (..bd0ac58, Sonnet review + re-check), merged ba85dca; main 2,531 tests and the browser test pass. To undo the fast-forward: revert da7c37c, then 076395a (later tidy commits may need a hand).
Ruling (i4): "Feito" stays 4 s of game time; proposals won, refused or expired get a normal notice, below trouble; a payday with profit gets none; "Falta de luz" replaces "Falha de luz" — cost: one constant, one list, one string.
Ruling (i5): 5 times faster, key A, at most 5 ticks a frame; not available while a task has nobody on it, or on a Sunday whose payday would make workers quit — cost: one constant, one condition. Companies with a permanent backlog never get it.
f2-tidy: done (10530b2), bot games identical before and after, Sonnet review running. f1-fixes: the final review's findings, being written.
f2-tidy: complete (Sonnet review: MERGE), merged 6af718b. f1-fixes: complete (..840e274, Sonnet review + re-check), merged after it: the broad final review is closed.
Ruling (f1): "start again" lives in Finanças, and in the player's corner when no building is left; it replaces the save without a backup, and says so — cost: one component. App notices have a row of their own above the computer, behind questions and meetings. Smaller screens than the spec's 1280x720 (up to 150% zoom) are playable but tight.
Known, minor: at 853x480 the guide's card can cover an app notice and an open notice can hide lot pins; at 1280x720 the guide's arrow can cross an app notice on the first screen; an open app notice shortens the windows by 52 px.

# Feedback round 1: docs/superpowers/plans/2026-12-27-feedback-round-1.md
Execution: O swarm 487, 2026-12-27 and 28. One worker per package on Sonnet; package 5 split in 5a (player) and 5b (saves). Merged to local main, not pushed.
p0-foundation: complete (..4c862c1), merged ab5ab6d. 3-tasks-help, 1-team, 5a-player, 5b-saves, 2-map: each sent back once by its review, then merged. 6-tidy (loose ends between packages): sent back once, merged. 4-engine: merged last, 36fb20f; main 2,917 tests, 10 of 10 browser tests.
Models: seven packages were reviewed on Fable before the coordinator read the rule of 2026-12-23 above ("never use Fable in this session"). Read as a lasting preference from then on: 4-engine was reviewed on Haiku and read by the coordinator (Opus). The swarm refuses "opus" for reviewers.
Ruling: the packages were merged in the order 3, 1, 5a, 5b, 2, 6-tidy, 4, not 2, 3, 1, 5, 4 — only "engine last" matters, and 2 was still in fixes — cost: none.
Ruling (3): the focus moves on when a worker takes the focused task, but stays on the player's own task until it ends — otherwise a second Enter within a second dropped the task just started — cost: TaskBoard.tsx.
Ruling (2): the usual limits of the camera come back at the player's next move, also with the window still open — cost: view.ts.
Ruling (2): a selected building is centred together with its pin; a click on its copy picks it, not the block in front — cost: small.
Ruling (App): opening another game gives GameUi a new key, so windows and selections of the old game go; "Jogo aberto." is a notice of the page, below those about saving and the map — cost: App.tsx.
Ruling (5a): the player's pill has one size in every state; a new level shows above "Feito" — cost: PlayerStatus.css.
Ruling (5b): opening a game never overwrites the copy of a broken save: that one moves to `condo.save.broken`. Infinite numbers in a file count as corrupt — cost: saves.ts.
Ruling (4): finished work gives points even when its building was lost at that moment — "a finished task", says the plan — cost: one condition in business/skills.ts.
Ruling (4): no tuning: the plan's starting numbers pass all five conditions on 3 x 200 seeds.
Learnt: e2e/firstBuilding.spec.ts ran into its 120 s limit on this Mac even before this round. It drew the town in software on every frame, and windows still moving in real time made each run a different game. It now uses the graphics card when there is one and waits for the page to be at rest: 10 s. Without a card it takes about 1.8 of its 2 minutes.
Learnt: a test changed "because the behaviour changed" hid a real regression (3-tasks-help, second Enter). Compare a changed expectation with what main did, in a browser.
Known, minor: the guide's arrow can cover part of "Jogo aberto."; with two wide windows open the selected building has only the strip between them; a resize with a window open can make the map jump; hovering another building while one is selected glows under the dimming.
Ruling (away): a tab in sight beside another window is never hidden, so its game played itself to the end. Away means no sign of the player for 5 minutes; the mouse passing over a page without the focus is no sign — cost: away.ts.
Ruling (away): the engine still refuses a pause in a meeting: loaded again, nobody could leave it. The countdown of the meeting waits by the `held` prop of GameUi instead — cost: one prop.
Ruling (away): "never pause" also runs the clock in a hidden tab, up to 65 s at a time, as browsers may wake it only once a minute; the time a computer sleeps is not made up for — cost: loop.ts.
