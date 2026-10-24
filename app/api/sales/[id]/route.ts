import { jsonError } from "@/lib/http";
import { getSaleDetail } from "@/lib/store/repository";
import { requireAuth } from "@/lib/auth/session";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAuth(request);
    const { id } = await context.params;
    return Response.json(await getSaleDetail(id));
  } catch (error) {
    return jsonError(error);
  }
}
