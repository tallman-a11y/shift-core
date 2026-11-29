/**
 * Renders parseMarkdownLite (./parse) with react-native Text/View. Same output as
 * RealShift main components/MarkdownText.tsx (source), so a swap is a pure refactor.
 */
import type { ReactNode } from "react";
import { Platform, Text, View, type StyleProp, type TextStyle } from "react-native";
import { parseMarkdownLite, type Inline } from "./parse.js";

const MONO = Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" });

function renderInline(inline: Inline[]): ReactNode[] {
  return inline.map((n, k) => {
    if (n.t === "bold") return <Text key={k} style={{ fontWeight: "700" }}>{n.s}</Text>;
    if (n.t === "italic") return <Text key={k} style={{ fontStyle: "italic" }}>{n.s}</Text>;
    if (n.t === "code") return <Text key={k} style={{ fontFamily: MONO, fontSize: 13 }}>{n.s}</Text>;
    return n.s;
  });
}

export function MarkdownText({ text, style }: { text: string; style?: StyleProp<TextStyle> }) {
  const blocks = parseMarkdownLite(text);
  return (
    <View style={{ gap: 6 }}>
      {blocks.map((b, key) => {
        if (b.t === "h") return <Text key={key} style={[style, { fontWeight: "700", marginTop: 6 }]}>{renderInline(b.inline)}</Text>;
        if (b.t === "li") {
          return (
            <View key={key} style={{ flexDirection: "row", paddingLeft: 4 }}>
              <Text style={[style, { width: b.marker.length > 1 ? 22 : 14 }]}>{b.marker}</Text>
              <Text style={[style, { flex: 1 }]}>{renderInline(b.inline)}</Text>
            </View>
          );
        }
        return <Text key={key} style={style}>{renderInline(b.inline)}</Text>;
      })}
    </View>
  );
}

export default MarkdownText;
