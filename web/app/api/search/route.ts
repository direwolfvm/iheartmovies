import { respond } from "@/lib/http";
import { searchTmdb } from "@/lib/library";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return respond(req, async () => {
    const q = new URL(req.url).searchParams.get("q") ?? "";
    return { results: await searchTmdb(q.slice(0, 100)) };
  });
}
