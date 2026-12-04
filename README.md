# AIRBALL

A fast, physical 1v1 arcade basketball game for the browser. Pick a legend, break ankles, throw it down, and fill the Air Meter.

Built with plain HTML, CSS and JavaScript on a canvas stage. No game engine, no frameworks.

## Play

- **1V1 Local** — two players on one keyboard.
- **1V CPU** — four difficulty levels: Easy, Medium, Hard and Legend.
- **10 legends** — each with real SPD, SHT, DNK, DEF and HDL ratings.
- **4 quarters + overtime** — baskets count, the clock runs, and the buzzer is live.
- **Air Meter** — score, defend and steal to charge it. Fill it to catch fire.

## Controls

| Action | Player 1 | Player 2 |
| --- | --- | --- |
| Move | `A` / `D` | `←` / `→` |
| Jump | `W` | `↑` |
| Action | `F` | `L` |

**Action does everything:**

- **With the ball:** shoot, or dunk when you are close enough to the rim.
- **Without the ball on the ground:** snatch at the ball for a steal.
- **Without the ball in the air:** contest the shot and block — including dunks.

**Scoring:** 2 points inside the arc, 3 points beyond it.

**Air Meter:** fills from scoring, stops and steals. A full bar gives a temporary FIRE boost while the game clock runs.

## CPU difficulties

| Level | What to expect |
| --- | --- |
| **Easy** | Open shots, loose-ball effort, forgiving defence. |
| **Medium** | Pull-up jumpers, help defence, punishes lazy dribbles. |
| **Hard** | Tight closeouts, rim protection, aggressive on-ball steals. |
| **Legend** | Reads your tendencies live, adapts its spacing, attacks every genuine steal chance, and never takes a bad shot. |

The CPU follows the exact same rules as a human. There are no hidden shooting boosts, no extra ball protection, no extra speed and no stat advantages. Difficulty only changes how well the AI reads the play and makes decisions.

## Run locally

```bash
npm install
npm run dev
```

Open the URL printed by Vite (usually `http://localhost:8080`).

### Windows PowerShell

If script execution is disabled, use:

```powershell
npm.cmd install
npm.cmd run dev
```

## Build

```bash
npm run build
```

The production build is written to `dist/`.

## Project structure

```text
index.html          screens, HUD and modal shell
css/main.css        base layout, HUD, modals
css/theme.css       court themes, cards, difficulty picker
js/engine.js        match simulation, physics, AI and Air Meter
js/render.js        canvas renderer and overlays
js/ui.js            screen flow, roster, HUD and input
js/players.js       roster cards and portraits
js/stadiums.js      court themes and previews
js/audio.js         sound effects and crowd audio
js/main.js          boot and stage scaling
```

## Notes

- Built for a 1600×900 stage and scaled to fit the browser window.
- Uses the browser's Canvas and Web Audio APIs.
- Unofficial fan project. Stylized athlete likenesses are not affiliated with or endorsed by the NBA, its teams, or the players.
