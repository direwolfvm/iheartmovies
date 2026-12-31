import { NextResponse } from "next/server";
import { NotFoundError } from "./store";
import { TmdbError } from "./tmdb";

export class BadRequest extends Error {}

/** Runs a route handler and turns thrown errors into JSON responses. */
export async function respond<T>(fn: () => T | Promise<T>): Promise<NextResponse> {
  try {
    return NextResponse.json(await fn(), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Something went wrong";
    const status =
      err instanceof BadRequest ? 400 : err instanceof NotFoundError ? 404 : err instanceof TmdbError ? err.status : 500;
    if (status >= 500) console.error(err);
    return NextResponse.json({ error: message }, { status });
  }
}

export async function jsonBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await req.json();
    if (body && typeof body === "object" && !Array.isArray(body)) return body as Record<string, unknown>;
  } catch {
    // fall through
  }
  throw new BadRequest("Expected a JSON object");
}

export function optionalBool(body: Record<string, unknown>, key: string): boolean | undefined {
  const v = body[key];
  if (v === undefined) return undefined;
  if (typeof v !== "boolean") throw new BadRequest(`${key} must be true or false`);
  return v;
}
