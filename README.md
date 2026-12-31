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

## Manual marketplace operations

Trust Market does not charge buyers or transfer seller funds automatically. Buyers reserve an item and receive an order reference; an administrator verifies receipt of payment outside the application and confirms the order in `/admin`. Sellers then book postage directly with their selected carrier and enter the tracking number and any carrier label URL on the order page. Buyers confirm receipt in their order page. After completion, an administrator pays the seller outside the application and records the payment reference in the admin centre. Disputes pause seller funds pending a human decision. Refunds, if approved, are also carried out manually outside the application.

Promotion requests are paid manually. An administrator activates an approved request for seven days after confirming receipt. Seller carrier preferences control the carrier options shown at checkout. These carrier settings do not book labels or provide carrier tracking automatically.

The buyer protection fee is 4.79% of the agreed item price, including accepted offers. Shipping is calculated by parcel size: Small £4.99, Medium £6.99, Large £9.99.


## Photo uploads and messaging

Listing photos, profile pictures and chat image attachments use signed Cloudinary uploads. Configure `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` in the application environment before enabling uploads. The signing endpoint requires a signed-in user and scopes uploaded images into a user-specific Trust Market folder. Each buyer/seller conversation is a separate listing thread; the inbox shows the other participant's username, profile photo, latest message preview and listing context. Chat supports text and Cloudinary image attachments, with participant-only message reads and writes.
