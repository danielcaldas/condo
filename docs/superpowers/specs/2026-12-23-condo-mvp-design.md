# Condo MVP: design spec

- **Date:** 2026-12-23
- **Status:** approved by Daniel on 2026-12-23
- **Sources:** the owner's design notes (private), the AdVenture Capitalist reference, and the design Q&A

All numbers are starting values from arithmetic, not from simulation or playtesting. They live in one config file, `src/config/balance.ts`.

**Since then, some numbers were tuned**, among them walking speed, how often emails, issues and requests come, severe anger and, as a result, the suggested fees in section 9. Where this document and [docs/balance.md](../../balance.md) differ, the balance record is right.

## 1. The game

A browser game about running a condominium management company in an endless Portuguese town. Time is the scarce resource. You start alone with one building, do every task yourself, then hire people until the company runs without you. The town keeps growing, and late-game chaos should look absurd: that is the fun.

AdVenture Capitalist is an inspiration for money-driven progress and automation, not a template to copy.

**Success for the MVP:** a new player understands the first building without outside help, feels real time pressure by the third, and feels relief at the first hire.

## 2. Scope

**In the MVP**
- Real-time clock, bills, emails, cleaning, random issues, monthly major repairs
- Anger and the owners' meeting
- Proposals and pricing, reputation
- Hiring, speed and accuracy upgrades, permanent specialization, weekend work
- Three building sizes, three district types, endless generation
- Travel, choice of first shop location, extra shops, vehicle upgrade
- Selling the company and restarting
- Browser saves, tutorial, PT-PT copy

**After the MVP**
- In-house construction and major electrical teams (first follow-up)
- Reduced offline earnings
- Phone layout, other languages, accounts, server, leaderboards
- Sound beyond simple effects

## 3. Language

- Code, comments, specs, tests and commits: **English**.
- Everything the player sees: **European Portuguese (PT-PT)**, using current (AO90) spelling. This covers UI, tutorial, emails, events, errors, character names, district names, page title and image alt text.
- Address the player as "tu". Tone: warm, dry humour.
- No Brazilian forms: "ecrã" not "tela", "telemóvel" not "celular", "canalizador" not "encanador", "a carregar" not "carregando".
- Money and dates use `Intl` with locale `pt-PT` and currency EUR.
- All copy lives in `src/copy/pt-PT/`, one file per area, addressed by typed keys. No Portuguese strings elsewhere. Names live in `src/copy/names.ts`.
- The engine emits keys and parameters, never finished text.
- Working title: "Condomínio".

| Code term | Player sees |
|---|---|
| building | condomínio |
| shop | loja |
| worker | funcionário |
| proposal | proposta |
| anger | irritação |
| reputation | reputação |
| owners' meeting | assembleia de condóminos |
| marketplace | bolsa de emprego |
| office / cleaning / maintenance | escritório / limpeza / manutenção |
| sell company | vender a empresa |

## 4. Time

- One day is 30 real seconds. A week is 7 days (3.5 minutes). A month is 28 days.
- The engine runs 10 ticks per second, so 300 ticks per day. Day 1 is a Monday.
- The player can work all day, every day, weekends included.
- **Pause:** the player can look at everything but cannot start, assign, buy or send anything.
- The clock also stops during an owners' meeting and while the tab is hidden or closed.
- **Away:** after 5 minutes without a sign of the player (mouse, keyboard, or the window getting the focus) the game pauses,
  also in a tab that is still in sight. Whoever comes back chooses: pause when I am not here, or never pause. With the
  second, the clock also runs in a hidden tab. The answer is kept in the browser and can be changed in Finanças.
- A task due in N days is overdue N × 300 ticks after it was created. Day-based effects apply at the day rollover.

## 5. Town and travel

### Town
- A seeded random generator builds square districts of 24 × 24 tiles with roads, building lots, shop lots and decoration. The same seed always gives the same town.
- The camera starts close on the first street and can zoom out further as districts open. The player can pan and zoom freely over open districts.
- Buildings are assembled from parts: floors, tiled façades, balconies, laundry, roofs. No building needs unique art.
- Style: polished clay, with Portuguese touches (changed by Daniel on 2026-12-23; it was flat cartoon illustration). Reference for look and feel only, never to copy: the game Little Horizons.
  - Angled view from above (isometric). Chunky, rounded, slightly uneven shapes that look hand-modelled, with soft edges and no outlines.
  - Smooth matte clay with a gentle sheen, soft light from one side, and soft contact shadows.
  - Warm, slightly muted colours: terracotta and blue roofs, cream, pink and ochre walls, green lawns, teal water, dark roads.
  - Dense and lively: round trees, gardens, squares and small houses fill the space between buildings.
  - The windows, buttons, icons and title share the look: rounded, soft and tactile, with text always easy to read.
- Trouble is visible on the map: smoke, leaks, dark windows, angry residents on balconies. Severity must also be readable by icon shape, not colour alone.
- Workers, the player and company cars visibly travel along roads. Ambient cars are decoration and never cause delays.

| District | Opens at | Effect on issues |
|---|---|---|
| Bairro Velho | start | leak weight × 2 |
| Ribeirinha | 4 buildings and reputation 55 | medium buildings also have pumps; pump failure weight × 2 |
| Torres | 10 buildings and reputation 65 | elevator and alarm weights × 2 |
| Further districts | every 8 more buildings | random pick of the three types, endlessly |

### Travel
- Speed is 4 tiles per second along roads: 2 to 3 seconds to a nearby building, about 8 to 10 across a district.
- Paperwork (bills, emails, proposals, arranging major repairs) is done at any of your shops.
- Cleaning, repairs and owners' meetings happen at the building.
- Starting a task sends the person there first. Travel is part of the time cost.
- Workers teleport between your shops. Their route is the shorter of the direct road, or road to the nearest shop, teleport, then road from the shop nearest the target.
- The player always travels by road.
- Idle workers return to the nearest shop.

### Shops
- At the start, the player picks one of three lots for the first shop, free of charge.
- Extra shop number n (n = 2, 3, …) costs €1,500 × 1.8^(n − 2) and can go on any free shop lot in an open district.
- Each shop costs €50 rent per week.
- Vehicle upgrade, company-wide: +25% travel speed for €400, then another +25 percentage points for €900.

## 6. Tasks

A person does one task at a time. The player has no task queue: automation comes from workers. Abandoning a task is allowed and loses its progress.

| Task | Where | Base time | Frequency per building | Due | Anger per day late |
|---|---|---|---|---|---|
| Bill | shop | 5s | S 2, M 3, L 4 per week | 7 days | +4 |
| Email | shop | 4s | S 2, M 4, L 8 per week on average | 3 days | +3 |
| Cleaning | site | S 10s, M 20s, L 40s | Tuesday and Friday | 3 days | +3 |
| Issue | site | see section 7 | S 1, M 1.8, L 3 per week on average | by severity | by severity |
| Proposal | shop | S 10s, M 20s, L 35s | see section 9 | 4 days | none; request expires |
| Major repair | shop | 10s | 25% chance per month | 7 days | +5 |

- **Bills** cost time, not company money, because the condominium's own funds pay them. An overdue bill takes 10s instead of 5s.
- Each building has one power bill and one water bill per week; any others are for services such as elevator upkeep. A power or water bill 3 days overdue gets that supply cut. That creates a severe outage which only paying the bill resolves.
- **Major repairs** are always outsourced in the MVP. Arranging one earns a 10% commission: €80 for small, €200 for medium, €500 for large.

## 7. Issues

| Issue | Severity | Weight | Base time | Specialty | Needs |
|---|---|---|---|---|---|
| Broken glass | minor | 25 | 8s | none | |
| Stuck door | minor | 25 | 8s | none | |
| Dead stairwell light | minor | 20 | 6s | electricity | |
| Leaking pipe | moderate | 10 | 18s | water | |
| Alarm fault | moderate | 8 | 15s | electricity | alarm |
| Stuck elevator | moderate | 8 | 25s | electricity | elevator |
| Power failure | severe | 3 | 35s | electricity | |
| Water failure | severe | 3 | 35s | water | |
| Pump failure | severe | 3 | 35s | water | pump |
| Elevator crash | severe | 1 | 45s | electricity | elevator |
| Fire | severe | 0.3 | 60s | none | |

- Small buildings have none of the special features. Medium ones have an elevator. Large ones have an elevator, pump and alarm.
- Issues whose needs are missing are excluded, and the remaining weights are renormalized. District weights apply before that.
- An issue type already open in a building is not created there twice.
- **Power and pumps:** in a building with a pump, a power failure also cuts the water. Fixing the power restores both, but the water outage adds its own anger while it lasts.

| Severity | Due | Anger per day late |
|---|---|---|
| Minor | 5 days | +2 |
| Moderate | 3 days | +5 |
| Severe | 1 day | +15 |

**Repair quality:** after a repair, the same issue may return 3 to 14 days later. The chance depends on the maintenance stars of whoever fixed it (section 10).

## 8. Anger and the owners' meeting

- Each building has anger from 0 to 100. Overdue tasks add to it at each day rollover, and stack.
- Anger falls by 3 at a rollover when that building has nothing overdue.
- At 100, a meeting is called. The player must reach the building by the end of the next day. Missing it counts as losing. Anger stays at 100 until then.

### The meeting
1. The clock stops. Up to three complaints appear, taken from the overdue tasks that added most anger in the last 28 days.
2. Each complaint comes from a different owner with a visible personality.
3. The player has 12 seconds to choose a response to each. A timeout scores −1.
4. Passing needs a total of at least the number of complaints plus 1 (so 4 with three complaints).

| Owner | Personality hint | Apologise | Evidence | Promise | Blame supplier |
|---|---|---|---|---|---|
| Dona Amélia | wants to be heard | +2 | +1 | +1 | −1 |
| Sr. Fonseca | wants proof | 0 | +2 | +1 | −1 |
| Eng.ª Vasconcelos | wants a plan | −1 | +1 | +2 | 0 |
| Sr. Tó Cardoso | trusts no contractor | +1 | 0 | −1 | +2 |

- **Evidence** scores −1 whatever the owner if the problem is still open.
- **Promise** creates a real obligation due in 2 days: fix the problem, or do a 10s on-site inspection if it is already fixed. Breaking the promise adds 40 anger.
- The game never picks a set of owners that makes passing impossible.
- **Win:** keep the building, anger drops to 40.
- **Lose:** the contract ends, its tasks disappear, reputation drops by 15.

## 9. Contracts and money

### Suggested price

```
workSeconds   = bills × 5 + emails × 4 + 2 × cleaningTime + issueRate × averageIssueTime
travelSeconds = (2 + issueRate) × distanceToNearestShop / 4
suggestedFee  = round to €5 ( €2 × (workSeconds + travelSeconds) × sizeFactor )
```

`averageIssueTime` uses the building's own features and district weights. The table uses unmodified weights and a building 12 tiles from a shop. After tuning, the fees are €85, €265 and €550: see [docs/balance.md](../../balance.md).

| Size | Work | Travel | Factor | Suggested weekly fee |
|---|---|---|---|---|
| Small | 49s | 9s | 1.0 | €115 |
| Medium | 93s | 11s | 1.1 | €230 |
| Large | 172s | 15s | 1.2 | €445 |

A player has 210s per week, so about three small buildings fill a week before proposals and extra travel.

### Proposals
1. A client walks to one of your shops and asks for a proposal. Average rate: one per 5 days × (0.5 + reputation / 100). At most three requests are open at once.
2. The request shows size, features, location and deadline. Medium buildings appear once you manage 3 buildings, large ones once you manage 6.
3. The proposal has four lines: management, cleaning, maintenance and others. The game fills in suggested amounts and the player can change each one.
4. Preparing it takes office time by size. Office workers can prepare proposals at the suggested price, or at a company-wide percentage the player sets.
5. The answer comes one day after sending. Only the total price affects it.

```
ratio     = total / suggestedFee
midpoint  = 1.12 + (reputation − 50) / 250
winChance = 1 / (1 + e^(7.06 × (ratio − midpoint)))
```

At reputation 50: 91% at 20% below, 70% at the suggested price, 22% at 30% above. The fee is fixed for the life of the contract.

### Weekly cash flow
- Start: €500, one small building in Bairro Velho at its suggested fee, reputation 50.
- Fees arrive and wages, weekend pay and rent leave at the end of Sunday.
- Weekly profit = fees + commissions − wages − weekend pay − rent. Hiring, upgrades, shops and vehicles are investments and do not count.
- If cash is negative after that, all workers quit. Upgrades bought for them are lost.
- Spending on anything optional requires enough cash.

### Reputation
- Range 0 to 100. Each building with anger below 30 adds 0.5 per week. Each lost building subtracts 15.

### Losing and selling
- **Game over:** no buildings and cash at or below zero.
- **Selling the company:** available from 5 buildings. Value = 8 × average weekly profit over the last 4 weeks, never below zero.
- After a sale the player keeps cash plus the sale value. Buildings, workers, shops, upgrades and reputation reset, and a new town is generated with a starter building.

## 10. Workers

### Hiring
- The marketplace is always open, with 6 candidates, refreshed every Monday.
- Each candidate has 0 to 3 stars in office, cleaning and maintenance, with 1 to 5 stars in total, and at most one trait.
- Weekly wage = €60 + €30 × total stars. Hiring costs one week's wage. Dismissal is free.
- Workers have a 5% chance of being absent on any working day.

| Stars in the department | Task time | Chance the issue returns |
|---|---|---|
| 0 | × 2.0 | 40% |
| 1 | × 1.5 | 25% |
| 2 | × 1.0 | 10% |
| 3 | × 0.8 | 5% |

The player has skills instead of stars, and never fails a task.

### The player's skills
Since the first feedback round. One skill each for office, cleaning and maintenance.
- A task the player finishes gives its department one point per second of the task's base time. Tasks without a department, and what employees finish, give none.
- Points add up to levels 1 to 5. A level sets the time of tasks in that department, and for maintenance the chance that a repair returns. The numbers are in `SKILLS` in `src/config/balance.ts`; level 3 equals 2 stars.
- A new company starts at 0 points. Skills survive selling the company, and are lost with "Começar de novo" or a game over. Saves from before skills open at level 3.

| Trait | Effect |
|---|---|
| Incansável | never absent; works weekends at full ability and normal pay |
| Despachado | +10% speed |
| Cuidadoso | +5 points accuracy, up to 100% |

### Automatic work
- Each worker has switches for the departments they cover.
- A free worker takes the best open task from those departments: severe first, then overdue, then earliest due, then nearest. A taken task is reserved.
- The player can send any worker to any task, whatever their department.

### Upgrades
| Level | Speed | Cost to reach | Accuracy | Cost to reach |
|---|---|---|---|---|
| 1 | × 1.00 | | 80% | |
| 2 | × 1.25 | €150 | 85% | €40 |
| 3 | × 1.50 | €270 | 90% | €64 |
| 4 | × 1.75 | €486 | 95% | €102 |
| 5 | × 2.00 | €875 | 100% | €164 |

- Speed divides task time and does not affect travel.
- Accuracy is checked once, when the task finishes. A failure means doing it once more; the second attempt always succeeds. So a failure costs double time and nothing else.

### Specialization
- A worker with at least 2 maintenance stars can specialize in electricity or water for €600. This is permanent, and the game asks for confirmation.
- On matching issues: task time × 0.7, and a 2% chance the issue returns.

### Weekends
- Workers are off on Saturday and Sunday unless the player calls them in, per worker and per day.
- Pay is 1.5 × one fifth of the weekly wage for each day.
- Speed is halved. Star count is halved, rounded down, for the chance an issue returns; it does not slow the task further. The specialist's 2% bonus does not apply.
- Accuracy is unchanged.
- "Incansável" workers avoid all of these penalties and work weekends by default.

### Why rushing one team should not win
A worker only earns by removing work from the departments they cover. Extra cleaners with nothing to clean are pure cost. In a small building, weekly work splits into about 18s of office, 20s of cleaning and 11s of maintenance, so growth needs all three.

## 11. Screens

- **Town map:** home screen. Top bar shows cash, day, week, reputation and pause.
- **Computer:** opens over the map while the game keeps running. Windows for condomínios, inbox, funcionários, bolsa de emprego, proposals, finances and shops.
- **Team:** always over the map, above the player's corner. One pill per employee with task, place and progress; from 5 employees, or below 1280 pixels of width, one pill with totals.
- **Player's corner:** the task at hand, with the level in its department. The picture opens the player's own window, with all skills.
- **Building window:** bills due, emails, open issues with countdowns, anger, contract, and who is busy there. Opens from the computer or by clicking the building. Meanwhile the building stands out on the map, in the part that no window covers.
- **Worker window:** stars, trait, upgrades, specialization, department switches, weekend call-in.
- **Meeting:** full screen.
- **End screens:** game over, and company sale with the amount carried forward.
- **"?":** next to values that are not clear by themselves: reputation, irritation, stars, accuracy, suggested price.
- **Moving a game:** Finanças saves the game to a file and opens one. The game it replaces is kept, with a way back.
- **Alerts:** severe issues, called meetings and new requests show a notice that jumps to the place.
- **Tutorial:** the first building introduces, in order, choosing the shop, paying a bill, cleaning, fixing an issue, and sending a proposal. It can be skipped.

Desktop browsers only, from 1280 × 720. Windows must be keyboard usable, and "reduced motion" must be respected.

## 12. Architecture

TypeScript, Vite, React for windows, PixiJS for the map, Vitest for tests. No server.

```
src/
  contracts/   shared types and commands        (package 1)
  config/      every balance number             (package 1)
  rules/       pure formulas: time, work, prices (package 1)
  copy/        PT-PT text and names             (package 1 sets up; others add keys)
  engine/
    core/      clock, tick order, random, tasks, travel   (package 2)
    trouble/   issues, anger, meeting                     (package 3)
    business/  contracts, proposals, workers, money       (package 4)
  town/        generator and roads (package 1), PixiJS map (package 5)
  ui/          React windows                    (package 6)
  app/         start-up, loop, saves, tutorial  (package 7)
sim/           balance bots                     (package 7)
```

### Rules
- The engine is pure: no browser APIs, no real clock, no `Math.random`. The random state is part of the game state.
- The same seed and commands always produce the same game.
- The map and windows only read state and send commands. They never change state themselves.
- The town generator and road distances are pure as well, and belong to package 1 because the engine needs them.
- Money is stored as whole euro cents.

### Interface

The shared types, commands, events, engine and view interfaces are in `docs/superpowers/plans/2026-12-23-condo-mvp-contracts.md`. The engine offers a pure `step` and an in-place `advance` with identical results; the app loop and balance bots use `advance` for speed.

An invalid command changes nothing and emits a `commandRejected` event with a reason key.

**Tick order:** commands, travel, task progress, completions, new tasks; then at a day rollover: anger, meetings, absences; then at the end of Sunday: money, reputation; automatic assignment always runs last.

### Saves
- One save in `localStorage`, with a version number. Written at each day rollover and when the tab is hidden.
- A save that is corrupt or from an unknown version is kept under a backup key, and the player is offered a new game.
- If storage is unavailable, the game runs and warns that progress will not be kept.

## 13. Work packages for agents

Package 1 runs first and alone. Packages 2 to 6 then run in parallel, each in its own git worktree and only in its own folders. Package 7 merges and finishes.

| # | Package | Done when |
|---|---|---|
| 1 | Project setup, contracts, config, formulas, town generator and roads, engine shell, copy setup, sample game states | it builds; same seed gives same town; every lot is reachable by road; samples cover early, busy and 200-building games |
| 2 | Clock, tasks, travel | same seed gives same result; routes and teleport are tested; pause works |
| 3 | Issues, anger, meeting | weights, deadlines, power and pump link, and every meeting score are tested |
| 4 | Contracts, workers, money | price formula matches section 9; wages, weekends, upgrades and sale are tested |
| 5 | Town map | one finished street shown to Daniel first; 200 buildings and 100 workers at 60 fps on Daniel's Mac |
| 6 | Computer windows and meeting screen | every command can be sent from the UI; works from sample states |
| 7 | Integration, saves, tutorial, balance, playtest | section 14 passes |

- A change to `contracts/` after package 1 goes through whoever coordinates the agents, not through individual packages.
- Until the real modules exist, packages use the sample states and simple stand-ins.
- Each package adds its own copy keys in PT-PT.

## 14. Testing and balance

- Unit tests cover every rule and table in sections 4 to 10.
- One browser test plays from a new game through the tutorial, a save and a reload.
- A check fails the build if Portuguese text appears outside `src/copy/`, or if a copy key is missing.
- **Balance bots** play 200 seeds of 30 weeks each: solo, rush cleaning, rush office, rush maintenance, mixed, and mixed with prices from 60% to 140%.

The balance passes when:
1. Mixed ends with a median net worth at least 15% above the best rush strategy.
2. Solo levels off at 3 to 5 buildings.
3. Mixed makes its first hire between weeks 3 and 6.
4. Prices within 10% of the suggestion beat both 60% and 140%.
5. Fewer than 20% of mixed games end in game over.

If one fails, change numbers in `config/` first. Changing a rule needs Daniel's approval.

## 15. Decisions confirmed at approval

1. The player travels by road and cannot teleport; only workers can.
2. Weekend work halves speed and stars but not accuracy.
3. "Incansável" workers avoid all weekend penalties.
4. The game addresses the player as "tu".
5. The working title is "Condomínio".

## 16. Risks

- **Economy:** nothing has been simulated yet, and travel is the least certain part. Package 7 may change many numbers.
- **Art:** the town's charm depends on the building parts. Package 5 should show one finished street before building the rest.
- **Overload:** absurd chaos must stay readable. Alerts and severity icons need checking in the 200-building sample.
