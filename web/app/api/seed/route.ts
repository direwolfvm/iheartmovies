import { respond } from "@/lib/http";
import { seed } from "@/lib/library";

export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return respond(req, () => seed(new URL(req.url).searchParams.get("force") === "1"));
}
