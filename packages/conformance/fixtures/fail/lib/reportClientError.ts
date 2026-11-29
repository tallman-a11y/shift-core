export function reportClientError(p: { message: string }) {
  const body = JSON.stringify(p);
  if (navigator.sendBeacon) navigator.sendBeacon("/api/observability/report", body);
  else void fetch("/api/observability/report", { method: "POST", body, keepalive: true });
}
