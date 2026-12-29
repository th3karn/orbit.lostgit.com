import { jsonOk, requireAuthenticatedContext } from "@/server/api-context";

export async function GET(request: Request) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) {
    return auth.response;
  }

  return jsonOk(
    {
      invoices: [],
      note: "No provider-issued invoices exist. Preview estimates are never represented as official tax invoices.",
    },
    auth.ctx.requestId,
  );
}
