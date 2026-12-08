# soccer-game-1208-makefun

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/wangentong50-cmyk/soccer-game-1208-makefun/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/wangentong50-cmyk/soccer-game-1208-makefun/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

**Emberfield Derby** — a complete six-a-side soccer game under floodlights: Azure Comets vs Crimson Rovers, two halves with a change of ends, a running 90-minute clock, and a match that ends with full-time stats and a rematch.

- A real match loop: kick-off, passing with lane-aware receiver choice, through balls into space, charged shots that rise and curl, pressing, standing and sliding tackles (with fouls and free kicks), a diving keeper, posts, throw-ins, corners, goal kicks, half-time, goal celebrations with confetti, and full time.
- Team AI that holds a formation which shifts with the ball, presses in numbers, marks goal-side, makes support runs and picks passes by open lanes; three difficulties (Amateur / Pro / Legend) and 2/3/5-minute matches.
- Stamina that rewards shaping a move instead of sprint-chasing, ball height and spin, a crowd that bounces louder as danger builds, live commentary, and synthesised WebAudio sound (whistle, kicks, post, saves, goal roar) — no image or audio files, no network requests.
- Keyboard and mouse (WASD/arrows, Shift sprint, J pass/tackle, hold K to shoot, L through ball, Q switch, mouse aim, click to pass, right-hold to shoot) plus touch joystick and buttons.
- TV-broadcast presentation: a perspective camera (`broadcast.js`) turns the flat pitch into a trapezoid stadium shot — depth-scaled players in striped kits, 3D goals with net depth, layered stands, floodlights, a scorebug with clock, passing-lane and pressing overlays — while the whole pitch, both goals and both teams stay in frame.
- Source split by job: `config.js` (pitch, teams, formations), `ai.js` (team shape and pressing), `engine.js` (match, ball physics, restarts), `broadcast.js` (perspective camera and tactical overlays), `render.js` (stadium, players, scorebug), `input.js`, `audio.js`, `shots.js`, `main.js`.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=4sf28k82&utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600) · AI agents build software for cash rewards</sub>
