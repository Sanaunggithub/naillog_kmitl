import type { Metadata } from "next";
import { LegalDocumentPage, type LegalSection } from "@/features/legal/components/LegalDocumentPage";

export const metadata: Metadata = { title: "Privacy Policy · Naillog" };

const SECTIONS: LegalSection[] = [
  {
    heading: "1. Information we collect about users",
    body: "Your name, title, gender, phone number, national ID or passport number, medical licence number (doctors only), hospital email addresses, roles, and sign-in activity.",
  },
  {
    heading: "2. Patient information",
    body: "Patient records, photos and notes belong to the hospital that created them. They are visible only to authorised users of that hospital and are never shared with other hospitals.",
  },
  {
    heading: "3. How information is used",
    body: "Information is used to operate Naillog, verify identity, control access, send account emails, and keep the audit and access logs that hospitals are required to maintain.",
  },
  {
    heading: "4. Storage and retention",
    body: "Data is stored on servers operated for the hospitals using Naillog. Deleted items are soft-deleted so that they can be restored and audited, and backups are kept according to the configured retention policy.",
  },
  {
    heading: "5. Contact",
    body: "For questions about your personal information, contact your hospital administrator.",
  },
];

export default function PrivacyRoute() {
  return <LegalDocumentPage sections={SECTIONS} title="Privacy Policy" />;
}
