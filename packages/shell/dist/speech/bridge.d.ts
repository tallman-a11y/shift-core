import type { ShellConfig } from "../config.js";
type Post = (js: string) => void;
export type SpeechRequest = {
    type: string;
    action: "start";
    id: string;
    lang?: string;
    interimResults?: boolean;
    continuous?: boolean;
} | {
    type: string;
    action: "stop" | "abort" | "permission";
    id: string;
};
/** The module is linked and the OS has a recognizer (Simulator and some Androids don't). */
export declare function speechBridgeAvailable(): boolean;
export type SpeechBridge = {
    handle(msg: unknown): boolean;
    dispose(): void;
};
export declare function createSpeechBridge(shell: Pick<ShellConfig, "bridge" | "speech">, post: Post): SpeechBridge;
export {};
