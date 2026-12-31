// The JSON contract shared by the web UI and the iOS app.

export type MediaType = "movie" | "tv";

export interface Season {
  seasonNumber: number;
  name: string;
  episodeCount: number;
  year: number | null;
  posterPath: string | null;
  seen: boolean;
}

export interface Title {
  /** `${mediaType}-${tmdbId}`, e.g. "movie-11" or "tv-655". */
  id: string;
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  overview: string;
  tagline: string;
  posterPath: string | null;
  backdropPath: string | null;
  releaseDate: string | null;
  year: number | null;
  /** Minutes. Movie length, or a typical episode length for TV. */
  runtime: number | null;
  /** US rating such as "PG" or "TV-PG". */
  rating: string | null;
  genres: string[];
  holiday: boolean;
  /** Movies: crossed off. TV: true once every season is crossed off. */
  seen: boolean;
  seenAt: string | null;
  addedAt: string;
  seriesId: string | null;
  /** TV only; empty for movies. Specials (season 0) are left out. */
  seasons: Season[];
}

export interface Series {
  id: string;
  name: string;
  /** Set when the series mirrors a TMDB collection, so missing parts can be offered. */
  tmdbCollectionId: number | null;
}

export interface Library {
  titles: Title[];
  series: Series[];
}

export interface SearchResult {
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  year: number | null;
  overview: string;
  posterPath: string | null;
  inLibrary: boolean;
}

export interface SeriesDetail {
  series: Series;
  /** Parts of the TMDB collection that are not on the list yet. */
  missing: SearchResult[];
}

export interface AddTitleRequest {
  tmdbId: number;
  mediaType: MediaType;
  seen?: boolean;
  holiday?: boolean;
  /** Also add every other movie in this movie's TMDB collection. */
  wholeSeries?: boolean;
}

export interface UpdateTitleRequest {
  seen?: boolean;
  holiday?: boolean;
  /** Move into an existing series, or pass null to take it out of its series. */
  seriesId?: string | null;
  /** Move into a series with this name, creating it if needed. */
  seriesName?: string;
}

/** Served without sign-in at /api/config so clients know how to sign in. */
export interface PublicConfig {
  /** "firebase" when hosted; "dev" when the server runs locally without sign-in. */
  authMode: "firebase" | "dev";
  apiKey: string;
  tenantId: string;
}
