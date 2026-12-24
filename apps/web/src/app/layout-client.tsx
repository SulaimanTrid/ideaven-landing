"use client";

import { usePathname } from "next/navigation";
import { SiteHeader } from "@/components/nav/site-header";
import { FooterGate } from "@/components/footer/footer-gate";
import { SiteFooter } from "@/components/footer/site-footer";
import { ObservabilityProvider } from "@/components/observability/observability-provider";
import type { ReactNode } from "react";

/**
 * Client shell for the root layout. The global marketing header and footer are
 * omitted on the landing page ("/"), which renders its own self-contained
 * announcement strip, navbar, and footer per the Figma design. Every other
 * page keeps the shared SiteHeader / SiteFooter chrome.
 */
export function RootLayoutClient({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  // Bare routes render their own full-screen chrome (the landing page and the
  // standalone Blockly playground), so the global header/footer are omitted.
  const isBare = pathname === "/" || pathname === "/blockly";
  return (
    <>
      {!isBare && <SiteHeader />}
      <ObservabilityProvider>
        <div id="main" tabIndex={-1} className="outline-none">
          {children}
        </div>
      </ObservabilityProvider>
      {!isBare && (
        <FooterGate>
          <SiteFooter />
        </FooterGate>
      )}
    </>
  );
}
