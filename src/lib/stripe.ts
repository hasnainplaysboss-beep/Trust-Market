import Stripe from 'stripe';

// Snapshot webhooks and v1 PaymentIntent calls use the SDK's pinned stable API version.
// Accounts v2 account creation/retrieval uses its documented preview version per request.
export const STRIPE_API_VERSION = '2026-12-16.endive' as Stripe.LatestApiVersion;
export const STRIPE_V2_API_VERSION = '2026-12-16.preview';
export const STRIPE_V2_LINK_API_VERSION = '2026-12-16.endive';

let cachedClient: Stripe | null = null;

export function stripeClient(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key || !/^(sk_test_|rk_test_)/.test(key)) {
    throw new Error('Stripe sandbox is not configured. Set STRIPE_SECRET_KEY to an sk_test_ or rk_test_ key. Live keys are deliberately rejected.');
  }
  if (!cachedClient) {
    cachedClient = new Stripe(key, {
      apiVersion: STRIPE_API_VERSION,
      maxNetworkRetries: 2,
      timeout: 20000,
    });
  }
  return cachedClient;
}

export function stripeAppBaseUrl(requestOrigin: string): string {
  const previewUrl = process.env.VERCEL_ENV === 'preview' && process.env.VERCEL_URL
    ? 'https://' + process.env.VERCEL_URL
    : null;
  const url = new URL(previewUrl || process.env.NEXT_PUBLIC_APP_URL?.trim() || requestOrigin);
  if (url.protocol !== 'https:' || ['localhost', '127.0.0.1', '::1'].includes(url.hostname)) {
    throw new Error('Stripe-hosted onboarding requires an HTTPS preview or production URL. Configure NEXT_PUBLIC_APP_URL or use a secure tunnel; localhost URLs are not accepted.');
  }
  return url.origin;
}

export function stripePublishableKey(): string {
  const key = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim();
  if (!key || !key.startsWith('pk_test_')) {
    throw new Error('Stripe sandbox publishable key is missing. Set NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY to a pk_test_ key.');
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