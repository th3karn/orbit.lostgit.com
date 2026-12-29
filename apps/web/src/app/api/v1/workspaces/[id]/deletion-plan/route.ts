import { jsonOk, requireAuthenticatedContext } from "@/server/api-context";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuthenticatedContext(request);
  if (!auth.ok) return auth.response;
  const { id } = await context.params;
  return jsonOk(
    {
      workspaceId: id,
      consequences: [
        "Stops compute and releases active reservations",
        "Deletes Orbit-owned workspace volume only after explicit confirmation",
        "Never deletes or modifies the original GitHub repository or local developer directories",
      ],
      confirmationPhraseRequired: "DELETE WORKSPACE",
    },
    auth.ctx.requestId,
  );
}
