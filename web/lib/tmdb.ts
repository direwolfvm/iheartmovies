// Thin server-side client for The Movie Database. The token never reaches the browser.

import type { MediaType } from "./types";

const BASE = "https://api.themoviedb.org/3";

export class TmdbError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function tmdb<T>(path: string, params: Record<string, string> = {}, revalidate = 3600): Promise<T> {
  const token = process.env.TMDB_READ_TOKEN;
  if (!token) throw new TmdbError("TMDB_READ_TOKEN is not set", 500);
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    next: { revalidate },
  });
  if (!res.ok) {
    throw new TmdbError(`TMDB answered ${res.status} for ${path}`, res.status === 404 ? 404 : 502);
  }
  return (await res.json()) as T;
}

export interface TmdbDetails {
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  overview: string;
  tagline: string;
  posterPath: string | null;
  backdropPath: string | null;
  releaseDate: string | null;
  runtime: number | null;
  rating: string | null;
  genres: string[];
  collection: { id: number; name: string } | null;
  seasons: {
    seasonNumber: number;
    name: string;
    episodeCount: number;
    airDate: string | null;
    posterPath: string | null;
  }[];
}

interface RawMovie {
  id: number;
  title: string;
  overview?: string;
  tagline?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string;
  runtime?: number | null;
  genres?: { name: string }[];
  belongs_to_collection?: { id: number; name: string } | null;
  release_dates?: {
    results: { iso_3166_1: string; release_dates: { certification: string; type: number }[] }[];
  };
}

interface RawTv {
  id: number;
  name: string;
  overview?: string;
  tagline?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  first_air_date?: string;
  episode_run_time?: number[];
  genres?: { name: string }[];
  content_ratings?: { results: { iso_3166_1: string; rating: string }[] };
  seasons?: {
    season_number: number;
    name: string;
    episode_count: number;
    air_date?: string | null;
    poster_path?: string | null;
  }[];
}

function usMovieRating(raw: RawMovie): string | null {
  const us = raw.release_dates?.results.find((r) => r.iso_3166_1 === "US");
  if (!us) return null;
  // Prefer the theatrical release (type 3), then anything that carries a rating.
  const sorted = [...us.release_dates].sort((a, b) => Number(b.type === 3) - Number(a.type === 3));
  return sorted.find((d) => d.certification)?.certification ?? null;
}

export async function movieDetails(id: number): Promise<TmdbDetails> {
  const raw = await tmdb<RawMovie>(`/movie/${id}`, { append_to_response: "release_dates" });
  return {
    tmdbId: raw.id,
    mediaType: "movie",
    title: raw.title,
    overview: raw.overview ?? "",
    tagline: raw.tagline ?? "",
    posterPath: raw.poster_path ?? null,
    backdropPath: raw.backdrop_path ?? null,
    releaseDate: raw.release_date || null,
    runtime: raw.runtime || null,
    rating: usMovieRating(raw),
    genres: (raw.genres ?? []).map((g) => g.name),
    collection: raw.belongs_to_collection
      ? { id: raw.belongs_to_collection.id, name: raw.belongs_to_collection.name }
      : null,
    seasons: [],
  };
}

export async function tvDetails(id: number): Promise<TmdbDetails> {
  const raw = await tmdb<RawTv>(`/tv/${id}`, { append_to_response: "content_ratings" });
  return {
    tmdbId: raw.id,
    mediaType: "tv",
    title: raw.name,
    overview: raw.overview ?? "",
    tagline: raw.tagline ?? "",
    posterPath: raw.poster_path ?? null,
    backdropPath: raw.backdrop_path ?? null,
    releaseDate: raw.first_air_date || null,
    runtime: raw.episode_run_time?.[0] ?? null,
    rating: raw.content_ratings?.results.find((r) => r.iso_3166_1 === "US")?.rating || null,
    genres: (raw.genres ?? []).map((g) => g.name),
    collection: null,
    // Season 0 is "Specials"; seasons with no episodes have not aired.
    seasons: (raw.seasons ?? [])
      .filter((s) => s.season_number > 0 && s.episode_count > 0)
      .sort((a, b) => a.season_number - b.season_number)
      .map((s) => ({
        seasonNumber: s.season_number,
        name: s.name,
        episodeCount: s.episode_count,
        airDate: s.air_date || null,
        posterPath: s.poster_path ?? null,
      })),
  };
}

export function details(mediaType: MediaType, id: number): Promise<TmdbDetails> {
  return mediaType === "movie" ? movieDetails(id) : tvDetails(id);
}

export interface TmdbSummary {
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  releaseDate: string | null;
  overview: string;
  posterPath: string | null;
}

interface RawMulti {
  id: number;
  media_type?: string;
  title?: string;
  name?: string;
  release_date?: string;
  first_air_date?: string;
  overview?: string;
  poster_path?: string | null;
  popularity?: number;
}

function summary(raw: RawMulti, mediaType: MediaType): TmdbSummary {
  return {
    tmdbId: raw.id,
    mediaType,
    title: (mediaType === "movie" ? raw.title : raw.name) ?? "Untitled",
    releaseDate: (mediaType === "movie" ? raw.release_date : raw.first_air_date) || null,
    overview: raw.overview ?? "",
    posterPath: raw.poster_path ?? null,
  };
}

export async function search(query: string): Promise<TmdbSummary[]> {
  const data = await tmdb<{ results: RawMulti[] }>(
    "/search/multi",
    { query, include_adult: "false", language: "en-US", page: "1" },
    300,
  );
  return data.results
    .filter((r) => r.media_type === "movie" || r.media_type === "tv")
    .map((r) => summary(r, r.media_type as MediaType));
}

export async function collection(id: number): Promise<{ id: number; name: string; parts: TmdbSummary[] }> {
  const data = await tmdb<{ id: number; name: string; parts: RawMulti[] }>(`/collection/${id}`);
  return {
    id: data.id,
    name: data.name,
    parts: data.parts
      .map((p) => summary(p, "movie"))
      // Unreleased, undated entries sort last.
      .sort((a, b) => (a.releaseDate ?? "9999").localeCompare(b.releaseDate ?? "9999")),
  };
}
