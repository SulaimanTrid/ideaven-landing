/**
 * Authentication wire types. Mirrors the Go API's shapes exactly — see
 * apps/api/internal/auth/handler.go (SafeUser) and internal/httpx.
 */

export interface User {
  id: string;
  email: string;
  /** Optional phone in E.164 (empty when not set). */
  phone: string;
  phoneVerified: boolean;
  username: string;
  displayName: string;
  bio: string;
  avatarUrl: string;
  /** Account-level UI language (TASK 10): "" = not set. */
  locale: string;
  emailVerified: boolean;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
}

/** loading → the initial /auth/me check has not answered yet. */
export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

export interface RegisterRequest {
  email: string;
  username: string;
  password: string;
  displayName?: string;
  /** Optional E.164 phone number, e.g. +6281234567890. */
  phone?: string;
}

export interface LoginRequest {
  identifier: string;
  password: string;
}

/** Third-party identity providers supported for social sign-in. */
export type OAuthProvider = "google" | "facebook" | "discord" | "github" | "gitlab";

/** Request to initiate an OAuth sign-in flow. `next` is the post-login redirect path. */
export interface OAuthAuthorizeRequest {
  provider: OAuthProvider;
  next?: string;
}

/** Configured OAuth providers — read from env, used to show/hide buttons. */
export interface OAuthProvidersConfig {
  google: boolean;
  facebook: boolean;
  discord: boolean;
  github: boolean;
  gitlab: boolean;
}

/** One provider linked to the signed-in account. */
export interface LinkedProvider {
  provider: string;
  providerEmail: string;
  linkedAt: string;
}

/** Editable profile fields — sent as a full replacement to PATCH /api/profile. */
export interface UpdateProfileRequest {
  username: string;
  displayName: string;
  bio: string;
  avatarUrl: string;
  /** Account-level UI language (TASK 10): "" (unset), "en", or "id". */
  locale?: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export interface FieldError {
  field: string;
  message: string;
}

export interface AuthResponse {
  user: User;
}

export interface MessageResponse {
  message: string;
}

/** Machine-readable codes produced by the API (subset used by the UI). */
export type ApiErrorCode =
  | "VALIDATION_ERROR"
  | "INVALID_REQUEST_BODY"
  | "UNAUTHORIZED"
  | "INVALID_CREDENTIALS"
  | "EMAIL_TAKEN"
  | "USERNAME_TAKEN"
  | "PHONE_TAKEN"
  | "SMS_NOT_CONFIGURED"
  | "LINK_NEEDS_SIGN_IN"
  | "OAUTH_LINK_REQUIRED"
  | "TOKEN_INVALID"
  | "TOKEN_EXPIRED"
  | "RATE_LIMITED"
  | "NETWORK_ERROR"
  | (string & {});

/** Typed error thrown by the API client for every failure mode. */
export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly details?: FieldError[];
  /** Safe machine-readable metadata the API attaches to some errors
   * (e.g. credit numbers on AI_INSUFFICIENT_CREDITS). */
  readonly data?: Record<string, unknown>;

  constructor(
    code: ApiErrorCode,
    message: string,
    status = 0,
    details?: FieldError[],
    data?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.details = details;
    this.data = data;
  }

  /** Field-level message from validation details, if present. */
  fieldError(field: string): string | undefined {
    return this.details?.find((detail) => detail.field === field)?.message;
  }

  /** Numeric field from error metadata, if present. */
  dataNumber(field: string): number | undefined {
    const value = this.data?.[field];
    return typeof value === "number" ? value : undefined;
  }

  /** Boolean field from error metadata, if present. */
  dataBoolean(field: string): boolean | undefined {
    const value = this.data?.[field];
    return typeof value === "boolean" ? value : undefined;
  }
}
