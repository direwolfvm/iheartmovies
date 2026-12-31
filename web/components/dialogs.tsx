"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, backdropUrl } from "@/lib/client";
import { accentFor } from "@/lib/grouping";
import type { Library, SearchResult, Series, SeriesDetail, Title } from "@/lib/types";
import { CheckButton, Poster, metaLine, type Actions } from "./rows";

export function Modal({
  label,
  onClose,
  className = "",
  children,
}: {
  label: string;
  onClose(): void;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal ${className}`}
      aria-label={label}
      onClose={onClose}
      onClick={(e) => {
        // A click on the dimmed area outside the card lands on the dialog itself.
        if (e.target === ref.current) ref.current?.close();
      }}
    >
      <div className="modal-card">
        <button type="button" className="modal-close" aria-label="Close" onClick={() => ref.current?.close()}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
        {children}
      </div>
    </dialog>
  );
}

export interface DetailActions extends Actions {
  setHoliday(title: Title, holiday: boolean): void;
  remove(title: Title): void;
  moveToSeries(title: Title, target: { seriesId: string | null } | { seriesName: string }): void;
}

const NEW_SERIES = "__new__";

export function DetailDialog({
  title,
  library,
  actions,
  onClose,
}: {
  title: Title;
  library: Library;
  actions: DetailActions;
  onClose(): void;
}) {
  const [naming, setNaming] = useState(false);
  const [newName, setNewName] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const backdrop = backdropUrl(title.backdropPath);
  const series = library.series.find((s) => s.id === title.seriesId) ?? null;

  return (
    <Modal label={title.title} onClose={onClose} className="detail">
      <div className="detail-hero" style={backdrop ? { backgroundImage: `url(${backdrop})` } : undefined} />
      <div className="detail-top">
        <span className="poster detail-poster">
          <Poster path={title.posterPath} title={title.title} size="w342" />
        </span>
        <div>
          <h2 className={title.seen ? "struck" : undefined}>{title.title}</h2>
          {title.tagline && <p className="tagline">{title.tagline}</p>}
          <p className="meta">
            <span className={`tag tag-${title.mediaType}`}>{title.mediaType === "tv" ? "TV show" : "Movie"}</span>
            <span>{metaLine(title)}</span>
          </p>
          {title.genres.length > 0 && (
            <ul className="genres">
              {title.genres.map((g) => (
                <li key={g}>{g}</li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="detail-body">
        <button
          type="button"
          className={`big-button${title.seen ? " is-seen" : ""}`}
          aria-pressed={title.seen}
          onClick={() => actions.setSeen(title, !title.seen)}
        >
          {title.seen ? "We watched it! Tap to undo" : "We watched it!"}
        </button>

        {title.overview && <p className="detail-overview">{title.overview}</p>}

        {title.seasons.length > 1 && (
          <section>
            <h3>Seasons</h3>
            <ul className="season-list">
              {title.seasons.map((s) => (
                <li key={s.seasonNumber} className={s.seen ? "is-seen" : undefined}>
                  <span className="season-name">{s.name}</span>
                  <span className="season-info">
                    {[s.year, `${s.episodeCount} episodes`].filter(Boolean).join(" · ")}
                  </span>
                  <CheckButton
                    small
                    seen={s.seen}
                    label={`${s.name}: ${s.seen ? "seen. Tap to undo" : "tap when you have watched it"}`}
                    onToggle={(next) => actions.setSeasonSeen(title, s.seasonNumber, next)}
                  />
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="detail-settings">
          <label className="switch">
            <input
              type="checkbox"
              checked={title.holiday}
              onChange={(e) => actions.setHoliday(title, e.target.checked)}
            />
            <span>Holiday favorite</span>
          </label>

          <label className="field">
            <span>Part of a series</span>
            <select
              value={naming ? NEW_SERIES : (title.seriesId ?? "")}
              onChange={(e) => {
                const value = e.target.value;
                if (value === NEW_SERIES) {
                  setNaming(true);
                  return;
                }
                setNaming(false);
                actions.moveToSeries(title, { seriesId: value || null });
              }}
            >
              <option value="">Not in a series</option>
              {library.series.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
              <option value={NEW_SERIES}>Start a new series…</option>
            </select>
          </label>
          {naming && (
            <form
              className="inline-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (!newName.trim()) return;
                actions.moveToSeries(title, { seriesName: newName.trim() });
                setNaming(false);
                setNewName("");
              }}
            >
              <label className="field">
                <span>New series name</span>
                <input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={80} autoFocus />
              </label>
              <button type="submit" className="pill-button">
                Save
              </button>
            </form>
          )}
          {series && !naming && (
            <button type="button" className="link-button" onClick={() => actions.openSeries(series)}>
              See everything in {series.name}
            </button>
          )}
        </section>

        <div className="detail-remove">
          {confirmRemove ? (
            <>
              <span>Take {title.title} off the list?</span>
              <button type="button" className="pill-button danger" onClick={() => actions.remove(title)}>
                Yes, remove it
              </button>
              <button type="button" className="pill-button quiet" onClick={() => setConfirmRemove(false)}>
                Keep it
              </button>
            </>
          ) : (
            <button type="button" className="link-button danger" onClick={() => setConfirmRemove(true)}>
              Remove from our list
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}

export function SeriesDialog({
  series,
  library,
  actions,
  onAdd,
  onClose,
}: {
  series: Series;
  library: Library;
  actions: Actions;
  onAdd(result: SearchResult, seen: boolean): Promise<void>;
  onClose(): void;
}) {
  const [detail, setDetail] = useState<SeriesDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const members = library.titles
    .filter((t) => t.seriesId === series.id)
    .sort((a, b) => (a.releaseDate ?? "9999").localeCompare(b.releaseDate ?? "9999"));
  const seenCount = members.filter((t) => t.seen).length;

  useEffect(() => {
    let live = true;
    api
      .series(series.id)
      .then((d) => live && setDetail(d))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [series.id]);

  const inLibrary = new Set(library.titles.map((t) => t.id));
  const missing = (detail?.missing ?? []).filter((m) => !inLibrary.has(`${m.mediaType}-${m.tmdbId}`));

  const add = async (result: SearchResult, seen: boolean) => {
    setBusy(result.tmdbId);
    try {
      await onAdd(result, seen);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal label={`${series.name} series`} onClose={onClose} className={`series accent-${accentFor(series.id)}`}>
      <div className="series-head">
        <p className="eyebrow">Series</p>
        <h2>{series.name}</h2>
        <p>
          {seenCount} of {members.length} seen
        </p>
      </div>
      <div className="detail-body">
        <section>
          <h3>On our list</h3>
          <ul className="mini-list">
            {members.map((t) => (
              <li key={t.id} className={t.seen ? "is-seen" : undefined}>
                <button type="button" className="poster" onClick={() => actions.open(t)} aria-label={`About ${t.title}`}>
                  <Poster path={t.posterPath} title={t.title} />
                </button>
                <span className="mini-text">
                  <span className="mini-title">{t.title}</span>
                  <span className="mini-meta">{metaLine(t)}</span>
                </span>
                <CheckButton
                  small
                  seen={t.seen}
                  label={`${t.title}: ${t.seen ? "seen. Tap to undo" : "tap when you have watched it"}`}
                  onToggle={(next) => actions.setSeen(t, next)}
                />
              </li>
            ))}
          </ul>
        </section>

        {series.tmdbCollectionId != null && (
          <section>
            <h3>More from this series</h3>
            {failed && <p className="quiet-note">Could not reach TMDB just now.</p>}
            {!detail && !failed && <p className="quiet-note">Looking…</p>}
            {detail && missing.length === 0 && <p className="quiet-note">Everything is already on our list.</p>}
            <ul className="mini-list">
              {missing.map((m) => (
                <li key={m.tmdbId}>
                  <span className="poster">
                    <Poster path={m.posterPath} title={m.title} />
                  </span>
                  <span className="mini-text">
                    <span className="mini-title">{m.title}</span>
                    <span className="mini-meta">{m.year}</span>
                  </span>
                  <span className="mini-actions">
                    <button
                      type="button"
                      className="pill-button"
                      disabled={busy === m.tmdbId}
                      onClick={() => add(m, false)}
                    >
                      Want to see
                    </button>
                    <button
                      type="button"
                      className="pill-button seen"
                      disabled={busy === m.tmdbId}
                      onClick={() => add(m, true)}
                    >
                      Seen it
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Modal>
  );
}
