import WebView from "react-native-webview";
export default function Canvas() {
  return <WebView source={{ uri: "https://testshift.com" }} applicationNameForUserAgent={`TestShiftApp/1.0`} />;
}
