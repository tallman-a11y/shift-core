const UA_BOT = /bot/i;
export function isLikelyBot(): boolean {
  const ua = navigator.userAgent;
  if (UA_BOT.test(ua)) return true;
  if (window.outerWidth === 0) return true;
  return false;
}
