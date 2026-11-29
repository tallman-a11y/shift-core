import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Platform, Text, View } from "react-native";
import { parseMarkdownLite } from "./parse.js";
const MONO = Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" });
function renderInline(inline) {
    return inline.map((n, k) => {
        if (n.t === "bold")
            return _jsx(Text, { style: { fontWeight: "700" }, children: n.s }, k);
        if (n.t === "italic")
            return _jsx(Text, { style: { fontStyle: "italic" }, children: n.s }, k);
        if (n.t === "code")
            return _jsx(Text, { style: { fontFamily: MONO, fontSize: 13 }, children: n.s }, k);
        return n.s;
    });
}
export function MarkdownText({ text, style }) {
    const blocks = parseMarkdownLite(text);
    return (_jsx(View, { style: { gap: 6 }, children: blocks.map((b, key) => {
            if (b.t === "h")
                return _jsx(Text, { style: [style, { fontWeight: "700", marginTop: 6 }], children: renderInline(b.inline) }, key);
            if (b.t === "li") {
                return (_jsxs(View, { style: { flexDirection: "row", paddingLeft: 4 }, children: [_jsx(Text, { style: [style, { width: b.marker.length > 1 ? 22 : 14 }], children: b.marker }), _jsx(Text, { style: [style, { flex: 1 }], children: renderInline(b.inline) })] }, key));
            }
            return _jsx(Text, { style: style, children: renderInline(b.inline) }, key);
        }) }));
}
export default MarkdownText;
