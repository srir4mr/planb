import { Suspense } from "react";
import type { Metadata } from "next";
import { RequireAccount } from "@/components/garage/require-account";
import { DocumentLogScreen } from "@/components/garage/screens/log";
import { Spinner } from "@/components/garage/ui";

export const metadata: Metadata = { title: "Documents" };

export default function Page() {
  return (
    <RequireAccount>
      <Suspense fallback={<Spinner />}>
        <DocumentLogScreen />
      </Suspense>
    </RequireAccount>
  );
}
