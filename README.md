# Aurora Fjord Kart GP

A complete night kart racer in plain canvas 2D — no libraries, no network,
synthesized WebAudio sound. Eight karts race five laps of a lantern-lit fjord
circuit under the northern lights.

You start 5th on the grid. Fight forward with item boxes (turbo star, aurora
shield, banana peel, frost nova), coin lines that raise your top speed, drift
mini-boosts (blue, then orange super mini-turbo) through the hairpins,
slipstream tows behind rivals and glowing aurora boost pads on the racing
line. Boosting streams speed lines past the camera, every kart throws a
headlight cone and coloured underglow on the snow, floating callouts mark
mini-turbos and pad boosts, and a flashing WRONG WAY warning catches you
if you spin round and charge back into traffic. Live
standings, a minimap, lap timing and a podium finish round out the race.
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
