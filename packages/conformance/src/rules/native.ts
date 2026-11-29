import type { Ctx } from "../ctx";
import type { Finding, Rule } from "../types";

function mobileJson(ctx: Ctx, file: string): Record<string, unknown> | null {
  if (!ctx.exists(`<mobile>/${file}`)) return null;
  try {
    return JSON.parse(ctx.read(`<mobile>/${file}`)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function mobileDeps(ctx: Ctx): Set<string> {
  const pkg = mobileJson(ctx, "package.json") as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> } | null;
  return new Set(Object.keys({ ...(pkg?.dependencies ?? {}), ...(pkg?.devDependencies ?? {}) }));
}

/** The app config text (app.json + app.config.*) — purpose strings and plugin props live here. */
function appConfigText(ctx: Ctx): { file: string; text: string } | null {
  for (const f of ["app.json", "app.config.ts", "app.config.js", "app.config.json"]) {
    if (ctx.exists(`<mobile>/${f}`)) return { file: `<mobile>/${f}`, text: ["app.json", "app.config.ts", "app.config.js", "app.config.json"].map((x) => ctx.read(`<mobile>/${x}`)).join("\n") };
  }
  return null;
}

/** Capability → [Info.plist key, expo plugin props that generate it]. */
const PURPOSE: Record<string, [string, string[]]> = {
  camera: ["NSCameraUsageDescription", ["cameraPermission"]],
  photos: ["NSPhotoLibraryUsageDescription", ["photosPermission"]],
  microphone: ["NSMicrophoneUsageDescription", ["microphonePermission", "recordAudioAndroid"]],
  speech: ["NSSpeechRecognitionUsageDescription", ["speechRecognitionPermission"]],
  location: ["NSLocationWhenInUseUsageDescription", ["locationWhenInUsePermission", "locationAlwaysAndWhenInUsePermission"]],
  contacts: ["NSContactsUsageDescription", ["contactsPermission"]],
  calendar: ["NSCalendarsUsageDescription", ["calendarPermission"]],
  faceid: ["NSFaceIDUsageDescription", ["faceIDPermission"]],
};

const NEEDS: Array<[string, string[], string]> = [
  ["react-native-webview", ["camera", "photos", "microphone"], "the WebView can open the file picker, the camera and getUserMedia"],
  ["expo-speech-recognition", ["speech", "microphone"], "on-device speech recognition"],
  ["expo-image-picker", ["photos", "camera"], "the image picker"],
  ["expo-camera", ["camera"], "the camera"],
  ["expo-av", ["microphone"], "audio recording"],
  ["expo-audio", ["microphone"], "audio recording"],
  ["expo-location", ["location"], "location"],
  ["expo-contacts", ["contacts"], "contacts"],
  ["expo-calendar", ["calendar"], "calendars"],
  ["expo-local-authentication", ["faceid"], "Face ID"],
];

export const plistPurposeStrings: Rule = {
  id: "native/plist-purpose-strings",
  title: "Info.plist purpose strings exist for every capability the app (and its WebView) can reach",
  profiles: ["native-app"],
  severity: "error",
  why: "App Store Connect rejects the upload without them (eas submit hides the error), and a WebView file input reaches the camera and photo library.",
  run(ctx) {
    if (!ctx.mobileRoot) return { findings: [], skipped: "no mobileRoot" };
    const cfg = appConfigText(ctx);
    if (!cfg) return { findings: [{ rule: "native/plist-purpose-strings", file: "<mobile>/app.json", message: "no app.json / app.config", fix: "Point mobileRoot at the Expo app." }] };
    const deps = mobileDeps(ctx);
    const findings: Finding[] = [];
    const reported = new Set<string>();
    for (const [dep, caps, what] of NEEDS) {
      if (!deps.has(dep)) continue;
      for (const cap of caps) {
        const [key, props] = PURPOSE[cap];
        if (reported.has(key)) continue;
        const present = new RegExp(`["']?${key}["']?\\s*:\\s*["'\`][^"'\`]{8,}`).test(cfg.text) || props.some((p) => new RegExp(`["']?${p}["']?\\s*:\\s*["'\`][^"'\`]{8,}`).test(cfg.text));
        if (!present) {
          reported.add(key);
          findings.push({ rule: "native/plist-purpose-strings", file: cfg.file, message: `${dep} (${what}) needs ${key}`, fix: `Add ios.infoPlist.${key} (a sentence saying why) or the plugin's ${props[0]} prop.` });
        }
      }
    }
    return { findings };
  },
};

export const iapProductsMatch: Rule = {
  id: "iap/products-match",
  title: "IAP product ids match between the mobile app, the web code and the platform config",
  profiles: ["native-app", "store-shell"],
  severity: "error",
  why: "An id the server does not know is a 400 on a paid purchase; an id the app never offers is dead config (product ids can never be reused in ASC).",
  run(ctx) {
    const apple = ctx.config.apple;
    if (!apple) return { findings: [], skipped: "no apple config (no in-app purchase)" };
    const want = new Set(Object.keys(apple.products));
    const prefix = `${apple.bundleId}.`;
    const findIds = (files: string[]) => {
      const ids = new Map<string, string>();
      for (const f of files) for (const s of ctx.strings(f)) if (s.text.startsWith(prefix) && /^[a-z0-9._-]+$/i.test(s.text) && s.text.split(".").length > apple.bundleId.split(".").length + 1) ids.set(s.text, f);
      return ids;
    };
    const findings: Finding[] = [];
    const web = findIds(ctx.sourceFiles());
    for (const [id, f] of web) if (!want.has(id)) findings.push({ rule: "iap/products-match", file: f, message: `web code names ${id}, which the platform config does not sell`, fix: "Add it to definePlatform({ apple.products }) or remove it." });
    if (ctx.mobileRoot) {
      const deps = mobileDeps(ctx);
      const mobile = findIds(ctx.mobileFiles());
      const hasIap = ["expo-iap", "react-native-iap", "expo-in-app-purchases", "react-native-purchases"].some((d) => deps.has(d));
      if (!mobile.size && !hasIap) return { findings, info: ["the mobile binary carries no in-app purchase library"] };
      for (const [id, f] of mobile) if (!want.has(id)) findings.push({ rule: "iap/products-match", file: f, message: `the app offers ${id}, which the server does not know (a paid purchase would 400)`, fix: "Add it to the platform config, or stop offering it." });
      for (const id of want) if (!mobile.has(id)) findings.push({ rule: "iap/products-match", file: "<platformConfig>", message: `${id} is configured but the app never offers it`, fix: "Offer it in the app's product list, or drop it from the config." });
    }
    return { findings };
  },
};

export const shellContract: Rule = {
  id: "native/shell-contract",
  title: "The app sends the configured UA token and the x-shift-shell header",
  profiles: ["native-app", "store-shell"],
  requireAllProfiles: true,
  severity: "error",
  why: "The web only knows it is in the shell through these tells; a renamed token turns the commerce-free render off.",
  run(ctx) {
    if (!ctx.mobileRoot) return { findings: [], skipped: "no mobileRoot" };
    const files = ctx.mobileFiles();
    const all = files.map((f) => ctx.read(f)).join("\n");
    const findings: Finding[] = [];
    if (!/react-native-webview/.test(all)) return { findings, skipped: "the app has no WebView shell" };
    if (!all.includes(ctx.config.shell.uaToken)) findings.push({ rule: "native/shell-contract", file: "<mobile>", message: `no applicationNameForUserAgent carrying ${ctx.config.shell.uaToken}`, fix: `Set applicationNameForUserAgent={\`${ctx.config.shell.uaToken}/\${version}\`} on the canvas WebView.` });
    if (!all.includes(ctx.config.shell.header)) findings.push({ rule: "native/shell-contract", file: "<mobile>", message: `API calls never send ${ctx.config.shell.header}`, fix: `Send ${ctx.config.shell.header}: ios|android on every API request.` });
    return { findings };
  },
};
