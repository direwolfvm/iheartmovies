import { BadRequest, jsonBody, respond } from "@/lib/http";
import { renameSeries, seriesDetail } from "@/lib/library";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export function GET(req: Request, { params }: Ctx) {
  return respond(req, async () => seriesDetail((await params).id));
}

export function PATCH(req: Request, { params }: Ctx) {
  return respond(req, async () => {
    const { name } = await jsonBody(req);
    if (typeof name !== "string" || !name.trim()) throw new BadRequest("name must not be empty");
    return renameSeries((await params).id, name.slice(0, 80));
  });
}
