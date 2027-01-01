import Stripe from 'stripe';

// Keep the SDK on a pinned stable API version. Accounts v2 and Account Links
// use their separately documented versions on the individual requests.
export const STRIPE_API_VERSION = '2026-12-16.endive' as Stripe.LatestApiVersion;
export const STRIPE_V2_API_VERSION = '2026-12-16.preview';
export const STRIPE_V2_LINK_API_VERSION = '2026-12-16.endive';

type StripeMode = 'test' | 'live';
let cachedClient: Stripe | null = null;
let cachedKey: string | null = null;

function configuredSecretKey(): string {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key || !/^(sk|rk)_(test|live)_/.test(key)) {
    throw new Error('Stripe is not configured. Set STRIPE_SECRET_KEY to a valid Stripe test (sk_test_/rk_test_) or live (sk_live_/rk_live_) secret key.');
  }
  return key;
}

export function stripeMode(): StripeMode {
  const key = configuredSecretKey();
  return key.includes('_live_') ? 'live' : 'test';
}

export function stripeClient(): Stripe {
  const key = configuredSecretKey();
  // Recreate the SDK client if a deployment/runtime changes its configured key.
  if (!cachedClient || cachedKey !== key) {
    cachedClient = new Stripe(key, {
      apiVersion: STRIPE_API_VERSION,
      maxNetworkRetries: 2,
      timeout: 20000,
    });
    cachedKey = key;
  }
  return cachedClient;
}

export function stripeAppBaseUrl(requestOrigin: string): string {
  const previewUrl = process.env.VERCEL_ENV === 'preview' && process.env.VERCEL_URL
    ? 'https://' + process.env.VERCEL_URL
    : null;
  const url = new URL(previewUrl || process.env.NEXT_PUBLIC_APP_URL?.trim() || requestOrigin);
  if (url.protocol !== 'https:' || ['localhost', '127.0.0.1', '::1'].includes(url.hostname)) {
    throw new Error('Stripe-hosted onboarding requires an HTTPS preview or production URL. Configure NEXT_PUBLIC_APP_URL; localhost URLs are not accepted.');
  }
  return url.origin;
}

export function stripePublishableKey(): string {
  const key = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim();
  const mode = stripeMode();
  const expectedPrefix = mode === 'live' ? 'pk_live_' : 'pk_test_';
  if (!key || !key.startsWith(expectedPrefix)) {
    throw new Error(`Stripe ${mode} mode requires NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY to start with ${expectedPrefix}.`);
  }
  return key;
}

export function stripeWebhookSecret(): string {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret || !secret.startsWith('whsec_')) {
    throw new Error('Stripe snapshot webhook signing secret is not configured.');
  }
  return secret;
}

export function stripeThinWebhookSecret(): string {
  const secret = process.env.STRIPE_THIN_WEBHOOK_SECRET?.trim();
  if (!secret || !secret.startsWith('whsec_')) {
    throw new Error('Stripe thin-event webhook signing secret is not configured.');
  }
  return secret;
}
