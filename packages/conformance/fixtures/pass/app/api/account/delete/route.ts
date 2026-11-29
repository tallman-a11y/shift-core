import { resolveAuthedUser } from "@allshift/platform/auth";
export async function POST(req: Request) {
  const { user } = await resolveAuthedUser(req, deps);
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  return Response.json({ ok: true });
}
declare const deps: never;
