# Trust Market

UK resale marketplace foundation using Next.js 16, Neon Postgres, Neon Managed Auth and Stripe test-mode primitives.

## Implemented foundation
- Neon Managed Auth email/password sign-up and sign-in.
- Listings stored in Postgres; authenticated listing creation; public browse/search.
- Offer creation and conversation initiation API endpoints.
- Account page with seller listings and order history.
- Checkout calculation: item price + parcel shipping (£4.99 / £6.99 / £9.99) + 2.5% buyer protection. Stripe PaymentIntent creation requires a test secret.
- Signed Stripe webhook records successful test payment and order idempotently.

## Setup
1. Copy `.env.example` to `.env.local` and fill values; never commit secrets.
2. `npm install`
3. `npm run db:migrate`
4. `npm run dev`

Enable Managed Auth on the existing Neon branch and trust the local/production app origins in Neon Auth settings. Configure custom SMTP before production use.

## Not launch-ready
This repository does not claim escrow, wallet, carrier labels, tracking, automatic delivery confirmation, seller transfers/payouts, admin dispute resolution, reviews UI, promotions checkout, or complete offer/chat UI. Database foundations and some endpoints exist, but real provider integrations and tests remain. Checkout currently creates a Stripe PaymentIntent only; it does not transfer seller funds or book shipping. No fake QR labels or tracking are generated.

Stripe code rejects live secret keys. Use test keys only. Stripe Connect configuration, seller onboarding, transfer release rules, refunds/disputes and carrier APIs must be completed and tested before enabling purchases. Do not describe pending transfers as escrow.

## Deployment policy
Do not connect this repository to Vercel or deploy until the owner explicitly approves after code review and build checks.