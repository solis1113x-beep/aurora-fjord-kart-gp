# Aurora Fjord Kart GP

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/solis1113x-beep/aurora-fjord-kart-gp/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/solis1113x-beep/aurora-fjord-kart-gp/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

A complete night kart racer in plain canvas 2D — no libraries, no network,
synthesized WebAudio sound. Eight karts race five laps of a lantern-lit fjord
circuit under the northern lights.

You start 5th on the grid. Fight forward with item boxes (turbo star, aurora
shield, banana peel, frost nova), coin lines that raise your top speed, drift
mini-boosts (blue, then orange super mini-turbo) through the hairpins,
slipstream tows behind rivals and glowing aurora boost pads on the racing
line. Tap the throttle in the green on the countdown rev meter for a
rocket start (hold it too long and you wheelspin). Boosting streams speed
lines past the camera, every kart throws a headlight cone and coloured
underglow on the snow, front wheels visibly turn with your steering, and
floating callouts mark drift tiers as they charge, pad boosts and every
place you gain or lose. A flashing WRONG WAY warning catches you if you
spin round and charge back into traffic. The HUD adds lap dots, a
whole-race progress bar with every kart on it, live standings, a minimap
and lap timing; a podium finish rounds out the race. The menu shows
tonight's grid, the item guide and your kart in its chosen colour, under
layered aurora curtains reflected in the fjord and the frozen pond.
Three rival difficulties and six kart colours on the menu.

## Play

Open `game/index.html` in a desktop browser, or serve it:

    node serve.ts        # then open http://localhost:8080

- **WASD / arrow keys** — drive
- **Shift** — drift (release for a mini-boost)
- **Space / E / right-click** — use item
- **Hold mouse** — steer toward the pointer
- **P** pause · **R** restart · **M** mute

## Layout

- `game/` — the playable game (`index.html` + ES modules in `game/src/`)
  - `src/track.js` — circuit geometry and the pre-rendered fjord island
  - `src/main.js` — race simulation, AI rivals, items, HUD, menus
  - `src/audio.js` — synthesized engine and effects
- `screenshots/` — real renders staged with `?shot=grid|race|drift|finish`
- `main.ts` — hands the game and screenshots in with a dossier
  (`vendor/makefun-game.ts`, copied from the competition kit unchanged)
