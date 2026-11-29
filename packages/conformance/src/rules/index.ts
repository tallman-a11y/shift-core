import type { Rule } from "../types";
import { configValid, noWill, supportEmail } from "./brand";
import { checkoutDemoGuard, checkoutShellRefusal, commerceFree, deletionRoute, legalReachable, nativeSignOut, noIpadUa, reportBlock, stampScript, wallExemptsAccount } from "./shell";
import { aiShellAppRule, botShellExempt, cronFailClosed, cronGuarded, demoThrowaway, errorsBotFiltered, fetchBeforeBeacon, fixedOverlayPortals, localCopies, noBearerServiceRole, noPrivateLimiter, singleSendGate, spendRoutesLimited } from "./web";
import { iapProductsMatch, plistPurposeStrings, shellContract } from "./native";
import { deleteCascade, exportCoverage, rlsEnabled } from "./db";

/** Every family rule, in report order. Adding a rule here turns every product red until it complies. */
export const RULES: Rule[] = [
  // brand (always)
  configValid,
  noWill,
  supportEmail,
  // store shell / App Review
  stampScript,
  noIpadUa,
  commerceFree,
  legalReachable,
  deletionRoute,
  wallExemptsAccount,
  nativeSignOut,
  checkoutShellRefusal,
  reportBlock,
  // web platform
  checkoutDemoGuard,
  fixedOverlayPortals,
  demoThrowaway,
  botShellExempt,
  errorsBotFiltered,
  fetchBeforeBeacon,
  cronGuarded,
  cronFailClosed,
  noBearerServiceRole,
  spendRoutesLimited,
  noPrivateLimiter,
  aiShellAppRule,
  singleSendGate,
  rlsEnabled,
  deleteCascade,
  exportCoverage,
  localCopies,
  // native app
  plistPurposeStrings,
  iapProductsMatch,
  shellContract,
];
