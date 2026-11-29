import { NextResponse } from "next/server";
const ALWAYS = ["/privacy", "/terms", "/settings", "/api/account/delete", "/login"];
export function proxy(req: Request & { nextUrl: URL }, trialEnded: boolean) {
  if (trialEnded && !ALWAYS.some((p) => req.nextUrl.pathname.startsWith(p))) return NextResponse.redirect(new URL("/upgrade", req.url));
  return NextResponse.next();
}
