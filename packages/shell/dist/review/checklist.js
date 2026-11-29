/**
 * The App Review configuration checklist as data + a pure checker. No React Native:
 * run it from an app's tests (node / vitest) or from @allshift/conformance.
 *
 * Sources: AgentShift build2/mobile lib/reviewConfig.test.ts (generalised), the family
 * store-shell standard (memory feedback_shift_store_shell_standard #6: purpose strings
 * for every capability the WebView can reach, or ASC rejects the upload), RealShift
 * main app.json / eas.json (approved 1.1.0, 1.1.1 with the Android submit profile).
 */
/** Info.plist purpose-string key for each capability. */
export const PURPOSE_KEYS = {
    microphone: "NSMicrophoneUsageDescription",
    speech: "NSSpeechRecognitionUsageDescription",
    camera: "NSCameraUsageDescription",
    photos: "NSPhotoLibraryUsageDescription",
    photosAdd: "NSPhotoLibraryAddUsageDescription",
    location: "NSLocationWhenInUseUsageDescription",
    faceId: "NSFaceIDUsageDescription",
};
/** Default purpose strings: "<Product>" is substituted. Specific beats generic — edit per app. */
export const DEFAULT_PURPOSE_COPY = {
    microphone: "Allow <Product> to use your microphone for voice input to Hey Shift.",
    speech: "Allow <Product> to recognize your speech for voice input to Hey Shift.",
    camera: "Allow <Product> to use your camera to capture photos and documents you upload.",
    photos: "Allow <Product> to choose photos from your library when you upload them.",
    photosAdd: "Allow <Product> to save photos and documents to your library when you ask it to.",
    location: "Allow <Product> to use your location while you use the app.",
    faceId: "Allow <Product> to use Face ID to sign you in.",
};
/** What a canvas shell can reach: the mic + recognizer (Hey Shift, speech bridge) and WebView file inputs. */
export const CANVAS_SHELL_CAPABILITIES = ["microphone", "speech", "camera", "photos"];
/** Native modules (app.json plugins) per shell feature. */
export const FEATURE_PLUGINS = {
    canvas: [], // react-native-webview autolinks; no config plugin
    iap: ["expo-iap"],
    speech: ["expo-speech-recognition"],
    push: ["expo-notifications"],
    updates: [], // expo-updates needs `updates.url` + runtimeVersion, not a plugin entry
    router: ["expo-router"],
};
function pluginNames(expo) {
    return (expo.plugins ?? []).map((p) => (Array.isArray(p) ? p[0] : p));
}
function pluginOptions(expo, name) {
    for (const p of expo.plugins ?? []) {
        if (Array.isArray(p) && p[0] === name)
            return p[1] ?? null;
    }
    return null;
}
/**
 * The purpose string iOS will show for a capability: Info.plist, else the plugin that
 * writes it (expo-speech-recognition, expo-image-picker, expo-audio, expo-location).
 */
export function purposeString(expo, cap) {
    const plist = (expo.ios?.infoPlist ?? {});
    const direct = plist[PURPOSE_KEYS[cap]];
    if (typeof direct === "string" && direct.trim())
        return direct;
    const from = (plugin, key) => {
        const v = pluginOptions(expo, plugin)?.[key];
        return typeof v === "string" && v.trim() ? v : null;
    };
    switch (cap) {
        case "microphone":
            return from("expo-speech-recognition", "microphonePermission") ?? from("expo-audio", "microphonePermission") ?? from("expo-av", "microphonePermission");
        case "speech":
            return from("expo-speech-recognition", "speechRecognitionPermission");
        case "camera":
            return from("expo-image-picker", "cameraPermission") ?? from("expo-camera", "cameraPermission");
        case "photos":
            return from("expo-image-picker", "photosPermission") ?? from("expo-media-library", "photosPermission");
        case "photosAdd":
            return from("expo-media-library", "savePhotosPermission");
        case "location":
            return from("expo-location", "locationWhenInUsePermission");
        case "faceId":
            return from("expo-local-authentication", "faceIDPermission");
    }
}
/** Every problem App Review / App Store Connect would trip on, as plain sentences. Empty = pass. */
export function checkAppConfig(app, opts) {
    const problems = [];
    const expo = app.expo ?? {};
    const ios = (expo.ios ?? {});
    const plist = (ios.infoPlist ?? {});
    const plugins = pluginNames(expo);
    const caps = opts.capabilities ?? (opts.features.includes("canvas") ? CANVAS_SHELL_CAPABILITIES : []);
    for (const cap of caps) {
        const s = purposeString(expo, cap);
        if (!s)
            problems.push(`Info.plist ${PURPOSE_KEYS[cap]} is missing (${cap}); ASC rejects the upload without it`);
        else if ((opts.purposeNamesProduct ?? true) && !s.includes(opts.productName))
            problems.push(`${PURPOSE_KEYS[cap]} should name ${opts.productName}: "${s}"`);
    }
    if (plist.ITSAppUsesNonExemptEncryption !== false)
        problems.push("Info.plist ITSAppUsesNonExemptEncryption must be false (export compliance prompt otherwise)");
    for (const f of opts.features)
        for (const p of FEATURE_PLUGINS[f])
            if (!plugins.includes(p))
                problems.push(`app.json plugins is missing "${p}" (${f})`);
    if (opts.features.includes("iap")) {
        const v = app.pkg?.dependencies?.["expo-iap"];
        if (v && v !== "5.0.1")
            problems.push(`expo-iap is "${v}"; the family ships it pinned at 5.0.1 (RealShift's approved build)`);
        const bundle = typeof ios.bundleIdentifier === "string" ? ios.bundleIdentifier : null;
        if (opts.bundlePrefixedSkus && bundle)
            for (const sku of opts.skus ?? [])
                if (!sku.startsWith(`${bundle}.`))
                    problems.push(`IAP product "${sku}" doesn't start with the bundle id ${bundle}`);
    }
    if (opts.features.includes("canvas") && app.pkg && !app.pkg.dependencies?.["react-native-webview"])
        problems.push("react-native-webview is not a dependency (the canvas)");
    if (opts.features.includes("speech") && app.pkg && !app.pkg.dependencies?.["expo-speech-recognition"])
        problems.push("expo-speech-recognition is not a dependency (the speech bridge)");
    if (opts.features.includes("updates")) {
        const rv = expo.runtimeVersion;
        if (!(typeof rv === "object" && rv?.policy === "appVersion"))
            problems.push('runtimeVersion must be { "policy": "appVersion" } so an OTA never reaches a binary it was not built for');
        const url = expo.updates?.url;
        if (!url)
            problems.push("app.json updates.url is missing (expo-updates)");
    }
    if (ios.supportsTablet !== true)
        problems.push("ios.supportsTablet must be true (the iPad canvas)");
    if (ios.buildNumber !== undefined)
        problems.push(`ios.buildNumber is hand-set ("${String(ios.buildNumber)}"); EAS owns it (appVersionSource remote + autoIncrement)`);
    if (app.eas) {
        const cli = (app.eas.cli ?? {});
        if (cli.appVersionSource !== "remote")
            problems.push('eas.json cli.appVersionSource must be "remote"');
        const prod = (app.eas.build ?? {}).production;
        if (!prod?.autoIncrement)
            problems.push("eas.json build.production.autoIncrement must be true");
        if (opts.features.includes("updates") && prod?.channel !== "production")
            problems.push('eas.json build.production.channel must be "production" (OTAs publish to it)');
        if (opts.androidSubmit) {
            const android = (app.eas.submit ?? {}).production?.android;
            if (!android?.serviceAccountKeyPath)
                problems.push("eas.json submit.production.android.serviceAccountKeyPath is missing (Play submit)");
            if (android && !android.track)
                problems.push('eas.json submit.production.android.track is missing (RealShift ships "internal" first)');
        }
    }
    return problems;
}
