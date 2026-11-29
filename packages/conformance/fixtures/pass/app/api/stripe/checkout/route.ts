import Stripe from "stripe";
import { shellCheckoutRefusal } from "@allshift/platform/checkout";
import { demoPaymentsBlocked } from "@allshift/platform/demo";
import { shell } from "@/lib/platform";
const stripe = new Stripe("sk");
export async function POST(req: Request) {
  const refused = shellCheckoutRefusal(shell, req); if (refused) return refused;
  const blocked = await demoPaymentsBlocked(db, "u"); if (blocked) return blocked;
  const s = await stripe.checkout.sessions.create({ mode: "subscription" });
  return Response.json({ url: s.url });
}
declare const db: never;
