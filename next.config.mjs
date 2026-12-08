import withSerwistInit from "@serwist/next";

// Service worker for /garage only (scope set at registration). Disabled in dev to avoid stale caches.
const withSerwist = withSerwistInit({
  swSrc: "app/sw.ts",
  swDest: "public/garage-sw.js",
  register: false,
  swUrl: "/garage-sw.js",
  scope: "/garage",
  disable: process.env.NODE_ENV === "development",
  globPublicPatterns: ["garage/**/*"],
});

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    formats: ["image/avif", "image/webp"],
  },
};

export default withSerwist(nextConfig);
