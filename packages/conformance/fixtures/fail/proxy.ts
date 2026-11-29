import { NextResponse } from "next/server";
export function proxy(req: Request, trialEnded: boolean) {
  if (trialEnded) return NextResponse.redirect(new URL("/upgrade", req.url));
  return NextResponse.next();
}
