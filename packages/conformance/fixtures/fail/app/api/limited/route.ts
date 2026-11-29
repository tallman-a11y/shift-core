const hits = new Map<string, { count: number }>();
export async function POST() { return Response.json({ n: hits.size }); }
