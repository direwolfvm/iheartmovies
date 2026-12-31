import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError, requireMember, setVerifier } from "@/lib/auth";
import { assertSafeEnvironment } from "@/lib/env";
import { respond } from "@/lib/http";
import { emptyState } from "@/lib/model";
import { MemoryPersistence, setPersistence } from "@/lib/persistence";

const request = (token?: string) =>
  new Request("http://test/api/library", { headers: token ? { Authorization: `Bearer ${token}` } : {} });

const GOOD = "a-long-enough-test-token";

beforeEach(() => {
  setPersistence(new MemoryPersistence(emptyState(), new Set(["parent@example.com"])));
  setVerifier(async (token) => {
    if (token === GOOD) return { uid: "u1", email: "parent@example.com" };
    if (token === GOOD + "-stranger") return { uid: "u2", email: "stranger@example.com" };
    throw new HttpError(401, "Please sign in again.");
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  setPersistence(undefined);
  setVerifier(undefined);
});

describe("hosted sign-in", () => {
  beforeEach(() => {
    vi.stubEnv("AUTH_MODE", "");
  });

  it("refuses a request with no token", async () => {
    await expect(requireMember(request())).rejects.toMatchObject({ status: 401 });
  });

  it("refuses a token that does not verify", async () => {
    await expect(requireMember(request("not-the-right-token-at-all"))).rejects.toMatchObject({ status: 401 });
  });

  it("refuses a verified account that is not a member", async () => {
    await expect(requireMember(request(GOOD + "-stranger"))).rejects.toMatchObject({ status: 403 });
  });

  it("lets a member in", async () => {
    expect(await requireMember(request(GOOD))).toEqual({ uid: "u1", email: "parent@example.com" });
  });

  it("answers 401 as JSON and never runs the handler", async () => {
    const handler = vi.fn(() => ({ secret: true }));
    const res = await respond(request(), handler);
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Please sign in." });
    expect(handler).not.toHaveBeenCalled();
  });

  it("hides the details of an unexpected server error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await respond(request(GOOD), () => {
      throw new Error("database password is hunter2");
    });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Something went wrong on the server." });
  });
});

describe("local shortcuts", () => {
  it("skips sign-in in dev mode", async () => {
    vi.stubEnv("AUTH_MODE", "dev");
    expect(await requireMember(request())).toMatchObject({ uid: "local" });
  });

  it("are refused on Cloud Run", () => {
    vi.stubEnv("K_SERVICE", "iheartmovies");
    vi.stubEnv("AUTH_MODE", "dev");
    expect(() => assertSafeEnvironment()).toThrow(/refused on Cloud Run/);
    vi.stubEnv("AUTH_MODE", "");
    vi.stubEnv("STORE", "file");
    expect(() => assertSafeEnvironment()).toThrow(/refused on Cloud Run/);
  });

  it("hosted mode needs its sign-in settings", () => {
    vi.stubEnv("AUTH_MODE", "");
    vi.stubEnv("STORE", "");
    vi.stubEnv("FIREBASE_TENANT_ID", "");
    vi.stubEnv("FIREBASE_API_KEY", "");
    expect(() => assertSafeEnvironment()).toThrow(/FIREBASE_TENANT_ID is required/);
  });
});
