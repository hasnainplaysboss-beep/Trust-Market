# Trust Market

UK resale marketplace using Next.js 16, Neon Postgres, Neon Managed Auth, Cloudinary and Stripe.

## Implemented

- Neon Managed Auth sign-up/sign-in and session-gated account, inbox and API routes.
- Listings, offers, UK delivery addresses, private buyer/seller conversations and Cloudinary photo uploads.
- Sellers set a fixed shipping price on each listing. Buyers pay the item, seller-set shipping and the 4.75% buyer protection fee in one Stripe payment.
- Sellers arrange postage directly with their chosen carrier and can share carrier/tracking details with the buyer on the order page. No carrier quote, booking, label or QR-code automation is used.
- Stripe webhook signature verification, payment-event deduplication, order payment confirmation, listing sale and order-linked conversation creation.
- On successful payment, the shipping component becomes eligible for seller withdrawal. Item proceeds remain pending until the buyer confirms receipt and there is no active dispute.
- Stripe Connect direct charges: the connected seller receives the item price and seller-set shipping; the platform collects the buyer-protection application fee. The platform is configured as the Stripe processing-fee collector, so actual Stripe processing fees are deducted from the platform's balance and reduce the platform's net buyer-protection revenue.
- Seller payouts are managed through the seller's full Stripe Dashboard. Stripe balance availability, account eligibility, payout method, bank, country, limits and fees control when a bank payout can complete.
- Disputes pause both shipping and item components; payout webhook failures restore the affected components to eligible status, unless an active dispute still exists.
- GitHub Actions typecheck/build workflow. No Vercel deployment workflow or project connection.

## Stripe configuration

The application accepts both Stripe secret key modes through `STRIPE_SECRET_KEY`:
1. Use an `sk_test_` key for test payments.
2. Use an `sk_live_` key for real customer payments.

Set `STRIPE_WEBHOOK_SECRET` to the signing secret for the webhook endpoint in the same Stripe mode as the API key. Test and live webhook endpoints have different signing secrets. Configure the live webhook to point to `/api/stripe/webhook` and subscribe to the payment, refund, dispute, payout and Accounts v2 events handled by the webhook route. For direct charges, payment and payout events must include connected-account events; Accounts v2 account notifications use thin events.

Set `NEXT_PUBLIC_APP_URL` to the exact app origin used for Stripe return URLs. Never commit secret keys or webhook signing secrets to the repository.

The buyer pays one payment total containing item, seller-set shipping and buyer protection. Shipping is a seller-set price, not a carrier quote. Seller shipping funds are not sent to a carrier by Trust Market. Stripe Connect direct charges create the payment on the connected seller account; the seller receives the item and shipping amount while the platform receives the buyer-protection fee. Stripe processing fees are charged to the platform under the `fees_collector: application` responsibility, so Trust Market's net revenue is the buyer-protection fee minus the actual Stripe processing fee. The platform absorbs any processing fee that exceeds the buyer-protection fee; the seller's item and shipping proceeds are not reduced by Stripe processing fees.

## Database migration

Before using the new manual-shipping checkout, review and apply `database/manual-shipping-split-payouts.sql` to the intended Neon branch using the Neon SQL Editor. Run the entire file as one script; it contains a PL/pgSQL block and is deliberately separate from the simple semicolon-splitting migration runner. Do not apply it to production until the schema has been reviewed and the target branch is confirmed. Existing listings keep a null shipping price and cannot be purchased until the seller enters a price in My Account. Sellers can choose £0 for free shipping.

## Seller payouts and legal readiness

Stripe-hosted Accounts v2 onboarding and full Stripe Dashboard access are used for seller identity verification and payout management. Seller card payments are enabled only when Stripe reports the connected account's card_payments capability as active. Do not describe the product as escrow or promise every seller an instant payout.

**Stripe approval required:** this configuration uses `dashboard: "full"` with `fees_collector: "application"`. Stripe gates this platform-managed fee responsibility behind Connect Sales approval. The code can request the configuration, but seller onboarding/payment processing will not work with this responsibility until Stripe enables it for the Trust Market platform. Existing connected accounts may also need Stripe to approve the responsibility update; the integration never silently creates duplicate accounts.

Before switching production to live mode, verify the Stripe Connect platform and connected-account configuration, finish end-to-end testing with a Stripe test account, configure live and connected-account webhooks, and obtain UK legal review of the marketplace payment-services model. Do not describe the product as escrow or promise every seller an instant payout.

## Setup

1. Copy `.env.example` to `.env.local` and fill the relevant values; never commit secrets.
2. `npm install`
3. Review the SQL against the intended Neon branch schema and apply the separate migration only after explicit approval.
4. Enable Neon Managed Auth on the intended branch and trust the local app origin.
5. `npm run dev`

## Fees

Buyer protection is 4.75% of the agreed item price, including accepted offers. Sellers set the shipping amount on each listing; shipping can be free. Stripe processing fees are paid by the platform and deducted from its buyer-protection revenue, not from seller proceeds.
