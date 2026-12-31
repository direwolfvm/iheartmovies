import { beforeEach, describe, expect, it } from "vitest";
import type { DatabaseSync } from "node:sqlite";
import * as store from "@/lib/store";
import type { TmdbDetails } from "@/lib/tmdb";

const movie = (tmdbId: number, title: string, collection: TmdbDetails["collection"] = null): TmdbDetails => ({
  tmdbId,
  mediaType: "movie",
  title,
  overview: "",
  tagline: "",
  posterPath: null,
  backdropPath: null,
  releaseDate: "2000-01-01",
  runtime: 100,
  rating: "PG",
  genres: ["Adventure"],
  collection,
  seasons: [],
});

const show = (tmdbId: number, title: string, seasons: number): TmdbDetails => ({
  ...movie(tmdbId, title),
  mediaType: "tv",
  seasons: Array.from({ length: seasons }, (_, i) => ({
    seasonNumber: i + 1,
    name: `Season ${i + 1}`,
    episodeCount: 10,
    airDate: `199${i}-09-01`,
    posterPath: null,
  })),
});

let db: DatabaseSync;
const find = (id: string) => store.readLibrary(db).titles.find((t) => t.id === id)!;

beforeEach(() => {
  db = store.openDb(":memory:");
});

describe("titles", () => {
  it("adds a movie once and ignores a second add", () => {
    expect(store.insertTitle(db, movie(1, "Armageddon"))).toBe(true);
    expect(store.insertTitle(db, movie(1, "Armageddon"), { seen: true })).toBe(false);
    const lib = store.readLibrary(db);
    expect(lib.titles).toHaveLength(1);
    expect(lib.titles[0]).toMatchObject({ id: "movie-1", seen: false, year: 2000, genres: ["Adventure"] });
  });

  it("crosses a movie off and back on", () => {
    store.insertTitle(db, movie(1, "Elf"));
    store.updateTitle(db, "movie-1", { seen: true, holiday: true });
    expect(find("movie-1")).toMatchObject({ seen: true, holiday: true });
    expect(find("movie-1").seenAt).not.toBeNull();
    store.updateTitle(db, "movie-1", { seen: false });
    expect(find("movie-1")).toMatchObject({ seen: false, seenAt: null, holiday: true });
  });

  it("rejects changes to something that is not on the list", () => {
    expect(() => store.updateTitle(db, "movie-9", { seen: true })).toThrow(store.NotFoundError);
    expect(() => store.removeTitle(db, "movie-9")).toThrow(store.NotFoundError);
  });
});

describe("TV seasons", () => {
  beforeEach(() => {
    store.insertTitle(db, show(655, "Star Trek: The Next Generation", 3));
  });

  it("counts a show as seen only when every season is", () => {
    store.setSeasonSeen(db, "tv-655", 1, true);
    store.setSeasonSeen(db, "tv-655", 2, true);
    expect(find("tv-655").seen).toBe(false);
    expect(find("tv-655").seasons.map((s) => s.seen)).toEqual([true, true, false]);
    store.setSeasonSeen(db, "tv-655", 3, true);
    expect(find("tv-655").seen).toBe(true);
    store.setSeasonSeen(db, "tv-655", 2, false);
    expect(find("tv-655").seen).toBe(false);
  });

  it("crossing off the show crosses off every season, and undo clears them", () => {
    store.updateTitle(db, "tv-655", { seen: true });
    expect(find("tv-655").seasons.every((s) => s.seen)).toBe(true);
    store.updateTitle(db, "tv-655", { seen: false });
    expect(find("tv-655").seasons.some((s) => s.seen)).toBe(false);
  });

  it("adds a show already seen with all seasons seen", () => {
    store.insertTitle(db, show(58474, "Cosmos", 2), { seen: true });
    expect(find("tv-58474")).toMatchObject({ seen: true });
  });

  it("rejects a season that does not exist", () => {
    expect(() => store.setSeasonSeen(db, "tv-655", 9, true)).toThrow(store.NotFoundError);
  });

  it("removes seasons with the show", () => {
    store.removeTitle(db, "tv-655");
    expect(db.prepare("SELECT COUNT(*) AS n FROM seasons").get()).toMatchObject({ n: 0 });
  });
});

describe("series", () => {
  const topGun = { id: 531330, name: "Top Gun Collection" };

  it("creates a series from a TMDB collection with a tidy name", () => {
    store.insertTitle(db, movie(744, "Top Gun", topGun));
    store.insertTitle(db, movie(361743, "Top Gun: Maverick", topGun));
    const lib = store.readLibrary(db);
    expect(lib.series).toEqual([{ id: "col-531330", name: "Top Gun", tmdbCollectionId: 531330 }]);
    expect(lib.titles.every((t) => t.seriesId === "col-531330")).toBe(true);
  });

  it("puts a new movie where its collection-mates already live", () => {
    const mcu = store.ensureSeries(db, { name: "Marvel Cinematic Universe" });
    const ironMan = { id: 131292, name: "Iron Man Collection" };
    store.insertTitle(db, movie(1726, "Iron Man", ironMan), { seriesId: mcu });
    store.insertTitle(db, movie(10138, "Iron Man 2", ironMan));
    expect(find("movie-10138").seriesId).toBe(mcu);
    expect(store.readLibrary(db).series).toHaveLength(1);
  });

  it("finds a series by name whatever the capitals", () => {
    const a = store.ensureSeries(db, { name: "The Muppets" });
    expect(store.ensureSeries(db, { name: "the muppets" })).toBe(a);
  });

  it("drops a series when its last member leaves", () => {
    store.insertTitle(db, movie(744, "Top Gun", topGun));
    store.updateTitle(db, "movie-744", { seriesId: null });
    expect(store.readLibrary(db).series).toEqual([]);
    store.insertTitle(db, movie(361743, "Top Gun: Maverick", topGun));
    store.removeTitle(db, "movie-361743");
    expect(store.readLibrary(db).series).toEqual([]);
  });

  it("refuses to move a title into a series that does not exist", () => {
    store.insertTitle(db, movie(1, "Armageddon"));
    expect(() => store.updateTitle(db, "movie-1", { seriesId: "nope" })).toThrow(store.NotFoundError);
  });
});
