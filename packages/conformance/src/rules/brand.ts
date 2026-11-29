import { validatePlatformConfig } from "@allshift/platform/config";
import type { Ctx } from "../ctx";
import type { Finding, Rule } from "../types";

export const FAMILY_SUPPORT_EMAIL = "support@allshiftai.com";

/**
 * "Will" used as the assistant's NAME (never the English modal verb). Tyler 11/13: the
 * assistant is Shift ("Hey Shift"); Will is the internal persona / TTS voice only.
 */
const WILL_NAME_RES: RegExp[] = [
  /\b(?:Hey|hey|Hi|hi|Ask|ask|Meet|meet|I'm|I’m|I am|named|called|Talk to|talk to|Tell|tell|Thanks|thanks|Thank you|with|from)\s+Will\b(?!\s+(?:be|you|not|need|have|get|go|see|take|make|help|let|show|keep|send|stay|work|come|start|try|run|appear|continue|only|also|still|now|then|soon|never|always|update|receive|open|happen|load|charge|expire|apply|return|remain|change|include|cost|require|use|create|add|remove|lose|count|sync)\b)/,
  /\bWill(?:'s|’s)\b/,
  /(?:^|[\s"'(\[])Will:\s/,
  /\bWill\s+(?:here|says|said|thinks|noticed|suggests|is listening|is thinking|is typing|is here|speaking)\b/,
  /\b[Yy]ou are Will\b/,
  /\bthe Will (?:assistant|companion|concierge)\b/i,
];

export function willNameIn(text: string): boolean {
  if (text.trim() === "Will") return true;
  return WILL_NAME_RES.some((re) => re.test(text));
}

function scanWill(ctx: Ctx, files: string[], rule: string): Finding[] {
  const out: Finding[] = [];
  for (const file of files) {
    for (const s of ctx.strings(file)) {
      if (!willNameIn(s.text)) continue;
      // The TTS voice id is internal (ElevenLabs voice "Will"), never shown or spoken as a name.
      if (/^(?:prop|attr):(?:voice|voiceId|voice_id|voiceName|ttsVoice|tts|speaker_voice)$/.test(s.context ?? s.kind)) continue;
      out.push({
        rule,
        file,
        line: s.line,
        message: `"${s.text.slice(0, 80)}" names the assistant Will`,
        fix: 'The assistant is Shift ("Hey Shift"); Will is internal only. Rename it, or allowlist an internal-only string (a TTS voice id) with the reason.',
      });
    }
  }
  return out;
}

export const configValid: Rule = {
  id: "config/valid",
  title: "definePlatform config is valid and uses the family support inbox",
  profiles: ["brand"],
  severity: "error",
  why: "Every module reads its product specifics from the config; a typo there silently turns shell detection or IAP grants off.",
  run(ctx) {
    const findings: Finding[] = validatePlatformConfig(ctx.opts.platformConfig).map((p) => ({
      rule: "config/valid",
      file: "<platformConfig>",
      message: p,
      fix: "Fix the field in the product's lib/platform.ts definePlatform({...}).",
    }));
    if (ctx.config.supportEmail !== FAMILY_SUPPORT_EMAIL) {
      findings.push({
        rule: "config/valid",
        file: "<platformConfig>",
        message: `supportEmail is ${ctx.config.supportEmail}`,
        fix: `All user-facing contact is ${FAMILY_SUPPORT_EMAIL} (family rule).`,
      });
    }
    return { findings };
  },
};

export const noWill: Rule = {
  id: "brand/no-will",
  title: 'No "Will" as the assistant\'s name in outward copy or prompts',
  profiles: ["brand"],
  severity: "error",
  why: 'The assistant is Shift and the wake word is "Hey Shift" (Tyler 11/13). Will is the internal persona and TTS voice name.',
  run(ctx) {
    const findings = scanWill(ctx, ctx.sourceFiles(), "brand/no-will");
    if (ctx.mobileRoot) findings.push(...scanWill(ctx, ctx.mobileFiles(), "brand/no-will"));
    return { findings };
  },
};

const MAIL_RE = /\b(?:mailto:)?([a-z0-9._%+-]+)@([a-z0-9.-]+\.[a-z]{2,})\b/gi;
const SYSTEM_LOCALS = /^(?:no-?reply|notifications?|notify|alerts?|mail|bounces?|postmaster|mailer|dmarc|system|ops|e?sign|fax|leads?|inbound|reply|replies|hello|team)$/i;

export const supportEmail: Rule = {
  id: "brand/support-email",
  title: "User-facing contact addresses are the family support inbox",
  profiles: ["brand"],
  severity: "warn",
  why: "All user-facing contact is support@allshiftai.com (family rule); a product-specific inbox nobody reads breaks the App Store support promise.",
  run(ctx) {
    const findings: Finding[] = [];
    const want = ctx.config.supportEmail;
    const files = [...ctx.appDirs().flatMap((d) => ctx.walk(d)), ...ctx.walk("components")].filter((f) => !/\/api\//.test(f));
    for (const file of Array.from(new Set(files))) {
      for (const s of ctx.strings(file)) {
        for (const m of s.text.matchAll(MAIL_RE)) {
          const addr = `${m[1]}@${m[2]}`.toLowerCase();
          if (addr === want || SYSTEM_LOCALS.test(m[1]) || /example\.(?:com|org)$|\.test$|\.local$/.test(m[2])) continue;
          if (!/(?:allshift|realshift|agentshift|fundshift|lendshift|groundshift|ableshift)/.test(m[2])) continue;
          findings.push({ rule: "brand/support-email", file, line: s.line, message: `contact address ${addr}`, fix: `Use ${want} for anything a user can read.` });
        }
      }
    }
    return { findings };
  },
};
