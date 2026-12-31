"use client";

import { useState, type CSSProperties } from "react";
import { posterUrl } from "@/lib/client";
import { accentFor, formatRuntime, type ListEntry } from "@/lib/grouping";
import type { Series, Title } from "@/lib/types";

export interface Actions {
  setSeen(title: Title, seen: boolean): void;
  setSeasonSeen(title: Title, seasonNumber: number, seen: boolean): void;
  open(title: Title): void;
  openSeries(series: Series): void;
}

export function Poster({
  path,
  title,
  size = "w185",
}: {
  path: string | null;
  title: string;
  size?: "w185" | "w342";
}) {
  const url = posterUrl(path, size);
  if (!url) {
    return (
      <span className="poster-blank" aria-hidden="true">
        {title.slice(0, 1)}
      </span>
    );
  }
  // TMDB serves ready-sized artwork from its own CDN, so next/image adds nothing here.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="" loading="lazy" decoding="async" />;
}

const BURST = Array.from({ length: 12 }, (_, i) => {
  const angle = (i / 12) * Math.PI * 2;
  const reach = 34 + (i % 3) * 10;
  return {
    "--dx": `${Math.round(Math.cos(angle) * reach)}px`,
    "--dy": `${Math.round(Math.sin(angle) * reach)}px`,
    "--c": `var(--${["sunshine", "coral", "sky", "grape", "bubblegum", "mint"][i % 6]})`,
  } as CSSProperties;
});

export function CheckButton({
  seen,
  label,
  onToggle,
  small = false,
}: {
  seen: boolean;
  label: string;
  onToggle(next: boolean): void;
  small?: boolean;
}) {
  const [burst, setBurst] = useState(0);
  return (
    <button
      type="button"
      className={`check${seen ? " is-seen" : ""}${small ? " check-small" : ""}`}
      aria-pressed={seen}
      aria-label={label}
      title={seen ? "Seen! Tap to undo" : "Tap when you have watched it"}
      onClick={() => {
        if (!seen) setBurst((n) => n + 1);
        onToggle(!seen);
      }}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 12.5l4.5 4.5L19 7.5" />
      </svg>
      {burst > 0 && (
        <span className="burst" key={burst} aria-hidden="true">
          {BURST.map((style, i) => (
            <i key={i} style={style} />
          ))}
        </span>
      )}
    </button>
  );
}

export function SeasonBubbles({ title, actions }: { title: Title; actions: Actions }) {
  return (
    <div className="seasons" role="group" aria-label={`Seasons of ${title.title}`}>
      <span className="seasons-label">Seasons</span>
      {title.seasons.map((s) => (
        <button
          key={s.seasonNumber}
          type="button"
          className={`bubble${s.seen ? " is-seen" : ""}`}
          aria-pressed={s.seen}
          aria-label={`${s.name}${s.seen ? ", seen" : ", not seen yet"}`}
          title={`${s.name} · ${s.episodeCount} episodes`}
          onClick={() => actions.setSeasonSeen(title, s.seasonNumber, !s.seen)}
        >
          {s.seasonNumber}
        </button>
      ))}
    </div>
  );
}

export function metaLine(t: Title): string {
  const length =
    t.mediaType === "tv"
      ? t.seasons.length > 1
        ? `${t.seasons.length} seasons`
        : t.seasons[0]
          ? `${t.seasons[0].episodeCount} episodes`
          : null
      : formatRuntime(t.runtime);
  return [t.year, t.rating, length].filter(Boolean).join(" · ");
}

export function TitleRow({
  title,
  series,
  actions,
}: {
  title: Title;
  /** Shown as a chip when the title is not already drawn inside its series group. */
  series?: Series | null;
  actions: Actions;
}) {
  const seasonsSeen = title.seasons.filter((s) => s.seen).length;
  return (
    <article className={`row${title.seen ? " is-seen" : ""}`}>
      <button type="button" className="poster" onClick={() => actions.open(title)} aria-label={`About ${title.title}`}>
        <Poster path={title.posterPath} title={title.title} />
        {title.seen && <span className="stamp" aria-hidden="true" />}
      </button>
      <div className="row-body">
        <h3>
          <button type="button" className="row-title" onClick={() => actions.open(title)}>
            {title.title}
          </button>
        </h3>
        <p className="meta">
          <span className={`tag tag-${title.mediaType}`}>{title.mediaType === "tv" ? "TV show" : "Movie"}</span>
          <span>{metaLine(title)}</span>
          {title.holiday && <span className="tag tag-holiday">Holiday</span>}
          {series && (
            <button type="button" className="tag tag-series" onClick={() => actions.openSeries(series)}>
              {series.name} series
            </button>
          )}
        </p>
        {title.overview && <p className="overview">{title.overview}</p>}
        {title.seasons.length > 1 && <SeasonBubbles title={title} actions={actions} />}
      </div>
      <div className="row-check">
        <CheckButton
          seen={title.seen}
          label={`${title.title}: ${title.seen ? "seen. Tap to undo" : "tap when you have watched it"}`}
          onToggle={(next) => actions.setSeen(title, next)}
        />
        {title.seasons.length > 1 && !title.seen && seasonsSeen > 0 && (
          <span className="check-note">
            {seasonsSeen}/{title.seasons.length}
          </span>
        )}
      </div>
    </article>
  );
}

export function SeriesGroup({
  entry,
  actions,
}: {
  entry: Extract<ListEntry, { kind: "series" }>;
  actions: Actions;
}) {
  const [open, setOpen] = useState(false);
  const { series, members, seenCount, total } = entry;
  const done = seenCount === total;
  const panelId = `group-${series.id}`;
  return (
    <section
      className={`group accent-${accentFor(series.id)}${done ? " is-done" : ""}`}
      aria-label={`${series.name} series`}
    >
      <header className="group-head">
        <button
          type="button"
          className="group-toggle"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((v) => !v)}
        >
          <svg className="chevron" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M9 6l6 6-6 6" />
          </svg>
          <span className="group-name">{series.name}</span>
          <span className="group-count">
            {done ? `All ${total} seen!` : `${seenCount} of ${total} seen`}
          </span>
        </button>
        <span
          className="progress"
          role="progressbar"
          aria-label={`${series.name} progress`}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={seenCount}
        >
          <span style={{ width: `${(seenCount / total) * 100}%` }} />
        </span>
        <button type="button" className="group-more" onClick={() => actions.openSeries(series)}>
          More
        </button>
      </header>
      <div id={panelId}>
        {open ? (
          <div className="group-rows">
            {members.map((t) => (
              <TitleRow key={t.id} title={t} actions={actions} />
            ))}
          </div>
        ) : (
          <ul className="filmstrip">
            {members.map((t) => (
              <li key={t.id} className={t.seen ? "is-seen" : undefined}>
                <button type="button" className="poster" onClick={() => actions.open(t)} title={t.title}>
                  <Poster path={t.posterPath} title={t.title} />
                  {t.seen && <span className="stamp" aria-hidden="true" />}
                  <span className="sr-only">
                    {t.title}
                    {t.seen ? ", seen" : ", not seen yet"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
