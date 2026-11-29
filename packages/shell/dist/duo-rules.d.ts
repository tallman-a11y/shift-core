/** Pure halves of ./duo (no React Native), re-exported from the root entry. */
export declare function decideCanvasHome(phoneDuo: boolean, tablet: boolean): boolean;
export declare function tabletFrom(facts: {
    os: string;
    isPad?: boolean;
    width: number;
    height: number;
    deviceType?: "tablet" | "phone" | "other" | null;
}): boolean;
