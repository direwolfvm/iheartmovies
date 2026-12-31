// The list itself and every rule for changing it. Pure functions over plain data:
// no database and no network, so the same rules run on Firestore, on a local file and in tests.

import type { TmdbDetails } from "./tmdb";
import type { Library, Series, Title } from "./types";

export interface StoredSeason {
  seasonNumber: number;
  name: string;
  episodeCount: number;
  airDate: string | null;
  posterPath: string | null;
  seen: boolean;
  seenAt: string | null;
}

export interface StoredTitle {
  id: string;
  tmdbId: number;
  mediaType: "movie" | "tv";
  title: string;
  overview: string;
  tagline: string;
  posterPath: string | null;
  backdropPath: string | null;
  releaseDate: string | null;
  runtime: number | null;
  rating: string | null;
  genres: string[];
  tmdbCollectionId: number | null;
  holiday: boolean;
  /** Movies only. A show's "seen" is worked out from its seasons. */
  seen: boolean;
  seenAt: string | null;
  addedAt: string;
  seriesId: string | null;
  seasons: StoredSeason[];
}

export interface StoredSeries {
  id: string;
  name: string;
  tmdbCollectionId: number | null;
  createdAt: string;
}

export interface State {
  titles: Record<string, StoredTitle>;
  series: Record<string, StoredSeries>;
  meta: Record<string, string>;
}

export const emptyState = (): State => ({ titles: {}, series: {}, meta: {} });

export class NotFoundError extends Error {}

const now = () => new Date().toISOString();
const yearOf = (date: string | null) => (date && /^\d{4}/.test(date) ? Number(date.slice(0, 4)) : null);
const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, "en", { sensitivity: "base" });

export function titleId(mediaType: string, tmdbId: number): string {
  return `${mediaType}-${tmdbId}`;
}

export function titleIds(state: State): Set<string> {
  return new Set(Object.keys(state.titles));
}

function toTitle(t: StoredTitle): Title {
  const hasSeasons = t.seasons.length > 0;
  const seen = hasSeasons ? t.seasons.every((s) => s.seen) : t.seen;
  const seenAt = hasSeasons
    ? seen
      ? (t.seasons.map((s) => s.seenAt ?? "").sort().at(-1) || null)
      : null
    : t.seenAt;
  return {
    id: t.id,
    tmdbId: t.tmdbId,
    mediaType: t.mediaType,
    title: t.title,
    overview: t.overview,
    tagline: t.tagline,
    posterPath: t.posterPath,
    backdropPath: t.backdropPath,
    releaseDate: t.releaseDate,
    year: yearOf(t.releaseDate),
    runtime: t.runtime,
    rating: t.rating,
    genres: t.genres,
    holiday: t.holiday,
    seen,
    seenAt,
    addedAt: t.addedAt,
    seriesId: t.seriesId,
    seasons: t.seasons.map((s) => ({
      seasonNumber: s.seasonNumber,
      name: s.name,
      episodeCount: s.episodeCount,
      year: yearOf(s.airDate),
      posterPath: s.posterPath,
      seen: s.seen,
    })),
  };
}

const toSeries = (s: StoredSeries): Series => ({ id: s.id, name: s.name, tmdbCollectionId: s.tmdbCollectionId });

/** The shape the apps receive. */
export function toLibrary(state: State): Library {
  return {
    titles: Object.values(state.titles)
      .map(toTitle)
      .sort((a, b) => a.title.localeCompare(b.title, "en", { sensitivity: "base" })),
    series: Object.values(state.series).map(toSeries).sort(byName),
  };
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
export function ensureSeries(state: State, spec: { name: string; tmdbCollectionId?: number | null }): string {
  const name = spec.name.trim();
  if (!name) throw new Error("A series needs a name");
  const all = Object.values(state.series);
  if (spec.tmdbCollectionId != null) {
    const byCollection = all.find((s) => s.tmdbCollectionId === spec.tmdbCollectionId);
    if (byCollection) return byCollection.id;
  }
  const sameName = all.find((s) => s.name.toLowerCase() === name.toLowerCase());
  if (sameName) {
    if (spec.tmdbCollectionId != null && sameName.tmdbCollectionId == null) {
      sameName.tmdbCollectionId = spec.tmdbCollectionId;
    }
    return sameName.id;
  }
  let id = spec.tmdbCollectionId != null ? `col-${spec.tmdbCollectionId}` : `ser-${slug(name)}`;
  while (state.series[id]) id += "-2";
  state.series[id] = { id, name, tmdbCollectionId: spec.tmdbCollectionId ?? null, createdAt: now() };
  return id;
}

/** The series a new movie should join: wherever its TMDB collection-mates already live. */
export function seriesForCollection(state: State, collection: { id: number; name: string }): string {
  const mate = Object.values(state.titles).find((t) => t.tmdbCollectionId === collection.id && t.seriesId);
  if (mate?.seriesId) return mate.seriesId;
  return ensureSeries(state, { name: tidySeriesName(collection.name), tmdbCollectionId: collection.id });
}

export interface InsertOptions {
  seen?: boolean;
  holiday?: boolean;
  /** undefined: follow the TMDB collection. null: no series. string: that series. */
  seriesId?: string | null;
}

/** Adds a title. Returns false, changing nothing, when it is already on the list. */
export function insertTitle(state: State, d: TmdbDetails, opts: InsertOptions = {}): boolean {
  const id = titleId(d.mediaType, d.tmdbId);
  if (state.titles[id]) return false;
  const stamp = now();
  const seen = opts.seen === true;
  const seriesId =
    opts.seriesId !== undefined ? opts.seriesId : d.collection ? seriesForCollection(state, d.collection) : null;
  state.titles[id] = {
    id,
    tmdbId: d.tmdbId,
    mediaType: d.mediaType,
    title: d.title,
    overview: d.overview,
    tagline: d.tagline,
    posterPath: d.posterPath,
    backdropPath: d.backdropPath,
    releaseDate: d.releaseDate,
    runtime: d.runtime,
    rating: d.rating,
    genres: d.genres,
    tmdbCollectionId: d.collection?.id ?? null,
    holiday: opts.holiday === true,
    seen,
    seenAt: seen ? stamp : null,
    addedAt: stamp,
    seriesId,
    seasons: d.seasons.map((s) => ({
      seasonNumber: s.seasonNumber,
      name: s.name,
      episodeCount: s.episodeCount,
      airDate: s.airDate,
      posterPath: s.posterPath,
      seen,
      seenAt: seen ? stamp : null,
    })),
  };
  return true;
}

function requireTitle(state: State, id: string): StoredTitle {
  const title = state.titles[id];
  if (!title) throw new NotFoundError(`No title ${id}`);
  return title;
}

function pruneEmptySeries(state: State): void {
  const used = new Set(Object.values(state.titles).map((t) => t.seriesId));
  for (const id of Object.keys(state.series)) if (!used.has(id)) delete state.series[id];
}

export interface TitlePatch {
  seen?: boolean;
  holiday?: boolean;
  seriesId?: string | null;
}

export function updateTitle(state: State, id: string, patch: TitlePatch): void {
  const title = requireTitle(state, id);
  const stamp = now();
  if (patch.seen !== undefined) {
    title.seen = patch.seen;
    title.seenAt = patch.seen ? stamp : null;
    // Crossing off a show crosses off every season, but keeps earlier season dates.
    for (const s of title.seasons) {
      s.seenAt = patch.seen ? (s.seenAt ?? stamp) : null;
      s.seen = patch.seen;
    }
  }
  if (patch.holiday !== undefined) title.holiday = patch.holiday;
  if (patch.seriesId !== undefined) {
    if (patch.seriesId !== null && !state.series[patch.seriesId]) {
      throw new NotFoundError(`No series ${patch.seriesId}`);
    }
    title.seriesId = patch.seriesId;
    pruneEmptySeries(state);
  }
}

export function setSeasonSeen(state: State, id: string, seasonNumber: number, seen: boolean): void {
  const season = requireTitle(state, id).seasons.find((s) => s.seasonNumber === seasonNumber);
  if (!season) throw new NotFoundError(`No season ${seasonNumber} on ${id}`);
  season.seen = seen;
  season.seenAt = seen ? now() : null;
}

export function removeTitle(state: State, id: string): void {
  requireTitle(state, id);
  delete state.titles[id];
  pruneEmptySeries(state);
}

export function getSeries(state: State, id: string): Series {
  const series = state.series[id];
  if (!series) throw new NotFoundError(`No series ${id}`);
  return toSeries(series);
}

export function renameSeries(state: State, id: string, name: string): void {
  const clean = name.trim();
  if (!clean) throw new Error("A series needs a name");
  const series = state.series[id];
  if (!series) throw new NotFoundError(`No series ${id}`);
  series.name = clean;
}
