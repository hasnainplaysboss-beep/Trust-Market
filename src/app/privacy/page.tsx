import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy | Trust Market",
  description: "How Trust Market collects, uses and protects personal information.",
};

const sections = [
  {
    title: "1. Who we are",
    body: (
      <>
        <p>Trust Market is a trading name operated by <strong>[INSERT FULL REGISTERED LEGAL BUSINESS NAME]</strong>, company number <strong>[INSERT COMPANY NUMBER]</strong>, whose registered office is <strong>[INSERT REGISTERED OFFICE ADDRESS]</strong> (the “Controller”, “we”, “us” or “our”).</p>
        <p>For privacy questions or requests, contact <strong>[INSERT PRIVACY CONTACT EMAIL]</strong>. Do not launch with these placeholders still present.</p>
      </>
    ),
  },
  {
    title: "2. Personal information we collect",
    body: (
      <>
        <p>Depending on how you use Trust Market, we may collect:</p>
        <ul>
          <li>Account details such as username, display name, email address and profile photo.</li>
          <li>Listing information, item photographs, offers, reviews and other content you submit.</li>
          <li>Buyer and seller messages, including image attachments sent in chat.</li>
          <li>Order information, item prices, shipping choices, buyer delivery addresses, seller dispatch/return addresses, parcel weights and dimensions, tracking details and transaction status.</li>
          <li>Payment and payout administration records, such as payment confirmations, amounts, dates and references. We do not intend to store full card details.</li>
          <li>Support requests, reports, dispute information and communications with us.</li>
          <li>Technical information such as IP address, device/browser information, log data and essential cookie/session data.</li>
        </ul>
      </>
    ),
  },
  {
    title: "3. Why we use your information",
    body: (
      <>
        <p>We use personal information to create and secure accounts; publish and manage listings; connect buyers and sellers; provide messaging; process and administer orders; coordinate shipping; manage reviews, reports and disputes; provide customer support; prevent fraud and misuse; comply with legal obligations; and maintain and improve the service.</p>
        <p>We rely on the appropriate lawful basis for each use, which may include performing a contract with you, our legitimate interests, complying with legal obligations, or your consent where consent is required.</p>
      </>
    ),
  },
  {
    title: "4. Who we share information with",
    body: (
      <>
        <p>We share information only where needed to operate Trust Market, fulfil a transaction, protect users or meet legal requirements. Service providers may include:</p>
        <ul>
          <li><strong>Neon</strong> — database and authentication infrastructure.</li>
          <li><strong>Cloudinary</strong> — storage and delivery of listing, profile and chat images.</li>
          <li><strong>Stripe</strong> — payment services where Stripe is enabled for a transaction, and related payment administration.</li>
          <li>Shipping and delivery providers (including the connected shipping-label platform), where sender, recipient, parcel and tracking information is needed to quote, book and deliver an item.</li>
          <li>Professional advisers, regulators, law enforcement or other parties where disclosure is legally required or necessary to protect rights and safety.</li>
        </ul>
        <p>We do not sell personal information to advertisers. We require service providers to protect information and use it only for their contracted purposes.</p>
      </>
    ),
  },
  {
    title: "5. Buyer and seller visibility",
    body: (
      <p>Your username, profile information, listings, reviews and content you choose to publish may be visible to other users or the public. Messages are intended for the participants in the relevant conversation and authorised Trust Market administrators who need access for support, safety or dispute handling. Do not put sensitive personal information in public listings or messages.</p>
    ),
  },
  {
    title: "6. International transfers",
    body: (
      <p>Some service providers may process information outside the United Kingdom. Where personal information is transferred internationally, we will use a lawful transfer mechanism and appropriate safeguards where required by UK data protection law. The specific locations and safeguards should be confirmed against the providers and account configuration actually used.</p>
    ),
  },
  {
    title: "7. How long we keep information",
    body: (
      <p>We keep information only for as long as reasonably necessary for the purposes described in this notice, including account operation, transaction records, disputes, fraud prevention and legal/accounting requirements. Different records may have different retention periods. We will delete or anonymise information when it is no longer needed, unless we must retain it by law. A documented retention schedule must be completed before launch.</p>
    ),
  },
  {
    title: "8. Your rights",
    body: (
      <>
        <p>Depending on the circumstances, you may have the right to request access to your personal information, correction, erasure, restriction, portability, or to object to certain processing. Where we rely on consent, you can withdraw it. These rights are subject to legal conditions and exemptions.</p>
        <p>Contact <strong>[INSERT PRIVACY CONTACT EMAIL]</strong> to make a request. You can also complain to the Information Commissioner's Office (ICO) at <a href="https://ico.org.uk/make-a-complaint/">ico.org.uk/make-a-complaint</a>.</p>
      </>
    ),
  },
  {
    title: "9. Security",
    body: (
      <p>We use appropriate technical and organisational measures intended to protect personal information, including access controls and service-provider security features. No online service can be guaranteed completely secure. Please use a strong, unique password and contact us promptly if you suspect unauthorised access to your account.</p>
    ),
  },
  {
    title: "10. Cookies and similar technologies",
    body: (
      <p>Trust Market uses cookies or similar technologies needed for sign-in, session management and security. If we introduce analytics, advertising or other non-essential cookies, we will provide the required information and obtain consent before using them where the law requires it. This section must be checked against the actual production cookie inventory before launch.</p>
    ),
  },
  {
    title: "11. Children",
    body: (
      <p>Trust Market is not intended for children under 18. Do not create an account if you are under 18. If you believe a child has provided personal information, contact us so we can investigate and take appropriate steps.</p>
    ),
  },
  {
    title: "12. Changes to this notice",
    body: (
      <p>We may update this notice when our service or legal obligations change. We will publish the updated version on this page and update the “Last updated” date. Where a change materially affects users, we will provide an appropriate notice.</p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <article className="legal-page">
      <p className="eyebrow">TRUST MARKET · LEGAL</p>
      <h1>Privacy Policy</h1>
      <p className="legal-updated">Draft for review · Last updated: 31 December 2026</p>
      <p>This notice explains how Trust Market collects, uses, stores and shares personal information when you use our website and services.</p>
      {sections.map((section) => (
        <section key={section.title}>
          <h2>{section.title}</h2>
          {section.body}
        </section>
      ))}
      <aside className="legal-notice">
        <strong>Launch checklist:</strong> This is a working draft, not a confirmed statement of every live data flow. Replace all bracketed details, verify the providers and international transfer arrangements actually used, set a retention schedule, check the cookie inventory, and obtain a UK GDPR review before launch.
      </aside>
    </article>
  );
}
