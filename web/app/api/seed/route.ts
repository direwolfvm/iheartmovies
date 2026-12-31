import { respond } from "@/lib/http";
import { seed } from "@/lib/library";

export const dynamic = "force-dynamic";

export function POST(req: Request) {
  return respond(async () => {
    const force = new URL(req.url).searchParams.get("force") === "1";
    const { seeded, added } = await seed(force);
    return { seeded, added };
  });
}
