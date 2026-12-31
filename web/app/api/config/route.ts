import { NextResponse } from "next/server";
import { authMode } from "@/lib/env";
import type { PublicConfig } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Public sign-in settings. The client key only works for the sign-in APIs. */
export function GET() {
  const config: PublicConfig = {
    authMode: authMode(),
    apiKey: process.env.FIREBASE_API_KEY ?? "",
    tenantId: process.env.FIREBASE_TENANT_ID ?? "",
  };
  return NextResponse.json(config, { headers: { "Cache-Control": "no-store" } });
}
