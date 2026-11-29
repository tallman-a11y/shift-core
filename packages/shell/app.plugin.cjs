/**
 * @allshift/shell config plugin. In app.json:
 *
 *   "plugins": [
 *     ["@allshift/shell", { "productName": "RealShift", "capabilities": ["microphone", "speech", "camera", "photos"] }]
 *   ]
 *
 * Writes the Info.plist purpose strings the shell's features reach (only the ones the
 * app has NOT already set: a hand-written, specific string always wins) and
 * ITSAppUsesNonExemptEncryption = false. It does not add other plugins: list expo-iap,
 * expo-speech-recognition and expo-notifications yourself (docs/SHELL.md, "Native setup").
 *
 * Plain CommonJS so `expo prebuild` / EAS load it without a build step.
 */
const DEFAULT_COPY = {
  microphone: ["NSMicrophoneUsageDescription", "Allow <Product> to use your microphone for voice input to Hey Shift."],
  speech: ["NSSpeechRecognitionUsageDescription", "Allow <Product> to recognize your speech for voice input to Hey Shift."],
  camera: ["NSCameraUsageDescription", "Allow <Product> to use your camera to capture photos and documents you upload."],
  photos: ["NSPhotoLibraryUsageDescription", "Allow <Product> to choose photos from your library when you upload them."],
  photosAdd: ["NSPhotoLibraryAddUsageDescription", "Allow <Product> to save photos and documents to your library when you ask it to."],
  location: ["NSLocationWhenInUseUsageDescription", "Allow <Product> to use your location while you use the app."],
  faceId: ["NSFaceIDUsageDescription", "Allow <Product> to use Face ID to sign you in."],
};

/** Pure: the Info.plist after the plugin (exported for tests). */
function applyShellInfoPlist(infoPlist, opts) {
  const out = { ...(infoPlist || {}) };
  const name = opts && opts.productName;
  if (!name) throw new Error("@allshift/shell plugin: productName is required");
  const caps = (opts.capabilities || ["microphone", "speech", "camera", "photos"]);
  for (const cap of caps) {
    const entry = DEFAULT_COPY[cap];
    if (!entry) throw new Error(`@allshift/shell plugin: unknown capability "${cap}"`);
    const [key, copy] = entry;
    const custom = opts.strings && opts.strings[cap];
    if (typeof out[key] !== "string" || !out[key].trim()) out[key] = (custom || copy).replace(/<Product>/g, name);
  }
  if (out.ITSAppUsesNonExemptEncryption === undefined) out.ITSAppUsesNonExemptEncryption = false;
  return out;
}

function withShift(config, opts) {
  let withInfoPlist;
  try {
    ({ withInfoPlist } = require("expo/config-plugins"));
  } catch {
    ({ withInfoPlist } = require("@expo/config-plugins"));
  }
  return withInfoPlist(config, (c) => {
    c.modResults = applyShellInfoPlist(c.modResults, opts || {});
    return c;
  });
}

module.exports = withShift;
module.exports.applyShellInfoPlist = applyShellInfoPlist;
module.exports.DEFAULT_COPY = DEFAULT_COPY;
