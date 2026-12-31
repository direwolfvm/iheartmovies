# I ♥ Movies

A family list of movies and TV shows: what we have seen, and what we want to see next.
Built for two young movie fans, so it is bright, big-buttoned and fun to cross things off.

- **`web/`** — the web app and the API (Next.js, TypeScript). Hosted on Cloud Run with the list in
  Firestore; on the Mac the list is a JSON file.
- **`iheartmovies/`** — the native iPhone/iPad app (SwiftUI, Xcode project `iheartmovies.xcodeproj`).
  It talks to the same API.

Live at <https://movies.jordaneccl.es>. Only family members on the list can sign in.

Details, artwork and search come from [TMDB](https://www.themoviedb.org/).
This product uses the TMDB API but is not endorsed or certified by TMDB.

## What it does

- **Search and add.** Type a name, pick the match from TMDB, and add it as "Want to see" or "Seen it".
- **Cross things off.** One big round button per movie. Crossed-off titles move to the Seen tab.
- **TV shows by season.** Each show is one row with a numbered bubble per season. A show counts as
  seen once every season is crossed off. Specials are left out.
- **Series.** Movies that belong together (Star Wars, the MCU, The Muppets) are drawn as one coloured
  group with a progress bar. A movie joins its TMDB collection automatically; you can also move a
  title into any series, or start a new one, from its detail view. A series can mix movies and shows.
- **Holiday favorites.** A switch on each title, and a Holiday filter.

## Run it on the Mac

Needs Node 22.13 or newer.

```bash
cd web
cp .env.example .env.local   # then fill in TMDB_READ_TOKEN
npm install
npm run dev                  # http://127.0.0.1:8710
```

`npm run dev` runs with no sign-in and keeps the list in a file, so it needs no Google account.
Both shortcuts are refused on Cloud Run. The first time, load the family's starting list with the
"Load our starting list" button, or (safe to run again; it only loads once):

```bash
npm run seed
```

The starting list is `web/seed/seed.json`.

| Setting | What it is |
|---|---|
| `TMDB_READ_TOKEN` | TMDB "API Read Access Token". Server-only; the browser and the iOS app never see it. |
| `PORT` | Local port, `8710` by default. |
| `DATA_DIR` | Folder for the local list file `library.json`. Defaults to `web/data`. |
| `AUTH_MODE=dev`, `STORE=file` | Set by `npm run dev`: no sign-in, list in a file. Local only. |

Checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.

## Run the iOS app

Open `iheartmovies/iheartmovies.xcodeproj` in Xcode and run it (iOS 17 or later; bundle id
`com.herbertindustries.iheartmovies`). It uses the live server by default and asks
you to sign in. To use a server on the Mac instead, change the address in the app's settings to
`http://127.0.0.1:8710` (the simulator can reach it); a local server needs no sign-in.

## Sign-in and who can use it

The hosted app has its own sign-in (email and password, in an Identity Platform tenant used by
nothing else). An account only works when both are true:

1. the email address is verified (a link is emailed when the account is created), and
2. the email is on the members list, which lives in the database, not in this repository.

```bash
cd web
npm run member -- add someone@example.com
npm run member -- list
npm run member -- remove someone@example.com
```

These use your `gcloud auth application-default login` credentials. Add the email first, then have
the person choose "Create an account" in the app. The API checks the sign-in token and the
members list on every request; removing someone takes effect within a minute.

## API

Everything the two apps do goes through these routes. Every change returns the whole library, so
clients just replace what they have. Shapes are in `web/lib/types.ts`. When hosted, every route
except the first two needs `Authorization: Bearer <ID token>` from a signed-in member
(401 without one, 403 for an unverified email or a non-member).

| Route | Does |
|---|---|
| `GET /api/health` | `{ "ok": true }` |
| `GET /api/config` | Public sign-in settings: `{ authMode, apiKey, tenantId }` |
| `GET /api/library` | All titles (with seasons) and series |
| `GET /api/search?q=` | TMDB search, flagged with what is already on the list |
| `POST /api/titles` | Add `{ tmdbId, mediaType, seen?, holiday?, wholeSeries? }` |
| `PATCH /api/titles/{id}` | Change `{ seen?, holiday?, seriesId?, seriesName? }` |
| `DELETE /api/titles/{id}` | Remove from the list |
| `PATCH /api/titles/{id}/seasons/{n}` | `{ seen }` for one season |
| `GET /api/series/{id}` | The series plus parts of its TMDB collection not yet on the list |
| `PATCH /api/series/{id}` | Rename `{ name }` |
| `POST /api/seed` | Load the starting list once |

## Deploy

Live target: Cloud Run service `iheartmovies`, project `permitting-ai-helper`, region `us-east4`.

```bash
cd web
gcloud builds submit --config cloudbuild.yaml --project permitting-ai-helper
```

Health URL: <https://movies.jordaneccl.es/api/health> (or, bypassing the custom domain,
<https://iheartmovies-650621702399.us-east4.run.app/api/health>)

| What | Where |
|---|---|
| Address | `movies.jordaneccl.es`: a Cloud Run domain mapping to the service, and a `CNAME` for `movies` to `ghs.googlehosted.com.` at DreamHost. Google issues and renews the certificate. |
| Image | Artifact Registry `cloud-run-source-deploy/iheartmovies`, tagged with the build id |
| Runs as | `iheartmovies-runtime` (no key file). It can use the `iheartmovies` database, read this app's sign-in tenant and read one secret, nothing else. |
| The list | Firestore database `iheartmovies`: `titles/{id}`, `series/{id}`, `meta/state`, `members/{email}` |
| `TMDB_READ_TOKEN` | Secret Manager `IHEARTMOVIES_TMDB_READ_TOKEN` (source: `TMDB_READ_TOKEN` in `~/Github-local/_shared/personal.env`) |
| `GOOGLE_CLOUD_PROJECT`, `FIRESTORE_DATABASE`, `FIREBASE_TENANT_ID`, `FIREBASE_API_KEY` | `web/deploy-env.yaml` (public values; the client key only works for the sign-in APIs) |

`web/scripts/provision.py` created all of this. Without `--apply` it only reports what exists; it
is safe to rerun. Firestore rules deny all direct client access (`web/firestore.rules`);
everything goes through the API.

### Deploying from GitHub

`.github/workflows/deploy.yml` is ready but manual-only until the keyless setup exists (see
`rosemont-club/docs/CI-CD.md` for the pattern):

1. Create `iheartmovies-deployer@permitting-ai-helper.iam.gserviceaccount.com` with the same roles
   as `rosemont-deployer`.
2. Add `direwolfvm/iheartmovies` to the attribute condition of the `github-oidc` Workload Identity
   provider (read the list and write it back with this repository appended; the flag replaces the
   whole list), and let this repository impersonate the deployer.
3. Create a `production` environment in the GitHub repository limited to `main`.
4. Add `push: branches: [main]` to the workflow trigger.

## Known limits

- Search results are not filtered by age rating, so a grown-up should do the adding.
- The iOS app cannot move a title between series; the web app can.
- Accounts are created by each person, but only emails on the members list get in.
