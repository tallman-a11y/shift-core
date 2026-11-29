import { adminClient } from "./admin";
export async function getAuthedUser(request: Request) {
  const authHeader = request.headers.get("Authorization") ?? "";
  if (authHeader.startsWith("Bearer ")) {
    const { data } = await adminClient.auth.getUser(authHeader.slice(7));
    if (data.user) return { user: data.user, db: adminClient };
  }
  return { user: null, db: adminClient };
}
