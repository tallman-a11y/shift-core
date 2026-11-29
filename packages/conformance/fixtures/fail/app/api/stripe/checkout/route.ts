import Stripe from "stripe";
const stripe = new Stripe("sk");
export async function POST() {
  const s = await stripe.checkout.sessions.create({ mode: "subscription" });
  return Response.json({ url: s.url });
}
