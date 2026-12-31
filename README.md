# Trust Market

UK resale marketplace using Next.js 16, Neon Postgres, Neon Managed Auth, Cloudinary and Stripe.

## Implemented

- Neon Managed Auth sign-up/sign-in and session-gated account, inbox and API routes.
- Listings, offers, UK delivery addresses, private buyer/seller conversations and Cloudinary photo uploads.
- Sellers set a fixed shipping price on each listing. Buyers pay the item, seller-set shipping and the 4.79% buyer protection fee in one Stripe-hosted test-mode Checkout.
- Sellers arrange postage directly with their chosen carrier and can share carrier/tracking details with the buyer on the order page. No carrier quote, booking, label or QR-code automation is used.
- Stripe webhook signature verification, payment-event deduplication, order payment confirmation, listing sale and order-linked conversation creation.
- On successful payment, the shipping component becomes eligible for seller withdrawal. Item proceeds remain pending until the buyer confirms receipt and there is no active dispute.
- Seller withdrawals transfer eligible shipping and item components separately to the connected Stripe account, then attempt an Instant Payout with standard payout fallback only when Stripe explicitly reports instant payout is unavailable.
- Disputes pause both shipping and item components; payout webhook failures restore the affected components to eligible status, unless an active dispute still exists.
- GitHub Actions typecheck/build workflow. No Vercel deployment workflow or project connection.

## Stripe test setup

1. Set `STRIPE_SECRET_KEY` to an `sk_test_` key. The application rejects live keys.
2. Configure a Stripe test webhook pointing to `/api/stripe/webhook` and subscribe to `checkout.session.completed`, `checkout.session.expired`, `checkout.session.async_payment_failed`, `payout.paid`, `payout.failed` and `payout.canceled`. For payout reconciliation, enable connected-account events.
3. Put the test webhook signing secret in `STRIPE_WEBHOOK_SECRET`.
4. Set `NEXT_PUBLIC_APP_URL` to the exact local/test app origin.
5. Use Stripe test cards only. Never commit secrets.

The buyer pays one Stripe Checkout total containing item, seller-set shipping and buyer protection. Shipping is a seller-set price, not a carrier quote. Seller shipping funds are not sent to a carrier by Trust Market. A seller withdrawal transfers the shipping component and/or buyer-confirmed item component to the seller's connected account before Stripe initiates the bank payout. Stripe balance availability, account eligibility, payout method, bank, country, limits and fees control when the bank payout can complete.

## Database migration

Before using the new manual-shipping checkout, review and apply `database/manual-shipping-split-payouts.sql` to the intended Neon branch using the Neon SQL Editor. Run the entire file as one script; it contains a PL/pgSQL block and is deliberately separate from the simple semicolon-splitting migration runner. Do not apply it to production until the schema has been reviewed and the target branch is confirmed. Existing listings keep a null shipping price and cannot be purchased until the seller enters a price in My Account. Sellers can choose £0 for free shipping.

## Seller payouts and legal readiness

Stripe Connect Express onboarding and seller-initiated withdrawals are implemented behind the test-mode-only Stripe client. Shipping is eligible after payment; item proceeds become eligible after buyer confirmation and dispute checks. Withdrawals transfer each eligible component to the seller's connected Stripe account and attempt an Instant Payout; if Stripe explicitly reports instant payout is unsupported, the code falls back to a standard payout. The payout ledger records component-level allocations and connected-account payout webhooks reconcile success and failure.

This is not approved for live money. Confirm the Stripe account is a Connect platform, finish test-mode end-to-end testing, configure connected-account webhooks, and obtain UK legal review of the marketplace payment-services model before allowing live keys. Do not describe the product as escrow or promise every seller an instant payout.

The application rejects live Stripe secret keys; this code does not create live accounts, charges, transfers or payouts.

## Setup

1. Copy `.env.example` to `.env.local` and fill the relevant values; never commit secrets.
2. `npm install`
3. Review the SQL against the intended Neon branch schema and apply the separate migration only after explicit approval.
4. Enable Neon Managed Auth on the intended branch and trust the local app origin.
5. `npm run dev`

## Deployment policy

Do not deploy until the owner explicitly approves after code review, database migration review and build checks.

## Fees

Buyer protection is 4.79% of the agreed item price, including accepted offers. Sellers set the shipping amount on each listing; shipping can be free.
