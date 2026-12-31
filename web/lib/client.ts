// Browser-side calls to our own API.

import type {
  AddTitleRequest,
  Library,
  SearchResult,
  SeriesDetail,
  UpdateTitleRequest,
} from "./types";

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
    cache: "no-store",
  });
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message = (data as { error?: string } | null)?.error;
    throw new Error(message || `Request failed (${res.status})`);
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
  renameSeries: (id: string, name: string) =>
    call<Library>(`/api/series/${encodeURIComponent(id)}`, json("PATCH", { name })),
};

export const posterUrl = (path: string | null, size: "w185" | "w342" = "w185") =>
  path ? `https://image.tmdb.org/t/p/${size}${path}` : null;
export const backdropUrl = (path: string | null) => (path ? `https://image.tmdb.org/t/p/w780${path}` : null);
