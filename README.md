# neon-glide

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/khoragee/neon-glide/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/khoragee/neon-glide/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**Neon Glide** is a neon, geometric rhythm flight game for the desktop browser. You fly a delta-wing glider
through a glowing river canyon where rings, gates and hazards are laid out on a 124 BPM beat the game
synthesises live with Web Audio. Tap Space on the beat inside a ring for a PERFECT and a speed burst, but you
are flying a real aircraft: throttle, lift and stall, fuel and hull damage all matter, and every sortie ends with
a scored landing on a lit runway.

![cover](screenshots/01-cover.jpg)

## Missions

1. **Pulse Run**: 20 rings placed on the beat through the canyon, then land at North Field.
2. **Canyon Courier**: carry cargo through the narrow gorge to Far Point on a thin tank; amber rings refuel you.
3. **Storm Gate**: rotating gates and spinning hazard blocks in a lightning storm; walls tear the hull; land it anyway.

Landings are scored on vertical speed, alignment and touchdown point. Results grade S / A / B / C.

## Controls

| Key | Action |
| --- | --- |
| W / S or mouse Y | pitch (W dives) |
| A / D or mouse X | roll |
| Q / E | yaw |
| Shift / Ctrl | throttle up / down |
| Space or click | boost (on the beat inside a ring = PERFECT) |
| R | restart at the last checkpoint |
| P / Esc | pause |

## Run it

```sh
cd game && python3 -m http.server 8080   # or any static file server, then open http://localhost:8080
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # hand-in: copies game/ and screenshots/, writes dossier.json
node tools/takeScreenshots.mjs   # re-render the four screenshots (?shot=1..4) with Playwright
```

Everything is plain static files under `game/` (WebGL2 + Canvas 2D + Web Audio, no library, no network).

## Layout

| File | Job |
| --- | --- |
| `game/src/main.js` | boot, fixed-step game loop, scene drawing |
| `game/src/renderer.js` | WebGL2 renderer: flat-shaded neon meshes, glow points, sky, bloom |
| `game/src/flightModel.js` | lift from angle of attack, stall, drag, thrust, fuel burn, damage |
| `game/src/flightSession.js` | mission rules, beat boosts, collisions, checkpoints, landing |
| `game/src/aircraft.js` | glider mesh, nav lights, engine trail |
| `game/src/terrain.js` | height field, carved canyon, sea, runway pads, towns |
| `game/src/canyonPath.js` | the canyon's centre line |
| `game/src/rings.js` | rings, gates, hazards, pass/miss detection |
| `game/src/runway.js` | runways, approach lights, glide slope, touchdown scoring |
| `game/src/missions.js` | the three missions and grading |
| `game/src/beatClock.js` | tempo and beat timing |
| `game/src/audioSynth.js` | generated music and sound effects |
| `game/src/chaseCamera.js` | smooth chase camera |
| `game/src/hud.js` | ALT, SPD, HDG, heading tape, attitude, bars, beat meter, landing display |
| `game/src/crashFx.js` | debris shards and crash messages |
| `game/src/screens.js` | title, pause, crash and results screens |
| `game/src/shotScenes.js` | fixed scenes for the screenshots |

MIT licensed.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
