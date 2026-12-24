# Handoff: where Condo stands

Condo is a browser game about running a condominium company in a clay-looking Portuguese town. The [README](../../README.md)
says how to run, play and check it.

## State

The MVP is finished: every package of the [plan](../superpowers/plans/2026-12-23-condo-mvp.md) is built, reviewed and merged.

- **Engine, windows, map, saves, tutorial:** complete. A final review compared the whole game with the
  [spec](../superpowers/specs/2026-12-23-condo-mvp-design.md).
- **Balance:** all five conditions of the spec pass, by changing numbers only. What changed and why: [balance.md](../balance.md).
- **Speed:** measured without a graphics card only: [performance.md](../performance.md).

Not in the MVP: sound, and everything the spec lists as "later". Shops cannot be closed or sold.

## What waits for the owner

1. **The look of the town.** Run `npm run dev` and open `/src/town/view/dev/street.html`. No more art until there is an opinion.
   An idea to consider: fewer, bigger windows, and softer tall blocks.
2. **A playtest on a Mac:** the first building without help, how the map feels with a trackpad and a mouse, and the
   frame rate on a real graphics card, with `node src/town/view/dev/measure.ts --gpu`. The target is 60 a second.
3. **A licence.** The repository is public and has none for the game. The build already carries the notices of the font and
   the libraries in it, in `licences.txt`.
4. **Questions about the rules.** The game works as it is, and each answer would be a small change:
   - Dismissing everybody just before Sunday ends avoids their wages, and raises the price of the company. In one example it was
     worth 5,725 € instead of 985 €. Pay the days worked?
   - Whoever knows the owners wins every meeting, so a building can be neglected for ever. Should a meeting get
     harder each time, or cost reputation?
   - The first two weeks are quiet: no task is open about two thirds of the time. No set of numbers cured it, so there is a
     fast-forward. Is that enough?
   - Late in the game money piles up, with little left to buy.
   - Selling a company wipes out its debt.

## Going on with it

- [ledger.md](ledger.md) is the log of the work. Lines that start with `Ruling` are decisions made where the spec was silent,
  each with its reason and what it costs to undo. Search it before changing a rule.
- [Notes for every worker](../superpowers/plans/2026-12-24-worker-notes.md) hold the working rules and how the parts of the
  engine share the work.
- Balance numbers live in `src/config/balance.ts` only, and what the player reads in `src/copy/` only.
- After changing a number, run `npm run sim:full` and write the result into the balance record.
- The repository is public: no secrets, personal details or reference images in it.
