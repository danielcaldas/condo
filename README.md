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
It saves by itself in the browser. To start from nothing, delete the site's data in the browser.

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

The browser test needs Playwright's Chromium once: `npx playwright install chromium`.

## Read about it

- [Design spec](docs/superpowers/specs/2026-12-23-condo-mvp-design.md)
- [Implementation plan](docs/superpowers/plans/2026-12-23-condo-mvp.md)
- [Shared contracts](docs/superpowers/plans/2026-12-23-condo-mvp-contracts.md)

Code and docs are in English. Everything the player sees is in European Portuguese, in `src/copy/pt-PT/`.
