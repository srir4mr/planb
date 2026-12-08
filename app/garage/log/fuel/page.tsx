import { Suspense } from "react";
import type { Metadata } from "next";
import { RequireAccount } from "@/components/garage/require-account";
import { FuelLogScreen } from "@/components/garage/screens/log";
import { Spinner } from "@/components/garage/ui";

export const metadata: Metadata = { title: "Log fuel" };

export default function Page() {
  return (
    <RequireAccount>
      <Suspense fallback={<Spinner />}>
        <FuelLogScreen />
      </Suspense>
    </RequireAccount>
  );
}
