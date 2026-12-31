# Trust Market

UK resale marketplace foundation using Next.js 16, Neon Postgres, Neon Managed Auth and Stripe test-mode primitives.

## Implemented in this repository
- Email/password sign-up and sign-in via Neon Managed Auth.
- Session-gated account and inbox routes; API handlers check sessions.
- Postgres-backed listing creation and public browse/search.
- Offer submission, seller accept/decline endpoint, conversation creation and messaging endpoints/UI.
- UK address create/list API and account order/listing views.
- Checkout amount calculation: item + parcel shipping (£4.99 / £6.99 / £9.99) + 4.79% buyer protection. Stripe PaymentIntent creation is test-key-only.
- Signed Stripe webhook records successful test payment and order idempotently.
- Dispute opening pauses a pending transfer record; reviews endpoint permits both parties after an order is completed.
- GitHub Actions typecheck/build workflow. No Vercel deployment workflow or project connection.

## Setup
1. Copy `.env.example` to `.env.local` and fill values; never commit secrets.
2. `npm install`
3. Review the SQL against the existing Neon branch schema, then `npm run db:migrate`.
4. Enable Managed Auth on the intended Neon branch and trust the local app origin.
5. `npm run dev`

## Still not launch-ready
There is no complete checkout UI/payment confirmation, Stripe Connect seller onboarding or transfer release, seller payout dashboard, actual carrier booking/QR labels/tracking, delivery confirmation, admin dispute console and listing-removal/transfer-destination view, promotion payment flow, profile/address settings UI, full offer management UI, or end-to-end test coverage. Existing API/database foundations are not a substitute for these complete flows. Checkout route currently creates a Stripe PaymentIntent only; it does not release seller funds or book shipping. No fake QR labels or tracking are generated.

Stripe code rejects live secret keys. Use test keys only. Stripe Connect configuration, seller onboarding, transfer release rules, refunds/disputes and carrier APIs must be completed and tested before enabling purchases. Do not describe pending transfers as escrow.

## Deployment policy
Do not connect this repository to Vercel or deploy until the owner explicitly approves after code review and build checks.