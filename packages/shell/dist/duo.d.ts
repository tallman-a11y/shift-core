import { decideCanvasHome, tabletFrom } from "./duo-rules.js";
export { decideCanvasHome, tabletFrom };
export declare function isTablet(): boolean;
/** THE single switch: every caller (root layout, tabs layout, push routing) goes through this. */
export declare function usesCanvas(shell: {
    phoneDuo: boolean;
}): boolean;
