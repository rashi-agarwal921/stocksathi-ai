import { jsonError } from "@/lib/http";
import { getDashboard } from "@/lib/store/repository";
import { requireAuth } from "@/lib/auth/session";

export async function GET(request: Request) {
  try {
    await requireAuth(request);
    return Response.json(await getDashboard());
  } catch (error) {
    return jsonError(error);
  }
}
