// src/checkout.ts
var SHELL_CHECKOUT_MESSAGE = "Subscriptions in the app are made through the App Store.";
var APPLE_BILLED_MESSAGE = "This plan is billed through the App Store. Manage it in your Apple ID settings.";
function shellCheckoutRefusal(shell, req) {
  if (!shell.isShellRequest(req.headers)) return null;
  return Response.json({ error: SHELL_CHECKOUT_MESSAGE }, { status: 403 });
}
function appleBilledRefusal(billingSource) {
  if (billingSource !== "apple") return null;
  return Response.json({ error: APPLE_BILLED_MESSAGE }, { status: 409 });
}

export { APPLE_BILLED_MESSAGE, SHELL_CHECKOUT_MESSAGE, appleBilledRefusal, shellCheckoutRefusal };
