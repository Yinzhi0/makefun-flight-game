# Ember Coast Courier

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/Yinzhi0/makefun-flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/Yinzhi0/makefun-flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

A small original flight game for make.fun's "best flight game" bounty. You are the evening courier over the Ember Coast: thread eight harbour rings above the sea, chequered fields, a winding river and the harbour town, then bring the aircraft home to runway 36 before fuel or light runs out.

## Play

Serve `game/` with any static HTTP server and open `game/index.html` in desktop Chrome. No network requests, no build step, no libraries — plain Canvas 2D with a software-projected heightfield coast (sea, shore, fields, river, town, snow ridge), a chase and a cockpit camera, lit instruments, and WebAudio-synthesised engine, ring and stall sounds.

- **Mouse** banks and pitches; **wheel** works the throttle
- **A/D or ←/→** bank, **W/S or ↑/↓** climb and descend
- **Shift/Ctrl** throttle, **Space** air brake
- **G** gear, **F** flaps, **C** camera, **P** pause, **R** restart, **M** sound, **H** help
- Three sorties: the ring courier run, a low-level run for double ring points, and a dusk delivery on short fuel

Throttle and turn discipline matter: climb bleeds speed, slow flight stalls, gear and flaps change the landing, and the touchdown is judged — greased runway landing, belly landing, field landing, ditching or crash.

## Hand in

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/` to `MAKEFUN_OUTPUT_DIR` (default `/output`) and writes `dossier.json` via the vendored kit library:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

SPDX-License-Identifier: MIT
