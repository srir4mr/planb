/** Every garage screen is a static route so it can be cached once and opened offline. */
export const GARAGE_PAGES = [
  "/garage",
  "/garage/onboarding",
  "/garage/bikes",
  "/garage/bikes/new",
  "/garage/bikes/view",
  "/garage/bikes/items",
  "/garage/log",
  "/garage/log/service",
  "/garage/log/fuel",
  "/garage/log/odometer",
  "/garage/log/document",
  "/garage/settings",
  "/garage/upgrade",
  "/garage/privacy",
] as const;

export const SW_URL = "/garage-sw.js";
export const SW_SCOPE = "/garage";
