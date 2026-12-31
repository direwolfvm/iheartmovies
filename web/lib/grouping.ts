// Pure list-shaping rules, shared in spirit with the iOS app.

import type { Library, Series, Title } from "./types";

export type StatusFilter = "towatch" | "seen" | "all";
export type KindFilter = "all" | "movie" | "tv" | "holiday";

export type ListEntry =
  | { kind: "title"; key: string; name: string; title: Title; series: Series | null }
  | {
      kind: "series";
      key: string;
      name: string;
      series: Series;
      /** Members that pass the current filters, in release order. */
      members: Title[];
      /** Counts across the whole series, whatever the filters say. */
      seenCount: number;
      total: number;
    };

export const ACCENTS = ["sky", "coral", "mint", "grape", "tangerine", "bubblegum", "sunshine"] as const;
export type Accent = (typeof ACCENTS)[number];

/** A stable colour for a series, so Star Wars is always the same colour. */
export function accentFor(id: string): Accent {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return ACCENTS[hash % ACCENTS.length]!;
}

export function sortName(name: string): string {
  return name
    .toLowerCase()
    .replace(/^(the|a|an)\s+/, "")
    .trim();
}

const byRelease = (a: Title, b: Title) =>
  (a.releaseDate ?? "9999").localeCompare(b.releaseDate ?? "9999") || a.title.localeCompare(b.title);

function passes(t: Title, status: StatusFilter, kind: KindFilter, keep?: ReadonlySet<string>): boolean {
  // `keep` holds rows that were just toggled, so they do not vanish mid-celebration.
  if (!keep?.has(t.id)) {
    if (status === "towatch" && t.seen) return false;
    if (status === "seen" && !t.seen) return false;
  }
  if (kind === "holiday") return t.holiday;
  if (kind !== "all" && t.mediaType !== kind) return false;
  return true;
}

export function buildList(
  lib: Library,
  status: StatusFilter,
  kind: KindFilter,
  keep?: ReadonlySet<string>,
): ListEntry[] {
  const seriesById = new Map(lib.series.map((s) => [s.id, s]));
  const membersBySeries = new Map<string, Title[]>();
  for (const t of lib.titles) {
    if (!t.seriesId || !seriesById.has(t.seriesId)) continue;
    const list = membersBySeries.get(t.seriesId) ?? [];
    list.push(t);
    membersBySeries.set(t.seriesId, list);
  }
  // Only a series with two or more things on the list is drawn as a group.
  const isGroup = (id: string | null) => id != null && (membersBySeries.get(id)?.length ?? 0) >= 2;

  const entries: ListEntry[] = [];
  for (const t of lib.titles) {
    if (isGroup(t.seriesId) || !passes(t, status, kind, keep)) continue;
    const series = t.seriesId ? (seriesById.get(t.seriesId) ?? null) : null;
    entries.push({ kind: "title", key: t.id, name: t.title, title: t, series });
  }
  for (const [id, all] of membersBySeries) {
    if (all.length < 2) continue;
    const members = all.filter((t) => passes(t, status, kind, keep)).sort(byRelease);
    if (members.length === 0) continue;
    const series = seriesById.get(id)!;
    entries.push({
      kind: "series",
      key: id,
      name: series.name,
      series,
      members,
      seenCount: all.filter((t) => t.seen).length,
      total: all.length,
    });
  }
  return entries.sort((a, b) => sortName(a.name).localeCompare(sortName(b.name)));
}

export function stats(lib: Library): { seen: number; toWatch: number } {
  const seen = lib.titles.filter((t) => t.seen).length;
  return { seen, toWatch: lib.titles.length - seen };
}

export function formatRuntime(minutes: number | null): string | null {
  if (!minutes) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
}

/** Applies a "seen" change locally, the same way the server will. */
export function withSeen(lib: Library, id: string, seen: boolean): Library {
  return {
    ...lib,
    titles: lib.titles.map((t) =>
      t.id === id ? { ...t, seen, seasons: t.seasons.map((s) => ({ ...s, seen })) } : t,
    ),
  };
}

export function withSeasonSeen(lib: Library, id: string, seasonNumber: number, seen: boolean): Library {
  return {
    ...lib,
    titles: lib.titles.map((t) => {
      if (t.id !== id) return t;
      const seasons = t.seasons.map((s) => (s.seasonNumber === seasonNumber ? { ...s, seen } : s));
      return { ...t, seasons, seen: seasons.length > 0 && seasons.every((s) => s.seen) };
    }),
  };
}
