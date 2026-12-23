# Belding QA code Info

A React + TypeScript app backed by a local JSON file through `json-server`. User registrations and production form submissions are stored in `db.json` on this computer.

After login the app opens the Cell Entry page, which lists every saved cell. New entries are added through a modal form (cell â€” typed or scanned from a QR code / barcode â€” chemistry, cell type, make and an optional helper). The testing person is taken from the logged-in user and the date and time are recorded automatically.

The `/registration` route provides a local registration form for name, employee code, and password. Sign in at `/login`; the app redirects to login until a session is established. Passwords are stored as SHA-256 digests in the JSON database, and the browser session uses local storage. This demo does not provide production authentication.

## Run locally

Install dependencies, then start the frontend and JSON API together:

```sh
npm install
npm run dev
```

Open the Vite URL printed in the terminal (`https://localhost:5174`; accept the self-signed certificate warning). The API runs at `http://localhost:3001`. To run either process separately, use `npm run dev:static` and `npm run server` in two terminals.

## Use Firebase

When Firebase settings are present, the app uses Cloud Firestore for app data, Firebase Authentication for employee-code/password sign-in, and Firebase Analytics for page views. Without the settings, local development stays on the JSON database and preview login.

1. In the Firebase console, open the `dcnt-cell-tracking` project and create a **Cloud Firestore** database.
2. Under **Authentication → Sign-in method**, enable **Email/Password**.
3. Under **Firestore Database → Rules**, publish the rules in `firestore.rules`.
4. Copy `.env.example` to `.env.local`; it contains the web app config you supplied. The Firebase web config is public client configuration, not a service-account key.
5. Restart `npm run dev`. For production, set the same `VITE_FIREBASE_*` variables on the host and rebuild.

The login screen still asks for an employee code. Firebase Auth maps it to an internal email address (`<employee-code>@dcnt-cell-tracking.firebaseapp.com`); employees do not need to enter that address. New Firebase accounts must be registered again because local password hashes cannot be migrated into Firebase Authentication. Existing cell, group, and route data can be copied with `npm run firebase:import` after adding `FIREBASE_IMPORT_EMPLOYEE_CODE` and `FIREBASE_IMPORT_PASSWORD` to `.env.local` for a registered Firebase account. This import skips the old local users. The wireless scanner can submit scans without a phone login, while only signed-in desktop users can read the scan inbox.
## Build

```sh
npm run build
```

The API URL can be changed with `VITE_API_URL` (defaults to `http://localhost:3001`).

## Use an iPhone as a wireless barcode scanner

1. Build and start the combined app server on the PC: `npm run build`, then `npm start`.
2. On the PC, open the app at `http://localhost:3000`, sign in, and open **New Cell Entry**. Keep that form open; it listens for scans.
3. On the iPhone, join the same Wi-Fi network and open `https://<your-secure-app-address>/wireless-scanner`.
4. Tap **Start scanning** and allow camera access. A scanned value fills the Cell field in the open PC form.

The PC's current Wi-Fi address shown in the supplied screenshot is `192.168.0.212`. For a local network URL, the path would be `http://192.168.0.212:3000/wireless-scanner`, but iPhone Safari requires a secure HTTPS page to grant camera access. Use an HTTPS address that points to this app (for example, a trusted local HTTPS setup or an HTTPS tunnel). Both devices must be able to reach the same running app server. The scan inbox is held in memory and is cleared when the server restarts.

## Deploy (Render)

`npm start` runs `server.js`, which serves the built app and the JSON API (under `/api`) on one port. `render.yaml` describes a free Render web service for it: in Render, choose **New â†’ Blueprint**, pick this GitHub repository, and apply. Each push to `main` redeploys.

The deployed app keeps its own database in `deploy-db.json`, which starts empty (register a user first). On Render's free plan that file is wiped on every redeploy or restart; attach a persistent disk and point `DB_FILE` at it to keep data.