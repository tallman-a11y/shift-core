'use strict';

// src/cron.ts
var enc = new TextEncoder();
function timingSafeEqualString(a, b) {
  const x = enc.encode(a);
  const y = enc.encode(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
function isAuthorizedCron(authorization, secret) {
  if (!secret) return false;
  return timingSafeEqualString(authorization ?? "", `Bearer ${secret}`);
}
function envSecret() {
  const p = globalThis.process;
  return p?.env?.CRON_SECRET;
}
function requireCron(req, opts = {}) {
  const secret = opts.secret === void 0 ? envSecret() : opts.secret;
  if (!secret) {
    (opts.log ?? console.error)("[cron-auth] CRON_SECRET is not set \u2014 rejecting cron request");
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isAuthorizedCron(req.headers.get("authorization"), secret)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null;
}
function createCronGuard(opts) {
  const routeFor = (name) => `${opts.routePrefix ?? "/api/cron"}/${name}`;
  const send = async (a) => {
    try {
      await opts.alert(a);
    } catch {
    }
  };
  class CronFailures {
    count = 0;
    first = null;
    name;
    constructor(name) {
      this.name = name;
    }
    /** Record a per-item failure. Accepts a PostgrestError-like or any thrown value. */
    add(err, context) {
      this.count++;
      if (this.first === null) {
        const msg = typeof err === "string" ? err : err?.message ?? String(err);
        this.first = context ? `${context}: ${msg}` : msg;
      }
    }
    /** Alert once (count + first message) if anything failed. */
    async flush() {
      if (this.count === 0) return;
      await send({
        level: "error",
        source: "cron",
        route: routeFor(this.name),
        message: `[cron/${this.name}] ${this.count} per-item quer${this.count === 1 ? "y" : "ies"} failed \u2014 first: ${this.first}`
      });
    }
  }
  async function cronQueryFailed(name, message, stack) {
    await send({ level: "error", source: "cron", route: routeFor(name), message: `[cron/${name}] query failed: ${message}`, stack: stack ?? null });
    return Response.json({ error: message }, { status: 500 });
  }
  async function runCron(name, body) {
    try {
      return await body();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await send({
        level: "error",
        source: "cron",
        route: routeFor(name),
        message: `[cron/${name}] unhandled error: ${message}`,
        stack: err instanceof Error ? err.stack ?? null : null
      });
      return Response.json({ error: message }, { status: 500 });
    }
  }
  return { CronFailures, cronQueryFailed, runCron };
}

exports.createCronGuard = createCronGuard;
exports.isAuthorizedCron = isAuthorizedCron;
exports.requireCron = requireCron;
exports.timingSafeEqualString = timingSafeEqualString;
