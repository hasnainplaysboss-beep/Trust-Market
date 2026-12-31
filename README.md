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
2. Configure a Stripe test webhook pointing to `/api/stripe/webhook` and subscribe to `checkout.session.completed`, `checkout.session.expired`, `checkout.session.async_payment_failed`, `payout.paid`, `payout.failed` and `payout.canceled`. For payout reconciliation, enable connected-account events.
3. Put the test webhook signing secret in `STRIPE_WEBHOOK_SECRET`.
4. Set `NEXT_PUBLIC_APP_URL` to the exact local/test app origin.
5. Use Stripe test cards only. Never commit secrets.

The buyer pays one Stripe Checkout total containing three line items: item, shipping and buyer protection. This first payment milestone does not yet book a carrier label, pay the carrier, transfer money to a seller, or issue a seller payout.

## Shipping integration

The Shiptheory adapter now retrieves live rates for the buyer's chosen carrier, verifies the selected service and price again before Stripe checkout, and can book a paid order using the seller's saved dispatch address and listing weight. After Shiptheory confirms a booking and returns its real PDF label, the label is stored on the order and shared in the private chat; the seller can then mark the parcel as dispatched. Failed bookings do not create a fake label or tracking number.

Set `SHIPTHEORY_EMAIL`, `SHIPTHEORY_PASSWORD` and `SHIPTHEORY_PARTNER_TAG` after creating a Shiptheory account and obtaining the marketplace partner tag. Connect the required carrier accounts and configure optional `SHIPTHEORY_PACKAGE_SMALL_ID`, `SHIPTHEORY_PACKAGE_MEDIUM_ID` and `SHIPTHEORY_PACKAGE_LARGE_ID` values to match package IDs in that account. Each seller must save a dispatch address in Account Settings, and each listing must include its packed weight and dimensions. Carrier service availability and rates depend on the connected account. Shiptheory documents its label response as a base64 PDF; it does not promise a separate paperless QR code for every carrier/service. Trust Market only displays a separate QR code if a provider actually returns one.

## Seller payouts and legal readiness

Stripe Connect Express onboarding and seller-initiated withdrawals are implemented behind the test-mode-only Stripe client. After buyer confirmation and dispute checks, a seller withdrawal request transfers the item proceeds to the seller's connected account and attempts an Instant Payout; if Stripe explicitly reports instant payout is unsupported, the code falls back to a standard payout. The payout ledger and connected-account payout webhooks support idempotency and failure reconciliation.

This is not approved for live money. Confirm the Stripe account is a Connect platform, finish test-mode end-to-end testing, configure connected-account webhooks, and obtain UK legal review of the delayed-funds model and marketplace payment-services obligations before allowing live keys. Stripe eligibility, available balance, bank, country, limits and fees determine payout speed. Do not describe the product as escrow or promise every seller an instant payout.

The application rejects live Stripe secret keys; this code does not create live accounts, charges, transfers or payouts.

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
