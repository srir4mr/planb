import { Suspense } from "react";
import type { Metadata } from "next";
import { RequireAccount } from "@/components/garage/require-account";
import { OdometerLogScreen } from "@/components/garage/screens/log";
import { Spinner } from "@/components/garage/ui";

export const metadata: Metadata = { title: "Update odometer" };

export default function Page() {
  return (
    <RequireAccount>
      <Suspense fallback={<Spinner />}>
        <OdometerLogScreen />
      </Suspense>
    </RequireAccount>
  );
}
