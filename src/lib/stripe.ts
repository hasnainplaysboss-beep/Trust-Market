import Stripe from "stripe";

export function stripeClient() {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key || !/^sk_(test|live)_/.test(key)) {
    throw new Error("Stripe is not configured. Set STRIPE_SECRET_KEY to a valid Stripe test or live secret key.");
  }
  return new Stripe(key);
}

export function stripeWebhookSecret() {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret || !secret.startsWith("whsec_")) {
    throw new Error("Stripe webhook signing secret is not configured.");
  }
  return secret;
}
