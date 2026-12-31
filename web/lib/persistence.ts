// Where the list is kept. The rules live in model.ts; this only loads and saves.
//
//   FirestorePersistence  hosted: one document per title and per series
//   FilePersistence       local development: one JSON file
//   MemoryPersistence     tests

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Firestore } from "firebase-admin/firestore";
import { firestoreDatabase, storeMode } from "./env";
import { emptyState, type State, type StoredSeries, type StoredTitle } from "./model";

export interface Persistence {
  /** The current list. Treat the result as read-only. */
  read(): Promise<State>;
  /**
   * Applies `change` to a private copy and saves the result as one atomic step.
   * `change` must be synchronous and may run more than once; if it throws, nothing is saved.
   */
  mutate<T>(change: (draft: State) => T): Promise<T>;
  isMember(email: string): Promise<boolean>;
}

export class MemoryPersistence implements Persistence {
  constructor(
    protected state: State = emptyState(),
    private members: Set<string> | "everyone" = "everyone",
  ) {}

  async read(): Promise<State> {
    return this.state;
  }

  async mutate<T>(change: (draft: State) => T): Promise<T> {
    const draft = structuredClone(this.state);
    const result = change(draft);
    await this.save(draft);
    this.state = draft;
    return result;
  }

  protected async save(_state: State): Promise<void> {}

  async isMember(email: string): Promise<boolean> {
    return this.members === "everyone" || this.members.has(email);
  }
}

/** Local development: the whole list in one JSON file, replaced atomically on each change. */
export class FilePersistence extends MemoryPersistence {
  private loaded: Promise<void> | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private path: string) {
    super();
  }

  private load(): Promise<void> {
    this.loaded ??= readFile(this.path, "utf8").then(
      (text) => {
        this.state = { ...emptyState(), ...(JSON.parse(text) as Partial<State>) };
      },
      (err: NodeJS.ErrnoException) => {
        if (err.code !== "ENOENT") throw err;
      },
    );
    return this.loaded;
  }

  async read(): Promise<State> {
    await this.load();
    return super.read();
  }

  async mutate<T>(change: (draft: State) => T): Promise<T> {
    await this.load();
    // One change at a time, so two requests cannot overwrite each other's file.
    const run = this.queue.then(() => super.mutate(change));
    this.queue = run.catch(() => undefined);
    return run;
  }

  protected async save(state: State): Promise<void> {
    await mkdir(dirname(this.path), { recursive: true });
    const temp = `${this.path}.${process.pid}.tmp`;
    await writeFile(temp, JSON.stringify(state, null, 2));
    await rename(temp, this.path);
  }
}

const MEMBER_CACHE_MS = 60_000;

/**
 * Firestore layout:
 *   titles/{id}       one StoredTitle (seasons embedded)
 *   series/{id}       one StoredSeries
 *   meta/state        { version, values }; version goes up by one with every change
 *   members/{email}   who may use the app (managed with `npm run member`)
 *
 * The whole list is cached in memory and tagged with the version it was read at, so an
 * unchanged list costs one document read per request instead of one per title.
 */
export class FirestorePersistence implements Persistence {
  private cache: { version: number; state: State } | null = null;
  private memberCache = new Map<string, number>();

  private opened: Promise<Firestore> | null = null;

  /** `connect` runs once, on first use, so nothing touches Google until a request needs it. */
  constructor(private connect: () => Promise<Firestore>) {}

  private db(): Promise<Firestore> {
    return (this.opened ??= this.connect());
  }

  async read(): Promise<State> {
    const db = await this.db();
    const metaRef = db.collection("meta").doc("state");
    const version = ((await metaRef.get()).data()?.version as number | undefined) ?? 0;
    if (this.cache?.version === version) return this.cache.state;
    // A read-only transaction sees titles, series and the version at one instant.
    const fresh = await db.runTransaction(
      async (tx) => {
        const [meta, titles, series] = await Promise.all([
          tx.get(metaRef),
          tx.get(db.collection("titles")),
          tx.get(db.collection("series")),
        ]);
        return {
          version: (meta.data()?.version as number | undefined) ?? 0,
          state: {
            titles: Object.fromEntries(titles.docs.map((d) => [d.id, d.data() as StoredTitle])),
            series: Object.fromEntries(series.docs.map((d) => [d.id, d.data() as StoredSeries])),
            meta: (meta.data()?.values as Record<string, string> | undefined) ?? {},
          } satisfies State,
        };
      },
      { readOnly: true },
    );
    this.cache = fresh;
    return fresh.state;
  }

  async mutate<T>(change: (draft: State) => T): Promise<T> {
    const db = await this.db();
    const metaRef = db.collection("meta").doc("state");
    const out = await db.runTransaction(async (tx) => {
      const meta = await tx.get(metaRef);
      const version = (meta.data()?.version as number | undefined) ?? 0;
      let base: State;
      if (this.cache?.version === version) {
        // Reading meta/state inside the transaction makes Firestore retry this function if
        // anyone else changes the list first, so the cached copy is safe to build on.
        base = this.cache.state;
      } else {
        const [titles, series] = await Promise.all([
          tx.get(db.collection("titles")),
          tx.get(db.collection("series")),
        ]);
        base = {
          titles: Object.fromEntries(titles.docs.map((d) => [d.id, d.data() as StoredTitle])),
          series: Object.fromEntries(series.docs.map((d) => [d.id, d.data() as StoredSeries])),
          meta: (meta.data()?.values as Record<string, string> | undefined) ?? {},
        };
      }

      const draft = structuredClone(base);
      const result = change(draft);

      let writes = 0;
      for (const kind of ["titles", "series"] as const) {
        const before = base[kind] as Record<string, object>;
        const after = draft[kind] as Record<string, object>;
        for (const [id, doc] of Object.entries(after)) {
          if (JSON.stringify(before[id]) !== JSON.stringify(doc)) {
            tx.set(db.collection(kind).doc(id), doc);
            writes++;
          }
        }
        for (const id of Object.keys(before)) {
          if (!(id in after)) {
            tx.delete(db.collection(kind).doc(id));
            writes++;
          }
        }
      }
      const metaChanged = JSON.stringify(base.meta) !== JSON.stringify(draft.meta);
      if (writes === 0 && !metaChanged) return { result, version, state: base };
      tx.set(metaRef, { version: version + 1, values: draft.meta });
      return { result, version: version + 1, state: draft };
    });
    this.cache = { version: out.version, state: out.state };
    return out.result;
  }

  async isMember(email: string): Promise<boolean> {
    const until = this.memberCache.get(email);
    if (until && until > Date.now()) return true;
    const found = (await (await this.db()).collection("members").doc(email).get()).exists;
    // Only a "yes" is remembered, and only briefly, so removing someone takes effect within a minute.
    if (found) this.memberCache.set(email, Date.now() + MEMBER_CACHE_MS);
    else this.memberCache.delete(email);
    return found;
  }
}

const globalForStore = globalThis as unknown as { __ihmPersistence?: Persistence };

export function persistence(): Persistence {
  return (globalForStore.__ihmPersistence ??= open());
}

/** Lets tests swap in a store of their own. */
export function setPersistence(next: Persistence | undefined): void {
  globalForStore.__ihmPersistence = next;
}

function open(): Persistence {
  if (storeMode() === "file") {
    const dir = process.env.DATA_DIR || join(process.cwd(), "data");
    return new FilePersistence(join(dir, "library.json"));
  }
  // Imported only when hosted, so local development never needs Google credentials.
  return new FirestorePersistence(async () => {
    const [{ getFirestore }, { adminApp }] = await Promise.all([
      import("firebase-admin/firestore"),
      import("./firebase"),
    ]);
    return getFirestore(adminApp(), firestoreDatabase());
  });
}
