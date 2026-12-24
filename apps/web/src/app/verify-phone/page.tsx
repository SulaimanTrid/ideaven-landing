import type { Metadata } from "next";
import { Suspense } from "react";
import { LocalizedAuthShell } from "@/components/auth/localized-auth-shell";
import { VerifyPhoneForm } from "@/components/auth/verify-phone-form";

export const metadata: Metadata = {
  title: "Verify phone",
  description: "Verify your phone number with a six-digit SMS code.",
  robots: { index: false, follow: false },
};

export default function VerifyPhonePage() {
  const phoneVerificationEnabled =
    process.env.NEXT_PUBLIC_PHONE_VERIFICATION_ENABLED === "true";

  if (!phoneVerificationEnabled) {
    return (
      <LocalizedAuthShell
        kickerKey="auth.verifyPhoneTitle"
        titleKey="auth.verifyPhoneTitle"
        descriptionKey="auth.verifyPhoneSub"
      >
        <p className="text-center text-sm text-fog">
          Phone verification is not available right now.
        </p>
      </LocalizedAuthShell>
    );
  }

  return (
    <LocalizedAuthShell
      kickerKey="auth.verifyPhoneTitle"
      titleKey="auth.verifyPhoneTitle"
      descriptionKey="auth.verifyPhoneSub"
    >
      <Suspense fallback={<p className="text-center text-sm text-fog">Loading…</p>}>
        <VerifyPhoneForm />
      </Suspense>
    </LocalizedAuthShell>
  );
}
