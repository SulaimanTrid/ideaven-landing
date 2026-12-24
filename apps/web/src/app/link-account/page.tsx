import type { Metadata } from "next";
import { Suspense } from "react";
import { LocalizedAuthShell } from "@/components/auth/localized-auth-shell";
import { LinkAccountForm } from "@/components/auth/link-account-form";

export const metadata: Metadata = {
  title: "Link account",
  description: "Link a sign-in provider to your existing IDEAVEN account.",
  robots: { index: false, follow: false },
};

export default function LinkAccountPage() {
  return (
    <LocalizedAuthShell
      kickerKey="auth.linkAccountTitle"
      titleKey="auth.linkAccountTitle"
      descriptionKey="auth.linkAccountSub"
    >
      <Suspense fallback={<p className="text-center text-sm text-fog">Loading…</p>}>
        <LinkAccountForm />
      </Suspense>
    </LocalizedAuthShell>
  );
}
