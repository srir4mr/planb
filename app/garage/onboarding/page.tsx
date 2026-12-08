import { Suspense } from "react";
import type { Metadata } from "next";
import { OnboardingScreen } from "@/components/garage/screens/onboarding";
import { Spinner } from "@/components/garage/ui";

export const metadata: Metadata = { title: "Get started" };

export default function OnboardingPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <OnboardingScreen />
    </Suspense>
  );
}
