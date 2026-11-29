export function verifyCron(request: Request): Response | null {
  const secret = process.env.CRON_SECRET;
  const auth = request.headers.get("authorization");
  if (secret && auth !== `Bearer ${secret}`) return new Response("Unauthorized", { status: 401 });
  return null;
}
