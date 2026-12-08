import { Suspense } from "react";
import type { Metadata } from "next";
import { RequireAccount } from "@/components/garage/require-account";
import { ItemsScreen } from "@/components/garage/screens/bikes";
import { Spinner } from "@/components/garage/ui";

export const metadata: Metadata = { title: "Service intervals" };

export default function Page() {
  return (
    <RequireAccount>
      <Suspense fallback={<Spinner />}>
        <ItemsScreen />
      </Suspense>
    </RequireAccount>
  );
}
