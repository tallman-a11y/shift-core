import { requireCron } from "@allshift/platform/cron";
export async function GET(req: Request) {
  const denied = requireCron(req); if (denied) return denied;
  return Response.json({ ok: true });
}
