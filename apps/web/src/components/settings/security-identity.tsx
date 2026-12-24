"use client";

import { useState, type FormEvent } from "react";
import { Chip, Button } from "@ideaven/ui";
import { useAuth } from "@/auth/auth-provider";
import { authApi } from "@/lib/api";
import { FormAlert, SubmitButton } from "@/components/auth/form-alert";
import { FormField, PasswordInput, TextInput } from "@/components/auth/form-field";
import { ApiError } from "@/types/auth";

const PHONE_E164_RE = /^\+[1-9][0-9]{6,14}$/;

/** Email + phone identity cards with resend, change-email, and phone OTP flows. */
export function SecurityIdentity() {
  const { user, refresh } = useAuth();
  const phoneVerificationEnabled =
    process.env.NEXT_PUBLIC_PHONE_VERIFICATION_ENABLED === "true";
  const [resendState, setResendState] = useState<"idle" | "sending" | "sent">("idle");

  // Change email state.
  const [newEmail, setNewEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [emailPending, setEmailPending] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailFieldErrors, setEmailFieldErrors] = useState<Record<string, string>>({});

  // Phone verification state.
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [phonePending, setPhonePending] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [phoneSuccess, setPhoneSuccess] = useState<string | null>(null);
  const [phoneFieldErrors, setPhoneFieldErrors] = useState<Record<string, string>>({});

  if (!user) return null;

  const resend = async () => {
    setResendState("sending");
    try {
      await authApi.resendVerification(user.email);
      setResendState("sent");
    } catch {
      setResendState("idle");
    }
  };

  async function onChangeEmail(event: FormEvent) {
    event.preventDefault();
    setEmailPending(true);
    setEmailSent(false);
    setEmailError(null);
    setEmailFieldErrors({});
    try {
      await authApi.changeEmail(newEmail.trim(), emailPassword);
      setEmailSent(true);
      setNewEmail("");
      setEmailPassword("");
    } catch (err) {
      if (err instanceof ApiError) {
        setEmailError(err.message);
        if (err.details) {
          setEmailFieldErrors(Object.fromEntries(err.details.map((d) => [d.field, d.message])));
        }
      } else {
        setEmailError("Something went wrong. Try again shortly.");
      }
    } finally {
      setEmailPending(false);
    }
  }

  async function onSendOtp(event: FormEvent) {
    event.preventDefault();
    setPhoneError(null);
    setPhoneSuccess(null);
    setPhoneFieldErrors({});
    const trimmed = phone.trim();
    if (!PHONE_E164_RE.test(trimmed)) {
      setPhoneFieldErrors({ phone: "Use international format, e.g. +6281234567890." });
      return;
    }
    setPhonePending(true);
    try {
      await authApi.sendPhoneOtp(trimmed);
      setOtpSent(true);
    } catch (err) {
      if (err instanceof ApiError) {
        setPhoneError(err.message);
        if (err.details) {
          setPhoneFieldErrors(Object.fromEntries(err.details.map((d) => [d.field, d.message])));
        }
      } else {
        setPhoneError("Something went wrong. Try again shortly.");
      }
    } finally {
      setPhonePending(false);
    }
  }

  async function onVerifyOtp(event: FormEvent) {
    event.preventDefault();
    setPhoneError(null);
    setPhoneFieldErrors({});
    if (!/^[0-9]{6}$/.test(otp.trim())) {
      setPhoneFieldErrors({ code: "Enter the 6-digit code." });
      return;
    }
    setPhonePending(true);
    try {
      await authApi.verifyPhone(phone.trim(), otp.trim());
      await refresh();
      setPhoneSuccess("Your phone number is verified. You can now sign in with it and your password.");
      setOtp("");
      setOtpSent(false);
    } catch (err) {
      if (err instanceof ApiError) {
        setPhoneError(err.message);
        if (err.details) {
          setPhoneFieldErrors(Object.fromEntries(err.details.map((d) => [d.field, d.message])));
        }
      } else {
        setPhoneError("Something went wrong. Try again shortly.");
      }
    } finally {
      setPhonePending(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2">
          <div className="bg-panel px-4 py-3">
            <dt className="font-mono text-[11px] tracking-[0.14em] text-mist uppercase">Email</dt>
            <dd className="mt-1 truncate text-sm" title={user.email}>
              {user.email}
            </dd>
          </div>
          <div className="bg-panel px-4 py-3">
            <dt className="font-mono text-[11px] tracking-[0.14em] text-mist uppercase">Status</dt>
            <dd className="mt-1">
              {user.emailVerified ? <Chip tone="mint">Verified</Chip> : <Chip tone="amber">Unverified</Chip>}
            </dd>
          </div>
        </dl>

        {!user.emailVerified && (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[13px] leading-5 text-amber">
              Verify your email to secure account recovery.
            </p>
            {resendState === "sent" ? (
              <span className="text-[13px] text-amber/80">New link sent. Check your inbox.</span>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                onClick={resend}
                disabled={resendState === "sending"}
                className="sm:self-start"
              >
                {resendState === "sending" ? "Sending…" : "Resend verification link"}
              </Button>
            )}
          </div>
        )}
      </div>

      <form onSubmit={onChangeEmail} className="flex flex-col gap-4 border-t border-line pt-5" noValidate>
        <div>
          <h3 className="text-sm font-semibold">Change email</h3>
          <p className="mt-1 text-[13px] leading-5 text-mist">
            We send a verification link to the new address. Your email changes only after you confirm it.
          </p>
        </div>
        {emailError ? <FormAlert tone="error">{emailError}</FormAlert> : null}
        {emailSent ? (
          <FormAlert tone="success">
            Check the new address for a verification link. Your email changes after you confirm it.
          </FormAlert>
        ) : null}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label="New email" error={emailFieldErrors.email}>
            {({ id, describedBy, invalid }) => (
              <TextInput
                id={id}
                name="newEmail"
                type="email"
                autoComplete="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                describedBy={describedBy}
                invalid={invalid}
                placeholder="new@example.com"
              />
            )}
          </FormField>
          <FormField
            label="Current password"
            error={emailFieldErrors.password}
            hint="Required for password accounts."
          >
            {({ id, describedBy, invalid }) => (
              <PasswordInput
                id={id}
                name="emailPassword"
                autoComplete="current-password"
                value={emailPassword}
                onChange={(e) => setEmailPassword(e.target.value)}
                describedBy={describedBy}
                invalid={invalid}
              />
            )}
          </FormField>
        </div>
        <SubmitButton pending={emailPending} pendingLabel="Sending link…" className="w-full sm:w-auto sm:self-start">
          Send verification link
        </SubmitButton>
      </form>

      {phoneVerificationEnabled ? (
        <div className="flex flex-col gap-4 border-t border-line pt-5">
        <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2">
          <div className="bg-panel px-4 py-3">
            <dt className="font-mono text-[11px] tracking-[0.14em] text-mist uppercase">Phone</dt>
            <dd className="mt-1 truncate text-sm">{user.phone || "No phone number"}</dd>
          </div>
          <div className="bg-panel px-4 py-3">
            <dt className="font-mono text-[11px] tracking-[0.14em] text-mist uppercase">Phone status</dt>
            <dd className="mt-1">
              {user.phoneVerified ? <Chip tone="mint">Verified</Chip> : <Chip tone="amber">Not verified</Chip>}
            </dd>
          </div>
        </dl>
        {phoneError ? <FormAlert tone="error">{phoneError}</FormAlert> : null}
        {phoneSuccess ? <FormAlert tone="success">{phoneSuccess}</FormAlert> : null}
        {otpSent ? (
          <p className="text-[13px] leading-5 text-mist">
            If SMS delivery is configured, a 6-digit code was sent to {phone.trim()}.
          </p>
        ) : null}
        <form onSubmit={onSendOtp} className="flex flex-col gap-4" noValidate>
          <FormField
            label="Phone number"
            error={phoneFieldErrors.phone}
            hint="International format, e.g. +6281234567890. Phone login works only after SMS verification."
          >
            {({ id, describedBy, invalid }) => (
              <TextInput
                id={id}
                name="phone"
                type="tel"
                autoComplete="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                describedBy={describedBy}
                invalid={invalid}
                placeholder="+6281234567890"
              />
            )}
          </FormField>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <SubmitButton pending={phonePending} pendingLabel="Sending…" className="w-full sm:w-auto">
              Send code
            </SubmitButton>
          </div>
        </form>
        {otpSent ? (
          <form onSubmit={onVerifyOtp} className="flex flex-col gap-3 sm:flex-row sm:items-end" noValidate>
            <div className="flex-1">
              <FormField label="6-digit code" error={phoneFieldErrors.code}>
                {({ id, describedBy, invalid }) => (
                  <TextInput
                    id={id}
                    name="otp"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
                    describedBy={describedBy}
                    invalid={invalid}
                    placeholder="123456"
                  />
                )}
              </FormField>
            </div>
            <SubmitButton pending={phonePending} pendingLabel="Verifying…" className="w-full sm:w-auto">
              Verify phone
            </SubmitButton>
          </form>
        ) : null}
      </div>
      ) : null}
    </div>
  );
}
