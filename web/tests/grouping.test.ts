import { describe, expect, it } from "vitest";
import { buildList, formatRuntime, sortName, stats, withSeasonSeen, withSeen } from "@/lib/grouping";
import type { Library, Title } from "@/lib/types";

const title = (id: string, name: string, over: Partial<Title> = {}): Title => ({
  id,
  tmdbId: Number(id.split("-")[1]),
  mediaType: id.startsWith("tv") ? "tv" : "movie",
  title: name,
  overview: "",
  tagline: "",
  posterPath: null,
  backdropPath: null,
  releaseDate: "2000-01-01",
  year: 2000,
  runtime: 100,
  rating: "PG",
  genres: [],
  holiday: false,
  seen: false,
  seenAt: null,
  addedAt: "2026-01-01T00:00:00.000Z",
  seriesId: null,
  seasons: [],
  ...over,
});

const season = (n: number, seen: boolean) => ({
  seasonNumber: n,
  name: `Season ${n}`,
  episodeCount: 10,
  year: 1990,
  posterPath: null,
  seen,
});

const lib: Library = {
  series: [
    { id: "muppets", name: "The Muppets", tmdbCollectionId: null },
    { id: "topgun", name: "Top Gun", tmdbCollectionId: 531330 },
  ],
  titles: [
    title("movie-1", "The Muppet Movie", { seriesId: "muppets", releaseDate: "1979-06-22" }),
    title("movie-2", "Muppet Treasure Island", { seriesId: "muppets", releaseDate: "1996-02-16", seen: true }),
    title("movie-3", "The Muppet Christmas Carol", {
      seriesId: "muppets",
      releaseDate: "1992-12-11",
      seen: true,
      holiday: true,
    }),
    title("movie-4", "Top Gun", { seriesId: "topgun" }),
    title("movie-5", "Armageddon", { seen: true }),
    title("tv-6", "Battlestar Galactica", { seasons: [season(1, true), season(2, false)] }),
    title("movie-7", "Elf", { seen: true, holiday: true }),
  ],
};

const names = (entries: ReturnType<typeof buildList>) => entries.map((e) => e.name);

describe("buildList", () => {
  it("groups a series with two or more members and sorts ignoring a leading The", () => {
    const all = buildList(lib, "all", "all");
    expect(names(all)).toEqual(["Armageddon", "Battlestar Galactica", "Elf", "The Muppets", "Top Gun"]);
    const muppets = all.find((e) => e.kind === "series");
    expect(muppets).toMatchObject({ kind: "series", seenCount: 2, total: 3 });
  });

  it("keeps a one-member series as a plain row that names its series", () => {
    const topGun = buildList(lib, "all", "all").find((e) => e.name === "Top Gun");
    expect(topGun).toMatchObject({ kind: "title", series: { id: "topgun" } });
  });

  it("shows only unseen members under To watch but counts the whole series", () => {
    const entry = buildList(lib, "towatch", "all").find((e) => e.kind === "series");
    if (entry?.kind !== "series") throw new Error("expected a series");
    expect(entry.members.map((t) => t.title)).toEqual(["The Muppet Movie"]);
    expect(entry).toMatchObject({ seenCount: 2, total: 3 });
  });

  it("orders members by release date", () => {
    const entry = buildList(lib, "seen", "all").find((e) => e.kind === "series");
    if (entry?.kind !== "series") throw new Error("expected a series");
    expect(entry.members.map((t) => t.title)).toEqual(["The Muppet Christmas Carol", "Muppet Treasure Island"]);
  });

  it("leaves a partly watched show under To watch", () => {
    expect(names(buildList(lib, "towatch", "tv"))).toEqual(["Battlestar Galactica"]);
    expect(names(buildList(lib, "seen", "tv"))).toEqual([]);
  });

  it("filters to holiday favorites", () => {
    expect(names(buildList(lib, "all", "holiday"))).toEqual(["Elf", "The Muppets"]);
    expect(names(buildList(lib, "towatch", "holiday"))).toEqual([]);
  });

  it("hides a group with nothing left to show", () => {
    expect(names(buildList(lib, "towatch", "holiday"))).not.toContain("The Muppets");
  });

  it("keeps a just-toggled row in place", () => {
    const kept = buildList(lib, "towatch", "all", new Set(["movie-5"]));
    expect(names(kept)).toContain("Armageddon");
  });
});

describe("helpers", () => {
  it("counts seen and to go", () => {
    expect(stats(lib)).toEqual({ seen: 4, toWatch: 3 });
  });

  it("formats runtimes", () => {
    expect(formatRuntime(110)).toBe("1h 50m");
    expect(formatRuntime(120)).toBe("2h");
    expect(formatRuntime(45)).toBe("45m");
    expect(formatRuntime(null)).toBeNull();
  });

  it("sorts names without their article", () => {
    expect(sortName("The Muppets")).toBe("muppets");
    expect(sortName("A Bug's Life")).toBe("bug's life");
    expect(sortName("Thelma")).toBe("thelma");
  });

  it("applies seen changes the way the server does", () => {
    const one = withSeasonSeen(lib, "tv-6", 2, true).titles.find((t) => t.id === "tv-6")!;
    expect(one.seen).toBe(true);
    const undone = withSeen(lib, "tv-6", false).titles.find((t) => t.id === "tv-6")!;
    expect(undone.seasons.every((s) => !s.seen)).toBe(true);
  });
});
