import Anthropic from "@anthropic-ai/sdk";
import { limiter } from "@/lib/rateLimit";
import { getRateLimitKey, rateLimitResponse } from "@allshift/platform/rate-limit";
import { shell } from "@/lib/platform";
const anthropic = new Anthropic();
export async function POST(req: Request) {
  const rl = await limiter.check(getRateLimitKey(req, "u"), { limit: 20, windowMs: 60_000 });
  if (!rl.allowed) return rateLimitResponse(rl.resetAt);
  const system = "You are Shift." + (shell.isShellRequest(req.headers) ? shell.appRule : "");
  const r = await anthropic.messages.create({ model: "claude", max_tokens: 10, system, messages: [] });
  return Response.json(r);
}
