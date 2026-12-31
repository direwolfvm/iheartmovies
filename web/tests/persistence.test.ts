import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { emptyState, ensureSeries } from "@/lib/model";
import { FilePersistence, MemoryPersistence } from "@/lib/persistence";

describe("MemoryPersistence", () => {
  it("saves what a change does and returns its result", async () => {
    const store = new MemoryPersistence();
    const id = await store.mutate((draft) => ensureSeries(draft, { name: "The Muppets" }));
    expect(id).toBe("ser-the-muppets");
    expect(Object.keys((await store.read()).series)).toEqual([id]);
  });

  it("saves nothing when a change throws part-way", async () => {
    const store = new MemoryPersistence();
    await expect(
      store.mutate((draft) => {
        ensureSeries(draft, { name: "The Muppets" });
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(await store.read()).toEqual(emptyState());
  });

  it("answers membership from its list", async () => {
    const store = new MemoryPersistence(emptyState(), new Set(["parent@example.com"]));
    expect(await store.isMember("parent@example.com")).toBe(true);
    expect(await store.isMember("stranger@example.com")).toBe(false);
  });
});

describe("FilePersistence", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "ihm-test-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("starts empty when there is no file yet", async () => {
    expect(await new FilePersistence(join(dir, "nested", "library.json")).read()).toEqual(emptyState());
  });

  it("writes the file and a fresh instance reads it back", async () => {
    const path = join(dir, "library.json");
    await new FilePersistence(path).mutate((draft) => {
      draft.meta.seededAt = "today";
      ensureSeries(draft, { name: "Star Wars", tmdbCollectionId: 10 });
    });
    expect(JSON.parse(await readFile(path, "utf8")).meta).toEqual({ seededAt: "today" });
    const again = await new FilePersistence(path).read();
    expect(again.series["col-10"]).toMatchObject({ name: "Star Wars", tmdbCollectionId: 10 });
  });

  it("keeps every change when several arrive at once", async () => {
    const store = new FilePersistence(join(dir, "library.json"));
    await Promise.all(
      Array.from({ length: 20 }, (_, i) => store.mutate((draft) => void ensureSeries(draft, { name: `Series ${i}` }))),
    );
    expect(Object.keys((await store.read()).series)).toHaveLength(20);
  });
});
