import { Link } from 'react-router-dom'
import { ShieldCheck } from 'lucide-react'
import { Notice } from '../components/ui.jsx'

export default function Privacy() {
  return (
    <div className="container privacy-page section">
      <header className="privacy-hero">
        <p className="privacy-eyebrow"><ShieldCheck size={16} aria-hidden="true" /> PROTECTION OF PERSONAL INFORMATION ACT</p>
        <h1>Privacy at Mandi</h1>
        <p className="privacy-intro">This notice explains what personal information the Mandi marketplace handles, why it is used, and how to ask about it.</p>
        <p className="privacy-version">Notice version 1.0</p>
      </header>

      <Notice kind="info">
        This is a draft privacy notice, not a confirmation of POPIA compliance or legal advice. Before launch, the marketplace operator must complete the contact and retention details below, confirm service providers and lawful grounds, and have the notice reviewed.
      </Notice>

      <div className="privacy-sections">
        <section className="card privacy-section">
          <h2>Who is responsible for your information?</h2>
          <p>Under POPIA, the responsible party is the person or organisation that decides why and how personal information is processed. These details must be completed by the marketplace operator before Mandi is used publicly.</p>
          <dl className="privacy-details">
            <div><dt>Responsible party</dt><dd>[Add the operator's registered legal name and address]</dd></div>
            <div><dt>Information Officer</dt><dd>[Add the Information Officer's name and contact details]</dd></div>
            <div><dt>Privacy requests</dt><dd>[Add an email address or postal address for privacy requests]</dd></div>
          </dl>
        </section>

        <section className="card privacy-section">
          <h2>What information does Mandi handle?</h2>
          <ul>
            <li><strong>Account information:</strong> name, email address, account role and a password hash. Passwords are not stored as plain text.</li>
            <li><strong>Seller information:</strong> business name, tax ID and a demo bank-account placeholder entered during seller registration. Do not enter real bank details in this demo field.</li>
            <li><strong>Marketplace activity:</strong> products and reviews, cart contents, order items, shipping address, order status and refund or dispute details.</li>
            <li><strong>Browser storage:</strong> the app stores the sign-in token, cart and selected currency in your browser's local storage.</li>
            <li><strong>Payment information:</strong> when real Stripe payments are configured, Stripe processes payment details. Mandi does not intentionally store full card numbers or security codes. Demo checkout does not charge a card.</li>
          </ul>
        </section>

        <section className="card privacy-section">
          <h2>Why is it used and who may receive it?</h2>
          <p>Information is used to create and secure accounts, operate the marketplace, process orders and disputes, deliver purchases, provide support and maintain necessary business records. The operator must identify and document the lawful grounds that apply to each purpose.</p>
          <p>Order details, including the delivery address and items ordered, are shared with the relevant seller so they can fulfil the order. Payment details are handled by Stripe for real card payments. If email notifications are configured, relevant contact and order information is sent through the configured email provider. Hosting, database and other service providers must be identified by the operator.</p>
          <p>Some providers may process information outside South Africa. The operator must identify those providers and ensure any cross-border transfers have appropriate safeguards.</p>
        </section>

        <section className="card privacy-section">
          <h2>How is information protected and retained?</h2>
          <p>Passwords are hashed before storage, and account access is controlled by user roles. The app uses browser local storage for its sign-in token, cart and currency preference. No system can guarantee absolute security, so use a unique password and sign out on shared devices.</p>
          <dl className="privacy-details">
            <div><dt>Retention period</dt><dd>[Set retention periods for accounts, orders, seller records and disputes]</dd></div>
            <div><dt>Hosting and storage locations</dt><dd>[Identify database, hosting and email providers and their processing locations]</dd></div>
          </dl>
          <p>The operator should retain information only for documented purposes and applicable legal obligations, then securely dispose of it when it is no longer needed.</p>
        </section>

        <section className="card privacy-section">
          <h2>Your rights and privacy requests</h2>
          <p>POPIA provides rights relating to personal information, subject to applicable conditions. You may ask to access or correct information, object to certain processing, or request deletion where appropriate. You can update your profile name and avatar in <Link to="/profile">your profile</Link>. For other requests, contact the Information Officer using the details above.</p>
          <p>You may also lodge a complaint with South Africa's Information Regulator. The operator should provide the current official contact details and request-handling process before launch.</p>
        </section>

        <section className="card privacy-section">
          <h2>Changes to this notice</h2>
          <p>If this notice changes, Mandi will update its version. When you create an account, the app records the date and version of the notice you acknowledged.</p>
          <p className="privacy-back"><Link to="/register">Create an account</Link> or <Link to="/">return to the marketplace</Link>.</p>
        </section>
      </div>
    </div>
  )
}
