export function isNativeShell(ua: string) { return /iPad|iPhone/.test(ua); }
export function isShellUA(ua: string) { return ua.includes("FailShiftApp"); }
