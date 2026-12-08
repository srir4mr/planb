import { Suspense } from "react";
import type { Metadata } from "next";
import { RequireAccount } from "@/components/garage/require-account";
import { UpgradeScreen } from "@/components/garage/screens/upgrade";
import { Spinner } from "@/components/garage/ui";

export const metadata: Metadata = { title: "Pro" };

export default function Page() {
  return (
    <RequireAccount>
      <Suspense fallback={<Spinner />}>
        <UpgradeScreen />
      </Suspense>
    </RequireAccount>
  );
}
