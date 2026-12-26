import { PortalShell } from "@/components/PortalShell";

export default function PrivacyPage() {
  return <PortalShell><section className="portal-content">
    <p className="portal-kicker">TEDxMEC</p>
    <h1>Privacy</h1>
    <p>Registration uses your Google account identity and the details you submit, including your contact number, ticket information and payment proof. This information is stored in TEDxMEC’s Supabase project for registration, payment review and event check-in.</p>
    <p>Access to attendee details and uploaded payment documents is limited by account role and database access rules. The public site exposes ticket information and a seat count, not attendee records.</p>
    <p>For questions about your registration data, contact <a href="mailto:reachtedxmec@gmail.com">reachtedxmec@gmail.com</a>.</p>
  </section></PortalShell>;
}
