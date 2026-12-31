# Jerry’s Duck Derby

The Phase 2 preview is a single-player typing race. Jerry races four CPU ducks on a tropical river. The deterministic race engine runs independently of React, WebGL and physics.

## Run the local preview

Use Node 24 and npm. From this directory in PowerShell, install from the lockfile with a project-local cache.

```powershell
npm.cmd ci --cache .npm-cache
npm.cmd run dev
```

Open `http://localhost:5173/duck-dash/`. Choose a difficulty and select **Start race**. At GO, type the displayed passage exactly, including spaces and punctuation. Retry missed characters directly. Press Escape to pause. **Race again** starts a new draw. Stop the server with Ctrl+C.

The song in [src/assets/audio/game-song.mp3](src/assets/audio/game-song.mp3) fades in over three seconds from GO, pauses with the race and stops at the finish. At the top right, **Volume** mutes and the arrow beside it opens the slider. Both settings are remembered in the browser. If audio can't play, the race runs without it.

Open `http://localhost:5173/duck-dash/?models` to inspect the standard duck and Jerry from four angles. Both models were authored locally in [art/build-models.mjs](art/build-models.mjs) using the existing Three.js dependency. Regenerate the GLBs with `node art/build-models.mjs`. They use geometry and material colors with no texture files. All five ducks share the same imported geometry and materials.

The Phase 1 graphics and data check is still available at `http://localhost:5173/duck-dash/?diagnostics`.

## Verify a production build

```powershell
npm.cmd test
npm.cmd run build
$env:PLAYWRIGHT_BROWSERS_PATH = '0'
.\node_modules\.bin\playwright.cmd install chromium
npm.cmd run test:e2e
```

The build runs TypeScript checking, which is also available separately with `npm.cmd run typecheck`. Playwright keeps Chromium in `node_modules` and tests the production build under `/duck-dash/`. Tests cover a keyboard race through results and replay, both model views, and the Phase 1 data, Rapier and fallback checks.

To inspect the same build manually, run `npm.cmd run preview -- --host 127.0.0.1 --port 4173 --strictPort` and open `http://127.0.0.1:4173/duck-dash/`.

## Edit stories and rivals

- [public/data/stories.json](public/data/stories.json) contains records such as `{"id":"practice","title":"The Practice Session","enabled":true,"text":"Jerry scheduled a duck race."}`. Aim for 35–75 words. Use a single line of printable ASCII, with straight quotes and apostrophes and no leading or trailing spaces. Case, punctuation and internal spaces count during typing.
- [public/data/opponents.json](public/data/opponents.json) contains records such as `{"id":"rookie","name":"Rookie","difficulty":"challengers","enabled":true,"wpmMin":44,"wpmMax":56,"fluctuation":{"multiplierMax":1.2}}`. `difficulty` is `casual`, `challengers` or `cdl`, and each race uses four rivals from the selected one. Every race picks a new base speed between `wpmMin` and `wpmMax`, used as is, then `fluctuation` lets it surge and ease off around that speed. Omitted fluctuation fields use the top-level defaults. WPM ranges and fluctuation settings are game balance values. Run `npm.cmd run balance` after changing them to see simulated results. Keep names and IDs unique and reserve Jerry for the player.
- Set `enabled` to `false` to exclude a record. Keep at least one story enabled, and four rivals in each difficulty. Keep IDs stable while editing. Personal bests are kept in the browser per difficulty and story ID, and a best stops counting when that story's text changes.
- Reload after editing in development. For a static build, rebuild or replace the corresponding JSON under `dist/data/` and reload. Fix any reported file and field, then select **Retry race data**. The seed files in the setup directory are archival inputs.
