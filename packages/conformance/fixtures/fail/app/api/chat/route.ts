import Anthropic from "@anthropic-ai/sdk";
const anthropic = new Anthropic();
export async function POST() {
  const r = await anthropic.messages.create({ model: "claude", max_tokens: 10, system: "You are Will, the FailShift assistant.", messages: [] });
  return Response.json(r);
}
