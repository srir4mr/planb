import type { Metadata, Viewport } from "next";
import { GarageApp } from "@/components/garage/garage-app";
import { TabBar } from "@/components/garage/tab-bar";

export const metadata: Metadata = {
  title: { default: "Plan B Garage", template: "%s | Plan B Garage" },
  description: "Service reminders, fuel and document tracking for your motorcycle. Free for Plan B riders.",
  manifest: "/garage/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Garage", statusBarStyle: "black-translucent" },
  icons: { apple: "/garage/apple-touch-icon.png" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#0A0908",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

/** Garage shell: no site Navbar/Footer/Lenis (they skip /garage), bottom tab bar, app providers. */
export default function GarageLayout({ children }: { children: React.ReactNode }) {
  return (
    <GarageApp>
      <div className="mx-auto min-h-[100dvh] max-w-md px-4 pb-28 pt-[env(safe-area-inset-top)]">{children}</div>
      <TabBar />
    </GarageApp>
  );
}
