# Trust Market

UK resale marketplace using Next.js 16, Neon Postgres, Neon Managed Auth, Cloudinary and Stripe.

## Implemented

- Neon Managed Auth sign-up/sign-in and session-gated account, inbox and API routes.
- Listings, offers, UK delivery addresses, private buyer/seller conversations and Cloudinary photo uploads.
- Checkout creates a Stripe-hosted **test-mode** card payment for the item price, parcel shipping and the 4.79% buyer protection fee as separate line items.
- Stripe webhook signature verification, payment-event deduplication, order payment confirmation, listing sale and order-linked conversation creation.
- Expired unpaid Stripe Checkout sessions cancel the order and release the listing.
- Seller account shows item proceeds as pending after payment; disputes pause seller funds.
- GitHub Actions typecheck/build workflow. No Vercel deployment workflow or project connection.

## Stripe test setup

1. Set `STRIPE_SECRET_KEY` to an `sk_test_` key. The application rejects live keys.
2. Configure a Stripe test webhook pointing to `/api/stripe/webhook` and subscribe to `checkout.session.completed` and `checkout.session.expired`.
3. Put the test webhook signing secret in `STRIPE_WEBHOOK_SECRET`.
4. Set `NEXT_PUBLIC_APP_URL` to the exact local/test app origin.
5. Use Stripe test cards only. Never commit secrets.

The buyer pays one Stripe Checkout total containing three line items: item, shipping and buyer protection. This first payment milestone does not yet book a carrier label, pay the carrier, transfer money to a seller, or issue a seller payout.

## Shipping integration

The intended integration is Shiptheory so Trust Market can connect carrier accounts for Royal Mail, Evri, InPost and DPD through one API. The provider account and each carrier connection must be enabled and tested first. Carrier services, dimensions/weights, sender address and QR/paperless eligibility vary. A carrier label or QR code is shown in chat only after the provider confirms a real booking and returns the relevant document/code. No fake QR codes or tracking references are generated.

Configure `SHIPTHEORY_EMAIL`, `SHIPTHEORY_PASSWORD` and `SHIPTHEORY_PARTNER_TAG` only after a Shiptheory account and partner arrangement are established. The shipping API is not enabled in this code version.

## Seller payouts and legal readiness

Stripe Connect seller onboarding, transfer release after buyer confirmation, seller-initiated standard/instant payouts, refund automation and reconciliation are not yet enabled. The existing Stripe account must be confirmed as a Connect platform, and the UK legal, contractual, chargeback, refund and seller-funds flow must be reviewed before enabling delayed transfers. Do not describe the product as escrow or promise that Instant Payout is available to every seller.

No live Stripe resources, charges, transfers or payouts are created by this repository update.

## Setup

1. Copy `.env.example` to `.env.local` and fill the relevant values; never commit secrets.
2. `npm install`
3. Review the SQL against the intended Neon branch schema, then `npm run db:migrate` only after explicit approval.
4. Enable Neon Managed Auth on the intended branch and trust the local app origin.
5. `npm run dev`

## Deployment policy

Do not connect this repository to Vercel or deploy until the owner explicitly approves after code review and build checks.

## Fees

Buyer protection is 4.79% of the agreed item price, including accepted offers. Current shipping estimates are Small £4.99, Medium £6.99 and Large £9.99. These are configured checkout amounts, not live carrier quotes.
