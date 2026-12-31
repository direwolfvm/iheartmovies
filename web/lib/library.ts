// The app's operations: each one combines TMDB lookups with the stored list.
// TMDB is always called before `mutate`, because a change may be retried.

import seedData from "@/seed/seed.json";
import * as model from "./model";
import { persistence } from "./persistence";
import * as tmdb from "./tmdb";
import type {
  AddTitleRequest,
  Library,
  MediaType,
  SearchResult,
  SeriesDetail,
  UpdateTitleRequest,
} from "./types";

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
    inLibrary: inLibrary.has(model.titleId(s.mediaType, s.tmdbId)),
  }));
}

/** Runs a change and answers with the whole list as it stands afterwards. */
async function change(fn: (draft: model.State) => void): Promise<Library> {
  return persistence().mutate((draft) => {
    fn(draft);
    return model.toLibrary(draft);
  });
}

export async function getLibrary(): Promise<Library> {
  return model.toLibrary(await persistence().read());
}

export async function searchTmdb(query: string): Promise<SearchResult[]> {
  const q = query.trim();
  if (!q) return [];
  const [found, state] = await Promise.all([tmdb.search(q), persistence().read()]);
  return toResults(found, model.titleIds(state));
}

export async function addTitle(req: AddTitleRequest): Promise<Library> {
  const first = await tmdb.details(req.mediaType, req.tmdbId);
  const all = [first];

  if (req.wholeSeries && first.collection) {
    const today = new Date().toISOString().slice(0, 10);
    const have = model.titleIds(await persistence().read());
    const parts = (await tmdb.collection(first.collection.id)).parts.filter(
      (p) =>
        p.tmdbId !== first.tmdbId &&
        p.releaseDate &&
        p.releaseDate <= today &&
        !have.has(model.titleId("movie", p.tmdbId)),
    );
    all.push(...(await mapLimit(parts, 4, (p) => tmdb.movieDetails(p.tmdbId))));
  }

  return change((draft) => {
    for (const d of all) model.insertTitle(draft, d, { seen: req.seen, holiday: req.holiday });
  });
}

export function updateTitle(id: string, req: UpdateTitleRequest): Promise<Library> {
  return change((draft) => {
    const seriesId = req.seriesName !== undefined ? model.ensureSeries(draft, { name: req.seriesName }) : req.seriesId;
    model.updateTitle(draft, id, { seen: req.seen, holiday: req.holiday, seriesId });
  });
}

export function setSeasonSeen(id: string, seasonNumber: number, seen: boolean): Promise<Library> {
  return change((draft) => model.setSeasonSeen(draft, id, seasonNumber, seen));
}

export function removeTitle(id: string): Promise<Library> {
  return change((draft) => model.removeTitle(draft, id));
}

export function renameSeries(id: string, name: string): Promise<Library> {
  return change((draft) => model.renameSeries(draft, id, name));
}

export async function seriesDetail(id: string): Promise<SeriesDetail> {
  const state = await persistence().read();
  const series = model.getSeries(state, id);
  if (series.tmdbCollectionId == null) return { series, missing: [] };
  const parts = (await tmdb.collection(series.tmdbCollectionId)).parts.filter((p) => p.releaseDate);
  return { series, missing: toResults(parts, model.titleIds(state)).filter((p) => !p.inLibrary) };
}

interface SeedFile {
  series: { key: string; name: string; tmdbCollectionId?: number }[];
  titles: { tmdbId: number; mediaType: string; seen?: boolean; holiday?: boolean; series?: string }[];
}

/** Loads the family's starting list. Runs once; later calls change nothing unless forced. */
export async function seed(force = false): Promise<{ seeded: boolean; added: number }> {
  const before = await persistence().read();
  if (!force && before.meta.seededAt) return { seeded: false, added: 0 };

  const file = seedData as SeedFile;
  for (const entry of file.titles) {
    if (entry.series && !file.series.some((s) => s.key === entry.series)) {
      throw new Error(`Seed names an unknown series: ${entry.series}`);
    }
  }
  const have = model.titleIds(before);
  const todo = file.titles.filter((t) => !have.has(model.titleId(t.mediaType, t.tmdbId)));
  const fetched = await mapLimit(todo, 6, (t) => tmdb.details(t.mediaType as MediaType, t.tmdbId));

  return persistence().mutate((draft) => {
    // Someone else may have loaded it while we were fetching.
    if (!force && draft.meta.seededAt) return { seeded: false, added: 0 };
    let added = 0;
    fetched.forEach((d, i) => {
      const entry = todo[i]!;
      const spec = entry.series ? file.series.find((s) => s.key === entry.series) : undefined;
      const seriesId = spec
        ? model.ensureSeries(draft, { name: spec.name, tmdbCollectionId: spec.tmdbCollectionId })
        : undefined;
      if (model.insertTitle(draft, d, { seen: entry.seen, holiday: entry.holiday, seriesId })) added++;
    });
    draft.meta.seededAt = new Date().toISOString();
    return { seeded: true, added };
  });
}
