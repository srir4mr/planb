import type { Metadata } from "next";
import { RequireAccount } from "@/components/garage/require-account";
import { SettingsScreen } from "@/components/garage/screens/settings";

export const metadata: Metadata = { title: "Settings" };

export default function Page() {
  return (
    <RequireAccount>
      <SettingsScreen />
    </RequireAccount>
  );
}
