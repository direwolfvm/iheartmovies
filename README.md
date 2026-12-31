# I ♥ Movies

A family list of movies and TV shows: what we have seen, and what we want to see next.
Built for two young movie fans, so it is bright, big-buttoned and fun to cross things off.

- **`web/`** — the web app and the API (Next.js, TypeScript, SQLite).
- **`ios/`** — the native iPhone/iPad app (SwiftUI). It talks to the same API.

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

The first time, load the family's starting list (safe to run again; it only loads once):

```bash
npm run seed
```

The starting list is `web/seed/seed.json`.

| Setting | What it is |
|---|---|
| `TMDB_READ_TOKEN` | TMDB "API Read Access Token". Server-only; the browser and the iOS app never see it. |
| `PORT` | Local port, `8710` by default. |
| `DATA_DIR` | Folder for the SQLite file `iheartmovies.db`. Defaults to `web/data`. |

Checks: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.

## Run the iOS app

Open `ios/IHeartMovies.xcodeproj` in Xcode and run it on a simulator while the web app is running.
The app reads and writes through the web app's API; the server address is in the app's settings
(default `http://127.0.0.1:8710`, which the simulator can reach).

## API

Everything the two apps do goes through these routes. Every change returns the whole library, so
clients just replace what they have. Shapes are in `web/lib/types.ts`.

| Route | Does |
|---|---|
| `GET /api/health` | `{ "ok": true }` |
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

Not deployed yet. Today it runs on the Mac only, bound to `127.0.0.1`, with no sign-in, so the
iOS app works in the simulator but not on a phone away from the Mac.

To put it on real phones it needs, in this order: a hosted home (Cloud Run), a hosted data store in
place of the local SQLite file (`web/lib/store.ts` is the only file that touches the database),
and sign-in so only the family can reach it. Health URL once live: `/api/health`.
