import { beforeEach, describe, expect, it } from "vitest";
import * as model from "@/lib/model";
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

let state: model.State;
const find = (id: string) => model.toLibrary(state).titles.find((t) => t.id === id)!;

beforeEach(() => {
  state = model.emptyState();
});

describe("titles", () => {
  it("adds a movie once and ignores a second add", () => {
    expect(model.insertTitle(state, movie(1, "Armageddon"))).toBe(true);
    expect(model.insertTitle(state, movie(1, "Armageddon"), { seen: true })).toBe(false);
    const lib = model.toLibrary(state);
    expect(lib.titles).toHaveLength(1);
    expect(lib.titles[0]).toMatchObject({ id: "movie-1", seen: false, year: 2000, genres: ["Adventure"] });
  });

  it("crosses a movie off and back on", () => {
    model.insertTitle(state, movie(1, "Elf"));
    model.updateTitle(state, "movie-1", { seen: true, holiday: true });
    expect(find("movie-1")).toMatchObject({ seen: true, holiday: true });
    expect(find("movie-1").seenAt).not.toBeNull();
    model.updateTitle(state, "movie-1", { seen: false });
    expect(find("movie-1")).toMatchObject({ seen: false, seenAt: null, holiday: true });
  });

  it("rejects changes to something that is not on the list", () => {
    expect(() => model.updateTitle(state, "movie-9", { seen: true })).toThrow(model.NotFoundError);
    expect(() => model.removeTitle(state, "movie-9")).toThrow(model.NotFoundError);
  });

  it("lists titles by name whatever the capitals", () => {
    model.insertTitle(state, movie(1, "elf"));
    model.insertTitle(state, movie(2, "Armageddon"));
    model.insertTitle(state, movie(3, "Top Gun"));
    expect(model.toLibrary(state).titles.map((t) => t.title)).toEqual(["Armageddon", "elf", "Top Gun"]);
  });
});

describe("TV seasons", () => {
  beforeEach(() => {
    model.insertTitle(state, show(655, "Star Trek: The Next Generation", 3));
  });

  it("counts a show as seen only when every season is", () => {
    model.setSeasonSeen(state, "tv-655", 1, true);
    model.setSeasonSeen(state, "tv-655", 2, true);
    expect(find("tv-655").seen).toBe(false);
    expect(find("tv-655").seasons.map((s) => s.seen)).toEqual([true, true, false]);
    model.setSeasonSeen(state, "tv-655", 3, true);
    expect(find("tv-655").seen).toBe(true);
    expect(find("tv-655").seenAt).not.toBeNull();
    model.setSeasonSeen(state, "tv-655", 2, false);
    expect(find("tv-655")).toMatchObject({ seen: false, seenAt: null });
  });

  it("crossing off the show crosses off every season, and undo clears them", () => {
    model.updateTitle(state, "tv-655", { seen: true });
    expect(find("tv-655").seasons.every((s) => s.seen)).toBe(true);
    model.updateTitle(state, "tv-655", { seen: false });
    expect(find("tv-655").seasons.some((s) => s.seen)).toBe(false);
  });

  it("adds a show already seen with all seasons seen", () => {
    model.insertTitle(state, show(58474, "Cosmos", 2), { seen: true });
    expect(find("tv-58474")).toMatchObject({ seen: true });
  });

  it("rejects a season that does not exist", () => {
    expect(() => model.setSeasonSeen(state, "tv-655", 9, true)).toThrow(model.NotFoundError);
  });

  it("gives each season its year", () => {
    expect(find("tv-655").seasons.map((s) => s.year)).toEqual([1990, 1991, 1992]);
  });
});

describe("series", () => {
  const topGun = { id: 531330, name: "Top Gun Collection" };

  it("creates a series from a TMDB collection with a tidy name", () => {
    model.insertTitle(state, movie(744, "Top Gun", topGun));
    model.insertTitle(state, movie(361743, "Top Gun: Maverick", topGun));
    const lib = model.toLibrary(state);
    expect(lib.series).toEqual([{ id: "col-531330", name: "Top Gun", tmdbCollectionId: 531330 }]);
    expect(lib.titles.every((t) => t.seriesId === "col-531330")).toBe(true);
  });

  it("puts a new movie where its collection-mates already live", () => {
    const mcu = model.ensureSeries(state, { name: "Marvel Cinematic Universe" });
    const ironMan = { id: 131292, name: "Iron Man Collection" };
    model.insertTitle(state, movie(1726, "Iron Man", ironMan), { seriesId: mcu });
    model.insertTitle(state, movie(10138, "Iron Man 2", ironMan));
    expect(find("movie-10138").seriesId).toBe(mcu);
    expect(model.toLibrary(state).series).toHaveLength(1);
  });

  it("finds a series by name whatever the capitals", () => {
    const a = model.ensureSeries(state, { name: "The Muppets" });
    expect(model.ensureSeries(state, { name: "the muppets" })).toBe(a);
  });

  it("gives two different series different ids even when the names collide", () => {
    const a = model.ensureSeries(state, { name: "Star Trek!" });
    const b = model.ensureSeries(state, { name: "Star Trek?" });
    expect(a).not.toBe(b);
  });

  it("drops a series when its last member leaves", () => {
    model.insertTitle(state, movie(744, "Top Gun", topGun));
    model.updateTitle(state, "movie-744", { seriesId: null });
    expect(model.toLibrary(state).series).toEqual([]);
    model.insertTitle(state, movie(361743, "Top Gun: Maverick", topGun));
    model.removeTitle(state, "movie-361743");
    expect(model.toLibrary(state).series).toEqual([]);
  });

  it("refuses to move a title into a series that does not exist", () => {
    model.insertTitle(state, movie(1, "Armageddon"));
    expect(() => model.updateTitle(state, "movie-1", { seriesId: "nope" })).toThrow(model.NotFoundError);
  });

  it("renames a series", () => {
    model.insertTitle(state, movie(744, "Top Gun", topGun));
    model.renameSeries(state, "col-531330", "  Danger Zone ");
    expect(model.getSeries(state, "col-531330").name).toBe("Danger Zone");
    expect(() => model.renameSeries(state, "col-531330", " ")).toThrow();
  });
});
