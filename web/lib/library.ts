// The app's operations: each one combines TMDB lookups with the local store.

import { join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import seedData from "@/seed/seed.json";
import * as store from "./store";
import * as tmdb from "./tmdb";
import type {
  AddTitleRequest,
  Library,
  MediaType,
  SearchResult,
  SeriesDetail,
  UpdateTitleRequest,
} from "./types";

const globalForDb = globalThis as unknown as { __ihmDb?: DatabaseSync };

export function db(): DatabaseSync {
  if (!globalForDb.__ihmDb) {
    const dir = process.env.DATA_DIR || join(process.cwd(), "data");
    globalForDb.__ihmDb = store.openDb(join(dir, "iheartmovies.db"));
  }
  return globalForDb.__ihmDb;
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i] as T);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

const yearOf = (date: string | null) => (date ? Number(date.slice(0, 4)) || null : null);

function toResults(items: tmdb.TmdbSummary[], inLibrary: Set<string>): SearchResult[] {
  return items.map((s) => ({
    tmdbId: s.tmdbId,
    mediaType: s.mediaType,
    title: s.title,
    year: yearOf(s.releaseDate),
    overview: s.overview,
    posterPath: s.posterPath,
    inLibrary: inLibrary.has(store.titleId(s.mediaType, s.tmdbId)),
  }));
}

export function getLibrary(): Library {
  return store.readLibrary(db());
}

export async function searchTmdb(query: string): Promise<SearchResult[]> {
  const q = query.trim();
  if (!q) return [];
  return toResults(await tmdb.search(q), store.titleIds(db()));
}

export async function addTitle(req: AddTitleRequest): Promise<Library> {
  const d = await tmdb.details(req.mediaType, req.tmdbId);
  store.insertTitle(db(), d, { seen: req.seen, holiday: req.holiday });

  if (req.wholeSeries && d.collection) {
    const today = new Date().toISOString().slice(0, 10);
    const have = store.titleIds(db());
    const parts = (await tmdb.collection(d.collection.id)).parts.filter(
      (p) => p.releaseDate && p.releaseDate <= today && !have.has(store.titleId("movie", p.tmdbId)),
    );
    const all = await mapLimit(parts, 4, (p) => tmdb.movieDetails(p.tmdbId));
    for (const part of all) store.insertTitle(db(), part, { seen: req.seen, holiday: req.holiday });
  }
  return getLibrary();
}

export function updateTitle(id: string, req: UpdateTitleRequest): Library {
  let seriesId = req.seriesId;
  if (req.seriesName !== undefined) seriesId = store.ensureSeries(db(), { name: req.seriesName });
  store.updateTitle(db(), id, { seen: req.seen, holiday: req.holiday, seriesId });
  return getLibrary();
}

export function setSeasonSeen(id: string, seasonNumber: number, seen: boolean): Library {
  store.setSeasonSeen(db(), id, seasonNumber, seen);
  return getLibrary();
}

export function removeTitle(id: string): Library {
  store.removeTitle(db(), id);
  return getLibrary();
}

export function renameSeries(id: string, name: string): Library {
  store.renameSeries(db(), id, name);
  return getLibrary();
}

export async function seriesDetail(id: string): Promise<SeriesDetail> {
  const series = store.getSeries(db(), id);
  if (series.tmdbCollectionId == null) return { series, missing: [] };
  const parts = (await tmdb.collection(series.tmdbCollectionId)).parts.filter((p) => p.releaseDate);
  return { series, missing: toResults(parts, store.titleIds(db())).filter((p) => !p.inLibrary) };
}

interface SeedFile {
  series: { key: string; name: string; tmdbCollectionId?: number }[];
  titles: { tmdbId: number; mediaType: string; seen?: boolean; holiday?: boolean; series?: string }[];
}

/** Loads the family's starting list. Runs once; later calls change nothing unless forced. */
export async function seed(force = false): Promise<{ seeded: boolean; added: number; library: Library }> {
  if (!force && store.getMeta(db(), "seeded_at")) return { seeded: false, added: 0, library: getLibrary() };
  const file = seedData as SeedFile;
  const have = store.titleIds(db());
  const todo = file.titles.filter((t) => !have.has(store.titleId(t.mediaType, t.tmdbId)));
  const fetched = await mapLimit(todo, 6, (t) => tmdb.details(t.mediaType as MediaType, t.tmdbId));

  let added = 0;
  fetched.forEach((d, i) => {
    const entry = todo[i]!;
    const spec = entry.series ? file.series.find((s) => s.key === entry.series) : undefined;
    if (entry.series && !spec) throw new Error(`Seed names an unknown series: ${entry.series}`);
    const seriesId = spec
      ? store.ensureSeries(db(), { name: spec.name, tmdbCollectionId: spec.tmdbCollectionId })
      : undefined;
    if (store.insertTitle(db(), d, { seen: entry.seen, holiday: entry.holiday, seriesId })) added++;
  });
  store.setMeta(db(), "seeded_at", new Date().toISOString());
  return { seeded: true, added, library: getLibrary() };
}
