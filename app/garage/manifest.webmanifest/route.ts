import { NextResponse } from "next/server";

export const dynamic = "force-static";

/** Garage PWA manifest. Next only supports app/manifest.ts at the app root, so this is a route. */
export function GET() {
  return NextResponse.json(
    {
      id: "/garage",
      name: "Plan B Garage",
      short_name: "Garage",
      description: "Service reminders, fuel and document tracking for your motorcycles.",
      start_url: "/garage?source=pwa",
      scope: "/garage",
      display: "standalone",
      orientation: "portrait",
      background_color: "#0A0908",
      theme_color: "#0A0908",
      lang: "en-IN",
      categories: ["lifestyle", "utilities"],
      icons: [
        { src: "/garage/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/garage/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/garage/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
      shortcuts: [
        { name: "Log service", url: "/garage/log/service", icons: [{ src: "/garage/icon-192.png", sizes: "192x192" }] },
        { name: "Log fuel", url: "/garage/log/fuel", icons: [{ src: "/garage/icon-192.png", sizes: "192x192" }] },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" } }
  );
}
