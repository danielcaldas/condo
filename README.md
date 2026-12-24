# Condo

A browser game about running a condominium management company in an endless Portuguese town.

You start with one shop, one building and a neighbour with opinions. Pay the bills, clean the stairs, fix what breaks,
send proposals for more buildings, and hire people before the owners lose their patience.

**Status:** the game runs and can be played, with a tutorial, a map and saves. Balance and final checks are still to come.

## Play it

You need [Node.js](https://nodejs.org) 22.22.2 or newer in version 22, or 24.15 or newer.

```sh
npm install
npm run dev
```

Then open the address it prints. The game is made for a computer screen of at least 1280 by 720, with a mouse or only the keyboard.
A smaller window or a larger zoom still works, with less of the town in view.
It saves by itself in the browser. To start with a new company, open Finanças in the game and choose «Começar de novo».

While developing, two addresses help. Neither works in the published game:

- `/?seed=7` starts new companies in the same town each time. A saved game still comes first.
- `/?sample=busy` opens a sample game (`early`, `busy` or `huge`) without touching your save.

## Check it

| Command | What it does |
| --- | --- |
| `npm run verify` | Types, all unit tests, and no Portuguese outside `src/copy/` |
| `npm test` | Only the unit tests |
| `npm run test:e2e` | Builds the game and plays the first building in a real browser, with a save and a reload. About half a minute |
| `npm run build` | Checks types and texts, then writes the game to `dist/` |
| `npx vite preview` | Serves what `npm run build` wrote |
| `npm run art` | Draws the clay pictures of the town again, after a change in `tools/clay/`. Add `-- --page people` or `-- --page trouble` for the others. Without a graphics card this can take most of an hour |

The browser test needs Playwright's Chromium once: `npx playwright install chromium`. So does `npm run art`, except on a Mac, where
it uses the Chrome that is installed. The variable `CHROMIUM` names another browser for both.

`dist/` works in any folder of a site. Its `licences.txt` holds the licences of the font and the libraries in the build and has to stay with it.

## Read about it

- [Design spec](docs/superpowers/specs/2026-12-23-condo-mvp-design.md)
- [Implementation plan](docs/superpowers/plans/2026-12-23-condo-mvp.md)
- [Shared contracts](docs/superpowers/plans/2026-12-23-condo-mvp-contracts.md)

Code and docs are in English. Everything the player sees is in European Portuguese, in `src/copy/pt-PT/`.
