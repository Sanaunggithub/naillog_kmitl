import type { Metadata } from "next";
import { LegalDocumentPage, type LegalSection } from "@/features/legal/components/LegalDocumentPage";

export const metadata: Metadata = { title: "Terms of Use · Naillog" };

const SECTIONS: LegalSection[] = [
  {
    heading: "1. Who may use Naillog",
    body: "Naillog is available only to hospital personnel who received an invitation from an authorised administrator. Accounts are personal and must not be shared.",
  },
  {
    heading: "2. Clinical use",
    body: "Use Naillog only for the hospital work you are authorised to do. Patient photos may be captured only after valid patient consent has been recorded.",
  },
  {
    heading: "3. Account security",
    body: "Keep your password confidential and sign out on shared devices. Report suspected unauthorised access to your hospital administrator immediately.",
  },
  {
    heading: "4. Records and auditing",
    body: "Changes to patient records and administrative settings are recorded in an audit log, together with your user, role, hospital, time and device details.",
  },
  {
    heading: "5. Changes to these terms",
    body: "When these terms change, the version number changes. New sign-ups record the version they accepted.",
  },
];

export default function TermsRoute() {
  return <LegalDocumentPage sections={SECTIONS} title="Terms of Use" />;
}
