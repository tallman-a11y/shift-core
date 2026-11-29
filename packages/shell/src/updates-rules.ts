/** Pure halves of ./updates (no native modules). */
export function withCap<T>(p: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    p.finally(() => { if (timer) clearTimeout(timer); }),
    new Promise<null>((r) => { timer = setTimeout(() => r(null), ms); }),
  ]);
}

/** isNew is false when the background downloader already stored this update — still not the running bundle, so reload. */
export function shouldReload(fetched: { isNew?: boolean; manifest?: unknown } | null, runningUpdateId: string | null | undefined): boolean {
  if (!fetched) return false;
  const m = fetched.manifest as { id?: unknown } | null | undefined;
  const target = m && typeof m === "object" && typeof m.id === "string" ? m.id : null;
  return !!fetched.isNew || (!!target && target !== runningUpdateId);
}
