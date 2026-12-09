# RePlate

React 19 + Vite front end. Everything below runs from this `RePlate/` folder.

## Prerequisites

- Node.js 20.19 or newer (22.12+ for `npm test`, because Vitest 5 requires it).
- npm, which ships with Node.

## Getting started

```bash
npm install     # `npm ci` for an exact, lockfile-based install
npm run dev     # http://localhost:5173
```

- `npm run dev` - dev server on port 5173 with HMR.
- `npm run build` - production bundle in `dist/`.
- `npm run preview` - serves the built bundle.
- `npm test` - Vitest unit suite.
- `npm run lint` - ESLint over the whole folder.
- `npm run test:e2e` - Playwright under the Firebase emulators (needs Java and a
  local Chrome install).

No `.env` file is needed to run the app: `src/firebase.js` carries the team
project's public web config, and the maps fall back to a built-in public token.

## VS Code

Open this `RePlate/` folder (opening the repo root also works; run ESLint from
this folder). ESLint reads `eslint.config.js` (flat config), so the ESLint
extension lints `.js`/`.jsx` with no workspace settings. That is why no
`.vscode/` folder is checked in - add your own `extensions.json` or
`launch.json` if you want shared defaults.

## Maps

Maps use Mapbox GL. `src/domain/mapboxConfig.js` holds a public `pk.` token, so
the app works with no setup. To use your own, copy `.env.example` to `.env.local`
and set `VITE_MAPBOX_MAP_KEY`. The same token signs the basemap and the
Directions requests, so it has to allow the origin you serve from (for example
`http://localhost:5173`).

## Firestore rules tests

`tests/firestore.rules.test.js` checks `firestore.rules` and is excluded from
`npm test` by `test.exclude` in `vite.config.js`, because it needs Java and the
Firestore emulator on port 8080. To run it, drop `"tests/**"` from that
`test.exclude` list and run:

```bash
npx firebase emulators:exec --only firestore --project demo-replate "npx vitest run"
```

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript
with type-aware lint rules enabled. Check out the
[TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts)
for information on how to integrate TypeScript and
[`typescript-eslint`](https://typescript-eslint.io) in your project.
