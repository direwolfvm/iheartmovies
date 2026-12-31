import { BadRequest, jsonBody, optionalBool, respond } from "@/lib/http";
import { removeTitle, updateTitle } from "@/lib/library";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export function PATCH(req: Request, { params }: Ctx) {
  return respond(req, async () => {
    const { id } = await params;
    const body = await jsonBody(req);
    const { seriesId, seriesName } = body;
    if (seriesId !== undefined && seriesId !== null && typeof seriesId !== "string") {
      throw new BadRequest("seriesId must be text or null");
    }
    if (seriesName !== undefined && (typeof seriesName !== "string" || !seriesName.trim())) {
      throw new BadRequest("seriesName must not be empty");
    }
    return updateTitle(id, {
      seen: optionalBool(body, "seen"),
      holiday: optionalBool(body, "holiday"),
      seriesId: seriesId as string | null | undefined,
      seriesName: typeof seriesName === "string" ? seriesName.slice(0, 80) : undefined,
    });
  });
}

export function DELETE(req: Request, { params }: Ctx) {
  return respond(req, async () => removeTitle((await params).id));
}
