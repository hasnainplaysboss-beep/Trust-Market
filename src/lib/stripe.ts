import Stripe from "stripe";
export function stripeClient() {
  const key=process.env.STRIPE_SECRET_KEY;
  if(!key) throw new Error("Stripe is not configured. Add test-mode STRIPE_SECRET_KEY.");
  if(!key.startsWith("sk_test_")) throw new Error("Trust Market is configured for test mode only. A live Stripe key is blocked.");
  return new Stripe(key);
}