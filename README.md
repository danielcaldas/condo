# Condo

A browser game about running a condominium management company in an endless Portuguese town.

You start with one shop, one building and a neighbour with opinions. Pay the bills, clean the stairs, fix what breaks,
send proposals for more buildings, and hire people before the owners lose their patience.

**Status:** the first version (MVP) is finished: everything from the first building to selling the company can be played,
with a tutorial, a map and saves. It has no sound, and it is not published anywhere yet: you run it on your own computer.
What still waits for a decision is in the [handoff notes](docs/handoff/README.md).

## Play it

You need [Node.js](https://nodejs.org) 22.22.2 or newer in version 22, or 24.15 or newer.

```sh
npm install
npm run dev
```

Then open the address it prints. The game is made for a computer screen of at least 1280 by 720, with a mouse or only the keyboard.
On such a screen the page can be enlarged up to 150 %: everything can still be read and used, but the windows show only a few lines at a time.
The game itself is in European Portuguese. It saves by itself in the browser. To start with a new company, open **Finanças** in the
game's computer and choose **Começar de novo**.

After 5 minutes without a sign of you the game pauses, and asks when you are back whether to go on doing that. The switch
in **Finanças** changes the answer.

### How it goes

1. Choose where your shop goes, close to the first building. Dona Amélia, who lives there, explains the rest as it comes up.
2. Tasks take your time, and so does the way to them. Paperwork is done at a shop, everything else at the building.
   Start one from the **Computador** or by clicking its building on the map.
3. What is late makes the owners angry. At 100 they call a meeting: go there in time and give each owner the answer they
   like to hear, or lose the building.
4. A day lasts 30 seconds, and money moves at the end of Sunday: fees come in, wages and rent go out.
5. Send proposals to get more buildings, hire people when you can no longer do it all, and from 5 buildings on you may sell
   the company and start another with the money.

| To | Do this |
| --- | --- |
| Move the map | Drag it, slide two fingers on a trackpad, or use the arrow keys |
| Zoom | Mouse wheel, pinch, or `+` and `-` |
| Use the windows | Click, or `Tab` and `Enter`; `Esc` closes one |
| Let a quiet moment go by faster | `A`, when nothing needs you |

### While developing

Two addresses help. Neither works in the published game:

- `/?seed=7` starts new companies in the same town each time. A saved game still comes first.
- `/?sample=busy` opens a sample game (`early`, `busy` or `huge`) without touching your save.

## Check it

| Command | What it does |
| --- | --- |
| `npm run verify` | Types, all unit tests, and no Portuguese outside `src/copy/` |
| `npm test` | Only the unit tests |
| `npm run test:e2e` | Builds the game and plays the first building in a real browser, with a save and a reload. Also looks at the screen in three sizes. About a minute |
| `npm run sim` | Lets bots play 20 games of 30 weeks for each way of running a company, and checks the balance. About a minute; `npm run sim:full` plays 200 |
| `npm run build` | Checks types and texts, then writes the game to `dist/` |
| `npx vite preview` | Serves what `npm run build` wrote |
| `npm run art` | Draws the clay pictures of the town again, after a change in `tools/clay/`. Add `-- --page people` or `-- --page trouble` for the others. Without a graphics card this can take most of an hour |

The browser test needs Playwright's Chromium once: `npx playwright install chromium`. So does `npm run art`, except on a Mac, where
it uses the Chrome that is installed. The variable `CHROMIUM` names another browser for both.

`dist/` works in any folder of a site. Its `licences.txt` holds the licences of the font and the libraries in the build and has to stay with it.

## Read about it

- [Design spec](docs/superpowers/specs/2026-12-23-condo-mvp-design.md): the rules of the game and why they are so
- [Balance record](docs/balance.md): the numbers that were tuned after the spec, and what that did
- [Shared contracts](docs/superpowers/plans/2026-12-23-condo-mvp-contracts.md): the types between engine, map and windows
- [Speed of the map](docs/performance.md)
- [Handoff notes](docs/handoff/README.md): where things stand, for whoever goes on with it
- [Implementation plan](docs/superpowers/plans/2026-12-23-condo-mvp.md), kept as it was written

| Folder | What is in it |
| --- | --- |
| `src/config/` | Every balance number |
| `src/rules/` | Formulas and rules that the engine, the windows and the bots share |
| `src/engine/` | The game itself: plain TypeScript, no browser, same seed and commands, same game |
| `src/town/` | The town generator, the roads and the map (PixiJS) |
| `src/ui/`, `src/app/` | The windows (React); start-up, clock, saves and tutorial |
| `sim/` | Bots that play whole games to check the balance |
| `tools/clay/` | Builds the pictures of the map |

Code and docs are in English. Everything the player sees is in European Portuguese, in `src/copy/pt-PT/`.
