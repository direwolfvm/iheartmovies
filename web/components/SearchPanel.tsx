"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import type { Library, SearchResult } from "@/lib/types";
import { Poster } from "./rows";

type State = { status: "loading" } | { status: "error" } | { status: "done"; results: SearchResult[] };

export function SearchPanel({
  query,
  library,
  onAdd,
  onClose,
}: {
  query: string;
  library: Library;
  onAdd(result: SearchResult, seen: boolean): Promise<void>;
  onClose(): void;
}) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      api
        .search(query, controller.signal)
        .then((data) => setState({ status: "done", results: data.results }))
        .catch((err: unknown) => {
          if (!controller.signal.aborted) {
            console.error(err);
            setState({ status: "error" });
          }
        });
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const inLibrary = new Set(library.titles.map((t) => t.id));

  const add = async (result: SearchResult, seen: boolean) => {
    const key = `${result.mediaType}-${result.tmdbId}`;
    setBusy(key);
    try {
      await onAdd(result, seen);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="search-panel" aria-label="Search results" aria-live="polite">
      <header>
        <h2>Add to our list</h2>
        <button type="button" className="pill-button quiet" onClick={onClose}>
          Done
        </button>
      </header>
      {state.status === "loading" && <p className="quiet-note">Looking for “{query}”…</p>}
      {state.status === "error" && <p className="quiet-note">The search did not work. Try again in a moment.</p>}
      {state.status === "done" && state.results.length === 0 && (
        <p className="quiet-note">Nothing found for “{query}”. Check the spelling?</p>
      )}
      {state.status === "done" && (
        <ul className="results">
          {state.results.map((r) => {
            const key = `${r.mediaType}-${r.tmdbId}`;
            const have = inLibrary.has(key);
            return (
              <li key={key}>
                <span className="poster">
                  <Poster path={r.posterPath} title={r.title} />
                </span>
                <div className="result-text">
                  <h3>{r.title}</h3>
                  <p className="meta">
                    <span className={`tag tag-${r.mediaType}`}>{r.mediaType === "tv" ? "TV show" : "Movie"}</span>
                    {r.year && <span>{r.year}</span>}
                  </p>
                  {r.overview && <p className="overview">{r.overview}</p>}
                </div>
                <div className="result-actions">
                  {have ? (
                    <span className="on-list">On our list</span>
                  ) : (
                    <>
                      <button type="button" className="pill-button" disabled={busy === key} onClick={() => add(r, false)}>
                        Want to see
                      </button>
                      <button
                        type="button"
                        className="pill-button seen"
                        disabled={busy === key}
                        onClick={() => add(r, true)}
                      >
                        Seen it
                      </button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
