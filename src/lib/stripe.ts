import Stripe from "stripe";

export function stripeClient() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || !key.startsWith("sk_test_")) {
    throw new Error("Trust Market test checkout requires an sk_test_ Stripe secret key. Live keys are blocked.");
  }
  return new Stripe(key);
}

export function stripeWebhookSecret() {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !secret.startsWith("whsec_")) {
    throw new Error("Stripe test webhook secret is not configured.");
  }
  return secret;
}
