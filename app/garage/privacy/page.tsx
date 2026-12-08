import type { Metadata } from "next";
import { PrivacyScreen } from "@/components/garage/screens/privacy";

export const metadata: Metadata = { title: "Privacy notice", description: "How Plan B Garage collects, uses and protects your data (DPDP Act 2023)." };

/** Public: must be readable before sign-in (linked from the consent screen). */
export default function Page() {
  return <PrivacyScreen />;
}
