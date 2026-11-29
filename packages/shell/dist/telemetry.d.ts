import { formatBundleLabel } from "./telemetry-label.js";
export { formatBundleLabel };
export declare function bundleInfo(): Record<string, unknown>;
export declare function bundleLabel(): string;
export type TelemetryShell = {
    apiUrl: string;
    auth: {
        getAccessToken(): Promise<string | null>;
    };
    shellHeader?: string;
    paths: {
        telemetry: string;
    };
};
export declare function reportMobileEvent(shell: TelemetryShell, event: string, meta?: Record<string, unknown>): void;
/** Bind once: `export const report = createTelemetry(shell)` → `report("launch", {...})`. */
export declare function createTelemetry(shell: TelemetryShell): (event: string, meta?: Record<string, unknown>) => void;
