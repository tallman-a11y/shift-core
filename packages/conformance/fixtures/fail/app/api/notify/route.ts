import twilio from "twilio";
export async function POST() { await twilio("a", "b").messages.create({ to: "+1", from: "+1", body: "hi" }); return Response.json({ ok: true }); }
