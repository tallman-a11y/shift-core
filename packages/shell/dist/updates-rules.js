/** Pure halves of ./updates (no native modules). */
export function withCap(p, ms) {
    let timer;
    return Promise.race([
        p.finally(() => { if (timer)
            clearTimeout(timer); }),
        new Promise((r) => { timer = setTimeout(() => r(null), ms); }),
    ]);
}
/** isNew is false when the background downloader already stored this update — still not the running bundle, so reload. */
export function shouldReload(fetched, runningUpdateId) {
    if (!fetched)
        return false;
    const m = fetched.manifest;
    const target = m && typeof m === "object" && typeof m.id === "string" ? m.id : null;
    return !!fetched.isNew || (!!target && target !== runningUpdateId);
}
