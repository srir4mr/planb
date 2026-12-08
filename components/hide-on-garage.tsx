"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";

/** Renders site chrome (e.g. the server-rendered Footer) everywhere except the /garage PWA. */
export function HideOnGarage({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (pathname?.startsWith("/garage")) return null;
  return <>{children}</>;
}
