# Speed of the map

Measured on the `huge` sample: 26 districts, 200 buildings, 100 workers, hundreds of open tasks, with
people, vehicles, trouble and signs, in a view of 1280 x 720.

    node src/town/view/dev/measure.ts                about two minutes
    node src/town/view/dev/measure.ts --minutes 5    and watches the memory for that long
    node src/town/view/dev/measure.ts --gpu          a visible browser on the real graphics card

It drives `src/town/view/dev/speed.html`, which draws the real map and counts the draw calls. To try it by
hand, run `npm run dev`, open that page and call `await speed.run('town')` in the console.

## Numbers

Linux container with 4 shared cores and WebGL in software, 24 December 2026. Other work ran at the same
time (load 5 to 10), and the same code gave up to twice these times when the load was higher, so compare
only large differences. *Before* is commit f42a585: a still town, without people, trouble or signs. *After*
has all of them. A cell is milliseconds of script in one frame, median / 95th percentile, then draw calls.

| Zoom | Camera | Before | After |
|---|---|---|---|
| Whole town | still | 0.1 / 0.2, 0 | 5.1 / 12.4, 509 |
| Whole town | zooming | 7.3 / 17.9, 632 | 6.9 / 15.2, 475 |
| District | still | 0.1 / 0.2, 0 | 4.3 / 10.2, 180 |
| District | panning | 2.0 / 7.9, 153 | 4.9 / 14.1, 177 |
| Street | still | 0.1 / 0.2, 0 | 3.1 / 7.8, 74 |
| Street | panning | 1.7 / 5.5, 58 | 3.1 / 8.4, 61 |

- **A still camera used to cost nothing** because nothing moved. Now people and vehicles do.
- **Whole town**: around the target of 6 ms in a frame that is drawn, a little over it in some runs and while
  zooming. From that far the map draws the
  steps of people at most 20 times a second, so at 60 frames a second two in three frames draw nothing.
  Here a frame takes longer than that pause, so the table shows drawn frames only.
- **First picture** of the huge town, after the art is loaded: 3.0 s before, 0.4 s after. What is in view is
  built first. The rest follows in spare time, some 160 frames that cost about 20 ms each here.
- **Memory**, after collecting garbage: 261.4 MB at first and 262.2 MB after 5 minutes of panning and
  zooming, 0.1 MB of that in the last 3. The still town took 255 MB.
- The slowest single frames (up to 166 ms here) were garbage collection where we looked into them.

## What keeps it fast

- Chunks, people, effects and signs outside the view are skipped.
- Effects move 12 times a second, and the state is read for them 10 times a second. Below zoom 0.13 there
  are no effects, only signs, and those keep still.
- With a still camera and nobody moving, as in a pause, nothing is drawn at all.

## What will limit a real graphics card

Not measured: this machine has none, so the frame rate on the owner's Mac is still to be checked with
`--gpu`. The target is 60 frames a second. What we expect to matter, in this order:

1. **Draw calls when the whole town is in view.** Each row of the town is one, so that people can pass
   between rows, and so is each block of ground. Most of the script time goes into sending them.
2. **Pixels painted several times.** Lawn, ground, shadows, trees and buildings are transparent images on
   top of each other, and a Retina screen has four times the pixels. If this is the limit, lower
   the resolution of the map before removing things.
3. **Texture memory.** The three atlas pages stay loaded; they are small and shared by everything.
