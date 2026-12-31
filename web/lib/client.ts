// Browser-side calls to our own API.

import { SignInError, authHeader } from "./session";
import type {
  AddTitleRequest,
  Library,
  SearchResult,
  SeriesDetail,
  UpdateTitleRequest,
} from "./types";

/** A failed API call. `status` is 401 when sign-in is needed and 403 when the account is not allowed. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let auth: Record<string, string>;
  try {
    auth = await authHeader();
  } catch (err) {
    if (err instanceof SignInError) throw new ApiError(err.message, 401);
    throw err;
  }
  const res = await fetch(path, {
    ...init,
    headers: { ...auth, ...(init?.body ? { "Content-Type": "application/json" } : {}) },
    cache: "no-store",
  });
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message = (data as { error?: string } | null)?.error;
    throw new ApiError(message || `Request failed (${res.status})`, res.status);
  }
  return data as T;
}

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

export const api = {
  library: () => call<Library>("/api/library"),
  search: (q: string, signal?: AbortSignal) =>
    call<{ results: SearchResult[] }>(`/api/search?q=${encodeURIComponent(q)}`, { signal }),
  add: (req: AddTitleRequest) => call<Library>("/api/titles", json("POST", req)),
  update: (id: string, req: UpdateTitleRequest) =>
    call<Library>(`/api/titles/${encodeURIComponent(id)}`, json("PATCH", req)),
  remove: (id: string) => call<Library>(`/api/titles/${encodeURIComponent(id)}`, { method: "DELETE" }),
  season: (id: string, n: number, seen: boolean) =>
    call<Library>(`/api/titles/${encodeURIComponent(id)}/seasons/${n}`, json("PATCH", { seen })),
  series: (id: string) => call<SeriesDetail>(`/api/series/${encodeURIComponent(id)}`),
  seed: () => call<{ seeded: boolean; added: number }>("/api/seed", { method: "POST" }),
  renameSeries: (id: string, name: string) =>
    call<Library>(`/api/series/${encodeURIComponent(id)}`, json("PATCH", { name })),
};

export const posterUrl = (path: string | null, size: "w185" | "w342" = "w185") =>
  path ? `https://image.tmdb.org/t/p/${size}${path}` : null;
export const backdropUrl = (path: string | null) => (path ? `https://image.tmdb.org/t/p/w780${path}` : null);
