"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, api } from "@/lib/client";
import {
  buildList,
  stats,
  withSeasonSeen,
  withSeen,
  type KindFilter,
  type StatusFilter,
} from "@/lib/grouping";
import type { Library, SearchResult, Series, Title } from "@/lib/types";
import { Brand } from "./Brand";
import { DetailDialog, SeriesDialog, type DetailActions } from "./dialogs";
import { SeriesGroup, TitleRow } from "./rows";
import { SearchPanel } from "./SearchPanel";

const STATUS_TABS: { id: StatusFilter; label: string }[] = [
  { id: "towatch", label: "To watch" },
  { id: "seen", label: "Seen" },
  { id: "all", label: "Everything" },
];

const KIND_CHIPS: { id: KindFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "movie", label: "Movies" },
  { id: "tv", label: "TV shows" },
  { id: "holiday", label: "Holiday" },
];

const EMPTY: Record<StatusFilter, string> = {
  towatch: "Nothing left to watch here. Search above to add something new!",
  seen: "Nothing crossed off here yet. Movie night soon?",
  all: "Nothing here yet. Search above to add your first one!",
};

/** How long a freshly crossed-off row stays put before it leaves the "To watch" list. */
const LINGER_MS = 1800;

export function App({
  email,
  onSignOut,
  onSessionEnded,
}: {
  /** The signed-in account, or null when the server runs locally without sign-in. */
  email: string | null;
  onSignOut(): void;
  onSessionEnded(): void;
}) {
  const [library, setLibraryState] = useState<Library | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [denied, setDenied] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [status, setStatus] = useState<StatusFilter>("towatch");
  const [kind, setKind] = useState<KindFilter>("all");
  const [query, setQuery] = useState("");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [seriesId, setSeriesId] = useState<string | null>(null);
  const [lingering, setLingering] = useState<ReadonlySet<string>>(new Set());
  const [toast, setToast] = useState<{ id: number; text: string; tone: "good" | "bad" } | null>(null);

  const libraryRef = useRef<Library | null>(null);
  const pending = useRef(0);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setLibrary = useCallback((lib: Library) => {
    libraryRef.current = lib;
    setLibraryState(lib);
  }, []);

  const say = useCallback((text: string, tone: "good" | "bad" = "good") => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), text, tone });
    toastTimer.current = setTimeout(() => setToast(null), 4000);
  }, []);

  const refresh = useCallback(async () => {
    if (pending.current > 0) return;
    try {
      const lib = await api.library();
      if (pending.current === 0) setLibrary(lib);
      setLoadFailed(false);
      setDenied(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return onSessionEnded();
      // Signed in, but not allowed: an unverified email, or not on the family's list.
      if (err instanceof ApiError && err.status === 403) return setDenied(err.message);
      if (!libraryRef.current) setLoadFailed(true);
    }
  }, [onSessionEnded, setLibrary]);

  // Stay in step with the other devices in the family.
  useEffect(() => {
    // The first load is a network fetch; state is only set once the answer arrives.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
    const onVisible = () => document.visibilityState === "visible" && void refresh();
    const timer = setInterval(onVisible, 30_000);
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  /** Shows the change at once, then lets the server confirm it (or puts things back). */
  const mutate = useCallback(
    async (optimistic: ((lib: Library) => Library) | null, request: () => Promise<Library>, failText: string) => {
      const before = libraryRef.current;
      if (optimistic && before) setLibrary(optimistic(before));
      pending.current++;
      try {
        const lib = await request();
        pending.current--;
        if (pending.current === 0) setLibrary(lib);
        return true;
      } catch (err) {
        pending.current--;
        if (before && pending.current === 0) setLibrary(before);
        if (err instanceof ApiError && err.status === 401) {
          onSessionEnded();
          return false;
        }
        say(failText, "bad");
        void refresh();
        return false;
      }
    },
    [onSessionEnded, refresh, say, setLibrary],
  );

  const linger = useCallback((id: string) => {
    setLingering((prev) => new Set(prev).add(id));
    setTimeout(() => {
      setLingering((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }, LINGER_MS);
  }, []);

  const actions: DetailActions = useMemo(
    () => ({
      setSeen(title, seen) {
        linger(title.id);
        if (seen) say(`Crossed off: ${title.title}!`);
        void mutate(
          (lib) => withSeen(lib, title.id, seen),
          () => api.update(title.id, { seen }),
          `Could not save ${title.title}. Try again?`,
        );
      },
      setSeasonSeen(title, seasonNumber, seen) {
        const after = libraryRef.current && withSeasonSeen(libraryRef.current, title.id, seasonNumber, seen);
        const nowSeen = after?.titles.find((t) => t.id === title.id)?.seen ?? false;
        if (nowSeen !== title.seen) linger(title.id);
        if (nowSeen && !title.seen) say(`Crossed off: all of ${title.title}!`);
        void mutate(
          (lib) => withSeasonSeen(lib, title.id, seasonNumber, seen),
          () => api.season(title.id, seasonNumber, seen),
          `Could not save ${title.title}. Try again?`,
        );
      },
      setHoliday(title, holiday) {
        void mutate(
          (lib) => ({ ...lib, titles: lib.titles.map((t) => (t.id === title.id ? { ...t, holiday } : t)) }),
          () => api.update(title.id, { holiday }),
          "Could not save that. Try again?",
        );
      },
      moveToSeries(title, target) {
        void mutate(null, () => api.update(title.id, target), "Could not change the series. Try again?");
      },
      remove(title) {
        setDetailId(null);
        void mutate(
          (lib) => ({ ...lib, titles: lib.titles.filter((t) => t.id !== title.id) }),
          () => api.remove(title.id),
          `Could not remove ${title.title}. Try again?`,
        ).then((ok) => ok && say(`Removed ${title.title}`));
      },
      open(title: Title) {
        setSeriesId(null);
        setDetailId(title.id);
      },
      openSeries(series: Series) {
        setDetailId(null);
        setSeriesId(series.id);
      },
    }),
    [linger, mutate, say],
  );

  const add = useCallback(
    async (result: SearchResult, seen: boolean) => {
      const ok = await mutate(
        null,
        () => api.add({ tmdbId: result.tmdbId, mediaType: result.mediaType, seen }),
        `Could not add ${result.title}. Try again?`,
      );
      if (ok) say(seen ? `Added ${result.title} as seen` : `Added ${result.title} to our list!`);
    },
    [mutate, say],
  );

  const loadStartingList = useCallback(async () => {
    setSeeding(true);
    try {
      const { added } = await api.seed();
      await refresh();
      say(added > 0 ? `Loaded ${added} movies and shows!` : "The starting list was already loaded.");
    } catch {
      say("Could not load the starting list. Try again?", "bad");
    } finally {
      setSeeding(false);
    }
  }, [refresh, say]);

  const entries = useMemo(
    () => (library ? buildList(library, status, kind, lingering) : []),
    [library, status, kind, lingering],
  );
  const counts = library ? stats(library) : null;
  const detail = library?.titles.find((t) => t.id === detailId) ?? null;
  const series = library?.series.find((s) => s.id === seriesId) ?? null;
  const searching = query.trim().length >= 2;

  return (
    <div className="page">
      <header className="top">
        <div className="brand-row">
          <Brand />
          {counts && (
            <p className="tally">
              <span className="tally-seen">
                <strong>{counts.seen}</strong> seen
              </span>
              <span className="tally-togo">
                <strong>{counts.toWatch}</strong> to go
              </span>
            </p>
          )}
        </div>

        <form className="search" role="search" onSubmit={(e) => e.preventDefault()}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M16.5 16.5L21 21" />
          </svg>
          <label className="sr-only" htmlFor="search-box">
            Find a movie or show to add
          </label>
          <input
            id="search-box"
            type="search"
            placeholder="Find a movie or show to add…"
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </form>
      </header>

      <main>
        {searching && library ? (
          <SearchPanel query={query.trim()} library={library} onAdd={add} onClose={() => setQuery("")} />
        ) : (
          <>
            <nav className="filters" aria-label="Filters">
              <div className="tabs" role="group" aria-label="Show">
                {STATUS_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    className={`tab tab-${tab.id}`}
                    aria-pressed={status === tab.id}
                    onClick={() => setStatus(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <div className="chips" role="group" aria-label="Kind">
                {KIND_CHIPS.map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    className="chip"
                    aria-pressed={kind === chip.id}
                    onClick={() => setKind(chip.id)}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>
            </nav>

            {!library && !loadFailed && !denied && <p className="quiet-note center">Getting our list…</p>}
            {denied && !library && (
              <div className="empty">
                <p>{denied}</p>
                <button type="button" className="pill-button" onClick={() => void refresh()}>
                  Try again
                </button>
              </div>
            )}
            {loadFailed && !denied && (
              <div className="empty">
                <p>We could not load the list.</p>
                <button type="button" className="pill-button" onClick={() => void refresh()}>
                  Try again
                </button>
              </div>
            )}
            {library && library.titles.length === 0 && (
              <div className="empty">
                <span className="empty-art" aria-hidden="true" />
                <p>Our list is empty. Search above to add something, or start with the family list.</p>
                <button type="button" className="pill-button" disabled={seeding} onClick={() => void loadStartingList()}>
                  {seeding ? "Loading…" : "Load our starting list"}
                </button>
              </div>
            )}
            {library && library.titles.length > 0 && entries.length === 0 && (
              <div className="empty">
                <span className="empty-art" aria-hidden="true" />
                <p>{EMPTY[status]}</p>
              </div>
            )}
            <div className="list">
              {entries.map((entry) =>
                entry.kind === "series" ? (
                  <SeriesGroup key={entry.key} entry={entry} actions={actions} />
                ) : (
                  <TitleRow key={entry.key} title={entry.title} series={entry.series} actions={actions} />
                ),
              )}
            </div>
          </>
        )}
      </main>

      <footer className="foot">
        <p>
          Movie and show details come from{" "}
          <a href="https://www.themoviedb.org/" target="_blank" rel="noreferrer">
            TMDB
          </a>
          . This product uses the TMDB API but is not endorsed or certified by TMDB.
        </p>
        {email && (
          <p className="foot-account">
            Signed in as {email}.{" "}
            <button type="button" className="link-button" onClick={onSignOut}>
              Sign out
            </button>
          </p>
        )}
      </footer>

      {detail && library && (
        <DetailDialog
          key={detail.id}
          title={detail}
          library={library}
          actions={actions}
          onClose={() => setDetailId(null)}
        />
      )}
      {series && library && (
        <SeriesDialog
          key={series.id}
          series={series}
          library={library}
          actions={actions}
          onAdd={add}
          onClose={() => setSeriesId(null)}
        />
      )}

      <div className="toast-zone" role="status" aria-live="polite">
        {toast && (
          <p key={toast.id} className={`toast toast-${toast.tone}`}>
            {toast.text}
          </p>
        )}
      </div>
    </div>
  );
}
