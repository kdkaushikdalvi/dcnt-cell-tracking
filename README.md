# Belding QA code Info

A React + TypeScript app backed by a local JSON file through `json-server`. User registrations and production form submissions are stored in `db.json` on this computer.

After login the app opens the Cell Entry page, which lists every saved cell. New entries are added through a modal form (cell — typed or scanned from a QR code / barcode — chemistry, cell type, make and an optional helper). The testing person is taken from the logged-in user and the date and time are recorded automatically.

The `/registration` route provides a local registration form for name, employee code, and password. Sign in at `/login`; the app redirects to login until a session is established. Passwords are stored as SHA-256 digests in the JSON database, and the browser session uses local storage. This demo does not provide production authentication.

## Run locally

Install dependencies, then start the frontend and JSON API together:

```sh
npm install
npm run dev
```

Open the Vite URL printed in the terminal (usually `http://localhost:5173`). The API runs at `http://localhost:3001`. To run either process separately, use `npm run dev:static` and `npm run server` in two terminals.

## Build

```sh
npm run build
```

The API URL can be changed with `VITE_API_URL` (defaults to `http://localhost:3001`).

## Deploy (Render)

`npm start` runs `server.js`, which serves the built app and the JSON API (under `/api`) on one port. `render.yaml` describes a free Render web service for it: in Render, choose **New → Blueprint**, pick this GitHub repository, and apply. Each push to `main` redeploys.

The deployed app keeps its own database in `deploy-db.json`, which starts empty (register a user first). On Render's free plan that file is wiped on every redeploy or restart; attach a persistent disk and point `DB_FILE` at it to keep data.
