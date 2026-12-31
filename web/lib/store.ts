// Everything that touches SQLite. No network calls here, so it can be tested with an
// in-memory database and swapped for another store (e.g. Firestore) when the app is hosted.

import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { TmdbDetails } from "./tmdb";
import type { Library, Season, Series, Title } from "./types";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS series (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  tmdb_collection_id INTEGER UNIQUE,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS titles (
  id TEXT PRIMARY KEY,
  tmdb_id INTEGER NOT NULL,
  media_type TEXT NOT NULL CHECK (media_type IN ('movie', 'tv')),
  title TEXT NOT NULL,
  overview TEXT NOT NULL DEFAULT '',
  tagline TEXT NOT NULL DEFAULT '',
  poster_path TEXT,
  backdrop_path TEXT,
  release_date TEXT,
  runtime INTEGER,
  rating TEXT,
  genres TEXT NOT NULL DEFAULT '[]',
  tmdb_collection_id INTEGER,
  holiday INTEGER NOT NULL DEFAULT 0,
  seen INTEGER NOT NULL DEFAULT 0,
  seen_at TEXT,
  added_at TEXT NOT NULL,
  series_id TEXT REFERENCES series(id) ON DELETE SET NULL
);
CREATE TABLE IF NOT EXISTS seasons (
  title_id TEXT NOT NULL REFERENCES titles(id) ON DELETE CASCADE,
  season_number INTEGER NOT NULL,
  name TEXT NOT NULL,
  episode_count INTEGER NOT NULL DEFAULT 0,
  air_date TEXT,
  poster_path TEXT,
  seen INTEGER NOT NULL DEFAULT 0,
  seen_at TEXT,
  PRIMARY KEY (title_id, season_number)
);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

export function openDb(path: string): DatabaseSync {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA foreign_keys = ON;");
  if (path !== ":memory:") db.exec("PRAGMA journal_mode = WAL;");
  db.exec(SCHEMA);
  return db;
}

export class NotFoundError extends Error {}

type Row = Record<string, string | number | null>;

function transaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

const now = () => new Date().toISOString();
const yearOf = (date: string | null) => (date && /^\d{4}/.test(date) ? Number(date.slice(0, 4)) : null);

export function titleId(mediaType: string, tmdbId: number): string {
  return `${mediaType}-${tmdbId}`;
}

export function readLibrary(db: DatabaseSync): Library {
  const seasonsByTitle = new Map<string, (Season & { seenAt: string | null })[]>();
  const seasonRows = db.prepare("SELECT * FROM seasons ORDER BY title_id, season_number").all() as Row[];
  for (const r of seasonRows) {
    const list = seasonsByTitle.get(r.title_id as string) ?? [];
    list.push({
      seasonNumber: r.season_number as number,
      name: r.name as string,
      episodeCount: r.episode_count as number,
      year: yearOf(r.air_date as string | null),
      posterPath: r.poster_path as string | null,
      seen: r.seen === 1,
      seenAt: r.seen_at as string | null,
    });
    seasonsByTitle.set(r.title_id as string, list);
  }

  const titles = (db.prepare("SELECT * FROM titles ORDER BY title COLLATE NOCASE").all() as Row[]).map(
    (r): Title => {
      const seasons = seasonsByTitle.get(r.id as string) ?? [];
      const hasSeasons = seasons.length > 0;
      const seen = hasSeasons ? seasons.every((s) => s.seen) : r.seen === 1;
      const seenAt = hasSeasons
        ? seen
          ? (seasons.map((s) => s.seenAt ?? "").sort().at(-1) || null)
          : null
        : (r.seen_at as string | null);
      return {
        id: r.id as string,
        tmdbId: r.tmdb_id as number,
        mediaType: r.media_type as Title["mediaType"],
        title: r.title as string,
        overview: r.overview as string,
        tagline: r.tagline as string,
        posterPath: r.poster_path as string | null,
        backdropPath: r.backdrop_path as string | null,
        releaseDate: r.release_date as string | null,
        year: yearOf(r.release_date as string | null),
        runtime: r.runtime as number | null,
        rating: r.rating as string | null,
        genres: JSON.parse(r.genres as string) as string[],
        holiday: r.holiday === 1,
        seen,
        seenAt,
        addedAt: r.added_at as string,
        seriesId: r.series_id as string | null,
        seasons: seasons.map(({ seenAt: _seenAt, ...s }) => s),
      };
    },
  );

  const series = (db.prepare("SELECT * FROM series ORDER BY name COLLATE NOCASE").all() as Row[]).map(
    (r): Series => ({
      id: r.id as string,
      name: r.name as string,
      tmdbCollectionId: r.tmdb_collection_id as number | null,
    }),
  );

  return { titles, series };
}

export function titleIds(db: DatabaseSync): Set<string> {
  return new Set((db.prepare("SELECT id FROM titles").all() as Row[]).map((r) => r.id as string));
}

function slug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "series"
  );
}

/** TMDB names collections "Star Wars Collection"; the family just says "Star Wars". */
export function tidySeriesName(name: string): string {
  return name.replace(/\s+collection$/i, "").trim() || name.trim();
}

/** Finds a series by TMDB collection, then by name, and creates it if neither exists. */
export function ensureSeries(
  db: DatabaseSync,
  spec: { name: string; tmdbCollectionId?: number | null },
): string {
  const name = spec.name.trim();
  if (!name) throw new Error("A series needs a name");
  if (spec.tmdbCollectionId != null) {
    const byCollection = db
      .prepare("SELECT id FROM series WHERE tmdb_collection_id = ?")
      .get(spec.tmdbCollectionId) as Row | undefined;
    if (byCollection) return byCollection.id as string;
  }
  const byName = db.prepare("SELECT id, tmdb_collection_id FROM series WHERE name = ? COLLATE NOCASE").get(name) as
    | Row
    | undefined;
  if (byName) {
    if (spec.tmdbCollectionId != null && byName.tmdb_collection_id == null) {
      db.prepare("UPDATE series SET tmdb_collection_id = ? WHERE id = ?").run(spec.tmdbCollectionId, byName.id as string);
    }
    return byName.id as string;
  }
  let id = spec.tmdbCollectionId != null ? `col-${spec.tmdbCollectionId}` : `ser-${slug(name)}`;
  while (db.prepare("SELECT 1 FROM series WHERE id = ?").get(id)) id += "-2";
  db.prepare("INSERT INTO series (id, name, tmdb_collection_id, created_at) VALUES (?, ?, ?, ?)").run(
    id,
    name,
    spec.tmdbCollectionId ?? null,
    now(),
  );
  return id;
}

/** The series a new movie should join: wherever its TMDB collection-mates already live. */
export function seriesForCollection(db: DatabaseSync, collection: { id: number; name: string }): string {
  const mate = db
    .prepare("SELECT series_id FROM titles WHERE tmdb_collection_id = ? AND series_id IS NOT NULL LIMIT 1")
    .get(collection.id) as Row | undefined;
  if (mate) return mate.series_id as string;
  return ensureSeries(db, { name: tidySeriesName(collection.name), tmdbCollectionId: collection.id });
}

export interface InsertOptions {
  seen?: boolean;
  holiday?: boolean;
  /** undefined: follow the TMDB collection. null: no series. string: that series. */
  seriesId?: string | null;
}

/** Adds a title. Returns false, changing nothing, when it is already on the list. */
export function insertTitle(db: DatabaseSync, d: TmdbDetails, opts: InsertOptions = {}): boolean {
  const id = titleId(d.mediaType, d.tmdbId);
  return transaction(db, () => {
    if (db.prepare("SELECT 1 FROM titles WHERE id = ?").get(id)) return false;
    const stamp = now();
    const seen = opts.seen === true;
    const seriesId =
      opts.seriesId !== undefined ? opts.seriesId : d.collection ? seriesForCollection(db, d.collection) : null;
    db.prepare(
      `INSERT INTO titles (id, tmdb_id, media_type, title, overview, tagline, poster_path, backdrop_path,
         release_date, runtime, rating, genres, tmdb_collection_id, holiday, seen, seen_at, added_at, series_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      d.tmdbId,
      d.mediaType,
      d.title,
      d.overview,
      d.tagline,
      d.posterPath,
      d.backdropPath,
      d.releaseDate,
      d.runtime,
      d.rating,
      JSON.stringify(d.genres),
      d.collection?.id ?? null,
      opts.holiday ? 1 : 0,
      seen ? 1 : 0,
      seen ? stamp : null,
      stamp,
      seriesId,
    );
    const addSeason = db.prepare(
      `INSERT INTO seasons (title_id, season_number, name, episode_count, air_date, poster_path, seen, seen_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const s of d.seasons) {
      addSeason.run(id, s.seasonNumber, s.name, s.episodeCount, s.airDate, s.posterPath, seen ? 1 : 0, seen ? stamp : null);
    }
    return true;
  });
}

function requireTitle(db: DatabaseSync, id: string): void {
  if (!db.prepare("SELECT 1 FROM titles WHERE id = ?").get(id)) throw new NotFoundError(`No title ${id}`);
}

function pruneEmptySeries(db: DatabaseSync): void {
  db.exec("DELETE FROM series WHERE id NOT IN (SELECT series_id FROM titles WHERE series_id IS NOT NULL)");
}

export interface TitlePatch {
  seen?: boolean;
  holiday?: boolean;
  seriesId?: string | null;
}

export function updateTitle(db: DatabaseSync, id: string, patch: TitlePatch): void {
  transaction(db, () => {
    requireTitle(db, id);
    const stamp = now();
    if (patch.seen !== undefined) {
      const seen = patch.seen ? 1 : 0;
      const at = patch.seen ? stamp : null;
      db.prepare("UPDATE titles SET seen = ?, seen_at = ? WHERE id = ?").run(seen, at, id);
      // Crossing off a show crosses off every season, but keeps earlier season dates.
      db.prepare(
        "UPDATE seasons SET seen = ?, seen_at = CASE WHEN ? = 1 THEN COALESCE(seen_at, ?) ELSE NULL END WHERE title_id = ?",
      ).run(seen, seen, at, id);
    }
    if (patch.holiday !== undefined) {
      db.prepare("UPDATE titles SET holiday = ? WHERE id = ?").run(patch.holiday ? 1 : 0, id);
    }
    if (patch.seriesId !== undefined) {
      if (patch.seriesId !== null && !db.prepare("SELECT 1 FROM series WHERE id = ?").get(patch.seriesId)) {
        throw new NotFoundError(`No series ${patch.seriesId}`);
      }
      db.prepare("UPDATE titles SET series_id = ? WHERE id = ?").run(patch.seriesId, id);
      pruneEmptySeries(db);
    }
  });
}

export function setSeasonSeen(db: DatabaseSync, id: string, seasonNumber: number, seen: boolean): void {
  transaction(db, () => {
    requireTitle(db, id);
    const result = db
      .prepare("UPDATE seasons SET seen = ?, seen_at = ? WHERE title_id = ? AND season_number = ?")
      .run(seen ? 1 : 0, seen ? now() : null, id, seasonNumber);
    if (result.changes === 0) throw new NotFoundError(`No season ${seasonNumber} on ${id}`);
  });
}

export function removeTitle(db: DatabaseSync, id: string): void {
  transaction(db, () => {
    requireTitle(db, id);
    db.prepare("DELETE FROM titles WHERE id = ?").run(id);
    pruneEmptySeries(db);
  });
}

export function getSeries(db: DatabaseSync, id: string): Series {
  const r = db.prepare("SELECT * FROM series WHERE id = ?").get(id) as Row | undefined;
  if (!r) throw new NotFoundError(`No series ${id}`);
  return { id: r.id as string, name: r.name as string, tmdbCollectionId: r.tmdb_collection_id as number | null };
}

export function renameSeries(db: DatabaseSync, id: string, name: string): void {
  const clean = name.trim();
  if (!clean) throw new Error("A series needs a name");
  const result = db.prepare("UPDATE series SET name = ? WHERE id = ?").run(clean, id);
  if (result.changes === 0) throw new NotFoundError(`No series ${id}`);
}

export function getMeta(db: DatabaseSync, key: string): string | null {
  const r = db.prepare("SELECT value FROM meta WHERE key = ?").get(key) as Row | undefined;
  return r ? (r.value as string) : null;
}

export function setMeta(db: DatabaseSync, key: string, value: string): void {
  db.prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(
    key,
    value,
  );
}
