// Package server wires the API's routes, middleware, and lifecycle.
package server

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"sort"
	"strings"
	"syscall"
	"time"

	"ideaven/apps/api/internal/ai"
	"ideaven/apps/api/internal/asset"
	"ideaven/apps/api/internal/auth"
	"ideaven/apps/api/internal/build"
	"ideaven/apps/api/internal/clouddb"
	"ideaven/apps/api/internal/community"
	"ideaven/apps/api/internal/config"
	"ideaven/apps/api/internal/credits"
	"ideaven/apps/api/internal/email"
	"ideaven/apps/api/internal/extension"
	"ideaven/apps/api/internal/feedback"
	"ideaven/apps/api/internal/handler"
	"ideaven/apps/api/internal/httpx"
	"ideaven/apps/api/internal/middleware"
	"ideaven/apps/api/internal/project"
	"ideaven/apps/api/internal/storage"
	"ideaven/apps/api/internal/translate"
	"ideaven/apps/api/internal/waitlist"
)

// New builds the fully-wired HTTP handler for the API.
func New(cfg config.Config, db *sql.DB) http.Handler {
	mux := http.NewServeMux()

	// Rate limiting is backed by PostgreSQL so every API instance shares the
	// same budget. Each limiter gets a stable namespace; IP limiters key by the
	// client IP (honoring X-Forwarded-For only from API_TRUSTED_PROXIES) and
	// identifier limiters key by a SHA-256 of a normalized JSON field. A nil DB
	// (tests that only build the graph) falls back to the in-memory store.
	var limitStore middleware.Store
	if db != nil {
		limitStore = middleware.NewPostgresStore(db)
	}
	newLimiter := func(name string, max int, window time.Duration) *middleware.RateLimiter {
		if limitStore == nil {
			return middleware.NewRateLimiterWithTrustedProxies(max, window, cfg.TrustedProxies)
		}
		return middleware.NewRateLimiterWithStore(limitStore, "rl:"+name, max, window, cfg.TrustedProxies)
	}
	newIdentifierLimiter := func(name, field string, max int, window time.Duration) *middleware.RateLimiter {
		return newLimiter(name, max, window).WithKeyFunc(middleware.JSONField(field))
	}

	// Phase 1: liveness probe.
	route(mux, http.MethodGet, "/api/health", http.HandlerFunc(handler.Health))

	// Phase 2: authentication. If a deployed environment lacks a real email
	// provider, wire the fail-closed mailer: email-dependent endpoints answer
	// 503 instead of pretending to send.
	mailer, mailerErr := resolveAuthMailer(cfg)
	if mailerErr != nil {
		slog.Error("auth email: no real provider configured; email-dependent auth endpoints will return 503", "env", cfg.Env, "error", mailerErr)
		mailer = auth.UnavailableMailer{}
	}
	authService := auth.NewService(db, cfg, mailer, slog.Default())
	authHandler := auth.NewHandler(authService, cfg.Cookie, cfg.AppURL)

	// Sensitive endpoints get stricter per-IP limits than the general pool:
	// credential stuffing and email-triggering routes burn budget fastest.
	// Identifier/account limits add a second key beyond the IP so distributed
	// attempts against one account are bounded across IPs and instances.
	loginLimiter := newLimiter("auth.login.ip", 10, time.Minute)
	loginIdentifierLimiter := newIdentifierLimiter("auth.login.identifier", "identifier", 10, 5*time.Minute)
	emailLimiter := newLimiter("auth.email.ip", 5, time.Minute)
	// Registration creates accounts: cap it per IP to stop automated sign-ups.
	registerLimiter := newLimiter("auth.register.ip", 5, time.Minute)
	registerEmailLimiter := newIdentifierLimiter("auth.register.email", "email", 3, 10*time.Minute)
	registerUsernameLimiter := newIdentifierLimiter("auth.register.username", "username", 3, 10*time.Minute)
	forgotIdentifierLimiter := newIdentifierLimiter("auth.forgot.email", "email", 5, 10*time.Minute)
	resendIdentifierLimiter := newIdentifierLimiter("auth.resend.email", "email", 5, 10*time.Minute)
	changeEmailIdentifierLimiter := newIdentifierLimiter("auth.changeemail.email", "email", 5, 10*time.Minute)
	validateResetTokenLimiter := newIdentifierLimiter("auth.valreset.token", "token", 10, 10*time.Minute)
	resetTokenLimiter := newIdentifierLimiter("auth.reset.token", "token", 5, 10*time.Minute)
	phoneSendLimiter := newLimiter("auth.phone.send.ip", 5, time.Minute)
	phoneSendIdentifierLimiter := newIdentifierLimiter("auth.phone.send.phone", "phone", 5, 10*time.Minute)
	phoneVerifyLimiter := newLimiter("auth.phone.verify.ip", 10, time.Minute)
	phoneVerifyIdentifierLimiter := newIdentifierLimiter("auth.phone.verify.phone", "phone", 10, 5*time.Minute)

	route(mux, http.MethodPost, "/api/auth/register", middleware.Chain(http.HandlerFunc(authHandler.Register), registerLimiter.Middleware, registerEmailLimiter.Middleware, registerUsernameLimiter.Middleware))
	route(mux, http.MethodPost, "/api/auth/login", middleware.Chain(http.HandlerFunc(authHandler.Login), loginLimiter.Middleware, loginIdentifierLimiter.Middleware))
	route(mux, http.MethodPost, "/api/auth/logout", http.HandlerFunc(authHandler.Logout))
	route(mux, http.MethodGet, "/api/auth/me", http.HandlerFunc(authHandler.Me))
	route(mux, http.MethodPost, "/api/auth/forgot-password", middleware.Chain(http.HandlerFunc(authHandler.ForgotPassword), emailLimiter.Middleware, forgotIdentifierLimiter.Middleware))
	route(mux, http.MethodPost, "/api/auth/validate-reset-token", middleware.Chain(http.HandlerFunc(authHandler.ValidateResetToken), emailLimiter.Middleware, validateResetTokenLimiter.Middleware))
	route(mux, http.MethodPost, "/api/auth/reset-password", middleware.Chain(http.HandlerFunc(authHandler.ResetPassword), emailLimiter.Middleware, resetTokenLimiter.Middleware))
	route(mux, http.MethodPost, "/api/auth/verify-email", http.HandlerFunc(authHandler.VerifyEmail))
	route(mux, http.MethodPost, "/api/auth/resend-verification", middleware.Chain(http.HandlerFunc(authHandler.ResendVerification), emailLimiter.Middleware, resendIdentifierLimiter.Middleware))
	// Auth hardening: email change requires verification on the new address;
	// phone OTP send/verify use the same strict per-IP limits as email routes.
	route(mux, http.MethodPost, "/api/auth/change-email", middleware.Chain(http.HandlerFunc(authHandler.ChangeEmail), emailLimiter.Middleware, changeEmailIdentifierLimiter.Middleware))
	route(mux, http.MethodPost, "/api/auth/phone/send", middleware.Chain(http.HandlerFunc(authHandler.SendPhoneOTP), phoneSendLimiter.Middleware, phoneSendIdentifierLimiter.Middleware))
	route(mux, http.MethodPost, "/api/auth/phone/verify", middleware.Chain(http.HandlerFunc(authHandler.VerifyPhoneOTP), phoneVerifyLimiter.Middleware, phoneVerifyIdentifierLimiter.Middleware))

	// Phase 2b: third-party (OAuth) sign-in. Authorize redirects to the
	// provider; callback returns here, creates/links the account, sets the
	// session cookie, and redirects back to the frontend.
	oauthLimiter := newLimiter("auth.oauth.authorize.ip", 20, time.Minute)
	oauthCallbackLimiter := newLimiter("auth.oauth.callback.ip", 30, time.Minute)
	oauthLinkLimiter := newLimiter("auth.oauth.link.ip", 10, time.Minute)
	oauthLinkTokenLimiter := newIdentifierLimiter("auth.oauth.link.token", "token", 10, 5*time.Minute)
	route(mux, http.MethodGet, "/api/auth/oauth/providers", http.HandlerFunc(authHandler.OAuthProviders))
	route(mux, http.MethodGet, "/api/auth/oauth/{provider}/authorize", middleware.Chain(http.HandlerFunc(authHandler.OAuthAuthorize), oauthLimiter.Middleware))
	route(mux, http.MethodGet, "/api/auth/oauth/{provider}/callback", middleware.Chain(http.HandlerFunc(authHandler.OAuthCallback), oauthCallbackLimiter.Middleware))
	route(mux, http.MethodPost, "/api/auth/oauth/link/complete", middleware.Chain(http.HandlerFunc(authHandler.OAuthLinkComplete), oauthLinkLimiter.Middleware, oauthLinkTokenLimiter.Middleware))
	// Signed-in account management: linked providers list/unlink.
	route(mux, http.MethodGet, "/api/auth/account/providers", http.HandlerFunc(authHandler.LinkedProviders))
	route(mux, http.MethodDelete, "/api/auth/account/providers/{provider}", http.HandlerFunc(authHandler.UnlinkProvider))

	// Phase 3: profile & account. Identity is derived from the session cookie;
	// these routes accept no user ID from the client.
	route(mux, http.MethodPatch, "/api/profile", http.HandlerFunc(authHandler.UpdateProfile))
	changePasswordLimiter := newLimiter("auth.changepassword.ip", 10, time.Minute)
	route(mux, http.MethodPost, "/api/auth/change-password", middleware.Chain(http.HandlerFunc(authHandler.ChangePassword), changePasswordLimiter.Middleware))

	// Phase 4: projects. Every route is scoped to the session's user; project
	// IDs never travel as a trust signal.
	projectService := project.NewService(db, slog.Default())
	projectService.SetAssetMediaSource(asset.NewStore(db))
	projectService.Set3DEnabled(cfg.Feature3DEnabled)

	// Build artifact store for Android builds
	buildArtifactStore := project.NewBuildArtifactStore(db, "")
	androidBuilder := build.NewAndroidBuilder()
	androidBuildHandler := project.NewAndroidBuildHandler(projectService, androidBuilder, buildArtifactStore, authService, cfg.Cookie)
	projectHandler := project.NewHandler(projectService, authService, cfg.Cookie)

	// Project creation writes a row plus a model document; cap it per IP so
	// automated accounts cannot flood the library.
	createLimiter := newLimiter("projects.create.ip", 20, time.Minute)

	routeMethods(mux, "/api/projects", map[string]http.Handler{
		http.MethodPost: middleware.Chain(http.HandlerFunc(projectHandler.Create), createLimiter.Middleware),
		http.MethodGet:  http.HandlerFunc(projectHandler.List),
	})
	routeMethods(mux, "/api/projects/{id}", map[string]http.Handler{
		http.MethodGet:    http.HandlerFunc(projectHandler.Get),
		http.MethodPatch:  http.HandlerFunc(projectHandler.Update),
		http.MethodDelete: http.HandlerFunc(projectHandler.Delete),
	})
	route(mux, http.MethodPost, "/api/projects/{id}/duplicate", http.HandlerFunc(projectHandler.Duplicate))
	// 6J project package portability: owner-only backup zip + import.
	// The import route registers method-first WITHOUT a same-path fallback:
	// a literal "import" segment conflicts with the {id} wildcard's 405
	// fallback (the documented mux rule). Other methods on the literal path
	// fall through to GET /{id}, which rejects "import" as a malformed id.
	mux.Handle("POST /api/projects/import", middleware.Chain(http.HandlerFunc(projectHandler.ImportPackage), createLimiter.Middleware))
	route(mux, http.MethodGet, "/api/projects/{id}/package", http.HandlerFunc(projectHandler.ProjectPackage))
	route(mux, http.MethodPost, "/api/projects/{id}/open", http.HandlerFunc(projectHandler.Open))
	route(mux, http.MethodPut, "/api/projects/{id}/model", http.HandlerFunc(projectHandler.UpdateModel))
	route(mux, http.MethodPost, "/api/projects/{id}/migrate-workspace", http.HandlerFunc(projectHandler.MigrateWorkspace))
	route(mux, http.MethodPost, "/api/projects/{id}/build/stream", http.HandlerFunc(projectHandler.BuildStream))
	route(mux, http.MethodGet, "/api/projects/{id}/builds", http.HandlerFunc(projectHandler.ListBuilds))
	route(mux, http.MethodGet, "/api/projects/{id}/versions", http.HandlerFunc(projectHandler.ListVersions))
	route(mux, http.MethodGet, "/api/projects/{id}/versions/{versionId}", http.HandlerFunc(projectHandler.GetVersion))
	// Roadmap 3.0 M1: project intelligence — derived-only report over the
	// canonical model (graphs + health), owner-scoped.
	route(mux, http.MethodGet, "/api/projects/{id}/intelligence", http.HandlerFunc(projectHandler.Intelligence))
	// Roadmap 4.0 M3: project DNA — derived understanding document.
	route(mux, http.MethodGet, "/api/projects/{id}/dna", http.HandlerFunc(projectHandler.DNA))
	// Roadmap 4.0 M30: derived asset intelligence (owner-only).
	route(mux, http.MethodGet, "/api/projects/{id}/asset-intelligence", http.HandlerFunc(projectHandler.AssetIntelligence))

	// BATCH 7.4.7: CloudDB — owner-scoped key/value store with a realtime SSE
	// feed. Ownership is re-verified through the project service on every op.
	clouddbService := clouddb.NewService(db, clouddbAuthorizer{projectService})
	clouddbHandler := clouddb.NewHandler(clouddbService, authService, cfg.Cookie)
	clouddbLimiter := newLimiter("clouddb.ip", 120, time.Minute)
	routeMethods(mux, "/api/projects/{id}/clouddb", map[string]http.Handler{
		http.MethodGet:  middleware.Chain(http.HandlerFunc(clouddbHandler.List), clouddbLimiter.Middleware),
		http.MethodPost: middleware.Chain(http.HandlerFunc(clouddbHandler.Store), clouddbLimiter.Middleware),
	})
	route(mux, http.MethodGet, "/api/projects/{id}/clouddb-events", http.HandlerFunc(clouddbHandler.Events))
	routeMethods(mux, "/api/projects/{id}/clouddb/{key}", map[string]http.Handler{
		http.MethodGet:    http.HandlerFunc(clouddbHandler.Get),
		http.MethodPut:    middleware.Chain(http.HandlerFunc(clouddbHandler.Put), clouddbLimiter.Middleware),
		http.MethodDelete: middleware.Chain(http.HandlerFunc(clouddbHandler.Delete), clouddbLimiter.Middleware),
	})
	route(mux, http.MethodGet, "/api/projects/{id}/clouddb/{key}/exists", http.HandlerFunc(clouddbHandler.Exists))
	// Roadmap 7.0 M11 (phase 7A): project intent — structured purpose.
	routeMethods(mux, "/api/projects/{id}/intent", map[string]http.Handler{
		http.MethodGet: http.HandlerFunc(projectHandler.IntentGet),
		http.MethodPut: http.HandlerFunc(projectHandler.IntentSet),
	})
	// Roadmap 5.0 M5 (phase 5A): project memory — durable AI rules.
	routeMethods(mux, "/api/projects/{id}/memory", map[string]http.Handler{
		http.MethodGet:  http.HandlerFunc(projectHandler.MemoryList),
		http.MethodPost: http.HandlerFunc(projectHandler.MemoryAdd),
	})
	route(mux, http.MethodDelete, "/api/projects/{id}/memory/{memoryId}", http.HandlerFunc(projectHandler.MemoryDelete))

	// Phase 19: publishing. Owner routes snapshot/unpublish; the public
	// routes answer anonymously from the stored snapshot only.
	route(mux, http.MethodPost, "/api/projects/{id}/publish", http.HandlerFunc(projectHandler.Publish))
	route(mux, http.MethodPost, "/api/projects/{id}/unpublish", http.HandlerFunc(projectHandler.Unpublish))
	route(mux, http.MethodGet, "/api/public/projects/{slug}", http.HandlerFunc(projectHandler.PublicProject))
	// TASK 07: deterministic preview thumbnail rendered from the published
	// model itself (no stock imagery).
	route(mux, http.MethodGet, "/api/public/projects/{slug}/thumbnail.svg", http.HandlerFunc(projectHandler.PublicThumbnail))
	route(mux, http.MethodGet, "/api/public/projects", http.HandlerFunc(projectHandler.PublicList))
	// Phase 20/33–35: community loop — public creator pages, remix into the
	// caller's account, and honest platform counters. Phase 4/32: templates.
	route(mux, http.MethodGet, "/api/public/creators/{username}", http.HandlerFunc(projectHandler.PublicCreator))
	route(mux, http.MethodPost, "/api/public/projects/{slug}/remix", http.HandlerFunc(projectHandler.Remix))
	route(mux, http.MethodGet, "/api/public/stats", http.HandlerFunc(projectHandler.PublicStats))
	route(mux, http.MethodGet, "/api/templates", http.HandlerFunc(projectHandler.ListTemplates))

	// Batch 2.1: server-side Yandex Cloud Translate v2 proxy. The API key stays
	// in the server environment; published apps and exports call this route
	// without ever seeing a credential.
	translateClient := translate.NewClient(translate.Config{
		APIKey:   cfg.YandexTranslateAPIKey,
		FolderID: cfg.YandexTranslateFolderID,
		Endpoint: os.Getenv("YANDEX_TRANSLATE_ENDPOINT"),
	})
	translateHandler := translate.NewHandler(translateClient)
	translateLimiter := newLimiter("translate.ip", 30, time.Minute)
	route(mux, http.MethodPost, "/api/translate", middleware.Chain(http.HandlerFunc(translateHandler.Translate), translateLimiter.Middleware))
	// TASK 07: creator community — questions/discussions in channels with
	// upvoted, acceptable answers. Reads are public; writes need a session.
	communityService := community.NewService(db, slog.Default())
	communityHandler := community.NewHandler(communityService, authService, cfg.Cookie)
	communityLimiter := newLimiter("community.ip", 30, time.Minute)
	// TASK 67 §25: vote/report endpoints are cheap but abusable — capped so
	// one IP cannot flood voting or reports.
	voteLimiter := newLimiter("community.vote.ip", 30, time.Minute)
	route(mux, http.MethodGet, "/api/community/feed", http.HandlerFunc(communityHandler.Feed))
	route(mux, http.MethodGet, "/api/community/summary", http.HandlerFunc(communityHandler.Summary))
	route(mux, http.MethodPost, "/api/community/posts", middleware.Chain(http.HandlerFunc(communityHandler.CreatePost), communityLimiter.Middleware))
	// One routeMethods call for the shared path — two route() calls would
	// register duplicate 405 fallbacks and panic the mux.
	routeMethods(mux, "/api/community/posts/{id}", map[string]http.Handler{
		http.MethodGet:    http.HandlerFunc(communityHandler.Post),
		http.MethodDelete: http.HandlerFunc(communityHandler.DeletePost),
	})
	route(mux, http.MethodPost, "/api/community/posts/{id}/replies", middleware.Chain(http.HandlerFunc(communityHandler.CreateReply), communityLimiter.Middleware))
	route(mux, http.MethodPost, "/api/community/posts/{id}/vote", middleware.Chain(http.HandlerFunc(communityHandler.VotePost), voteLimiter.Middleware))
	route(mux, http.MethodPost, "/api/community/posts/{id}/accept", http.HandlerFunc(communityHandler.AcceptReply))
	route(mux, http.MethodDelete, "/api/community/replies/{id}", http.HandlerFunc(communityHandler.DeleteReply))
	route(mux, http.MethodPost, "/api/community/replies/{id}/vote", middleware.Chain(http.HandlerFunc(communityHandler.VoteReply), voteLimiter.Middleware))
	route(mux, http.MethodPost, "/api/community/report", middleware.Chain(http.HandlerFunc(communityHandler.Report), voteLimiter.Middleware))
	// Roadmap 2.0-B: extension registry — authored extensions and their
	// immutable versions, owner-scoped like projects.
	extensionService := extension.NewService(db, "") // built AIX packages live under .data/extensions
	// The AI provider (when configured) also powers the extension build
	// fixer, sharing one credit allowance and one usage ledger.
	aiProvider := ai.LoadProvider(os.Getenv, nil)
	// Task 12: the payment provider boundary — nil until a PAYMENT_PROVIDER
	// adapter ships, in which case the purchase flow stays honestly
	// "coming soon" instead of faking checkout.
	paymentProvider := credits.LoadPaymentProvider(os.Getenv)
	purchaseService := credits.NewService(db, paymentProvider, cfg.AppURL)
	extensionHandler := extension.NewHandler(extensionService, authService.Authenticate,
		config.CookieConfig{Name: cfg.Cookie.Name},
		extension.WithFixProvider(aiProvider),
		extension.WithFixGate(func(ctx context.Context, userID string) *httpx.Error {
			return ai.GateError(ctx, db, userID, purchaseService.PurchaseAvailable())
		}),
		extension.WithUsageRecorder(func(userID, provider, model string, promptChars, outputChars int, ok bool) {
			ai.RecordUsage(db, userID, provider, model, promptChars, outputChars, ok)
		}),
	)
	// TASK 67 §19: builds spawn the isolated worker process (expensive) and
	// installs mutate the registry — both are capped per IP.
	buildLimiter := newLimiter("extensions.build.ip", 10, time.Minute)
	// Launch feedback: everyone can browse published extensions.
	route(mux, http.MethodGet, "/api/public/extensions", http.HandlerFunc(extensionHandler.PublicList))
	routeMethods(mux, "/api/extensions", map[string]http.Handler{
		http.MethodGet:  http.HandlerFunc(extensionHandler.List),
		http.MethodPost: http.HandlerFunc(extensionHandler.Create),
	})
	// Installed lives outside /{id}: a literal segment under a wildcard
	// path conflicts with the mux's precedence rules.
	route(mux, http.MethodGet, "/api/me/extensions", http.HandlerFunc(extensionHandler.Installed))
	routeMethods(mux, "/api/extensions/{id}", map[string]http.Handler{
		http.MethodGet:    http.HandlerFunc(extensionHandler.Get),
		http.MethodPatch:  http.HandlerFunc(extensionHandler.Update),
		http.MethodDelete: http.HandlerFunc(extensionHandler.Delete),
	})
	routeMethods(mux, "/api/extensions/{id}/versions", map[string]http.Handler{
		http.MethodPost: http.HandlerFunc(extensionHandler.SaveVersion),
		http.MethodGet:  http.HandlerFunc(extensionHandler.ListVersions),
	})
	route(mux, http.MethodPost, "/api/extensions/{id}/publish", http.HandlerFunc(extensionHandler.Publish))
	route(mux, http.MethodPost, "/api/extensions/{id}/build", middleware.Chain(http.HandlerFunc(extensionHandler.Build), buildLimiter.Middleware))
	// Task 06: the same pipeline over SSE — real states and logs stream as
	// they happen; builds history; AI fix proposals (diff-based).
	route(mux, http.MethodPost, "/api/extensions/{id}/build/stream", middleware.Chain(http.HandlerFunc(extensionHandler.BuildStream), buildLimiter.Middleware))
	route(mux, http.MethodGet, "/api/extensions/{id}/builds", http.HandlerFunc(extensionHandler.ListBuilds))
	route(mux, http.MethodPost, "/api/extensions/{id}/fix", http.HandlerFunc(extensionHandler.Fix))
	route(mux, http.MethodGet, "/api/extensions/{id}/aix", http.HandlerFunc(extensionHandler.AIX))
	routeMethods(mux, "/api/extensions/{id}/install", map[string]http.Handler{
		http.MethodPost:   http.HandlerFunc(extensionHandler.Install),
		http.MethodDelete: http.HandlerFunc(extensionHandler.Uninstall),
		http.MethodPatch:  http.HandlerFunc(extensionHandler.SetInstallEnabled),
	})
	// TASK 64 §17: uninstall safety — the honest "used by N projects" count.
	route(mux, http.MethodGet, "/api/extensions/{id}/usage", http.HandlerFunc(extensionHandler.Usage))

	// Phase 26/30–31: exports — standalone HTML and an Android WebView
	// project archive, both owner-only downloads. Rendering an artifact is
	// CPU-bound, so it is capped per IP (TASK 67 §19).
	exportLimiter := newLimiter("projects.export.ip", 10, time.Minute)
	route(mux, http.MethodGet, "/api/projects/{id}/export/html", middleware.Chain(http.HandlerFunc(projectHandler.ExportHTML), exportLimiter.Middleware))
	route(mux, http.MethodGet, "/api/projects/{id}/export/android", middleware.Chain(http.HandlerFunc(projectHandler.ExportAndroid), exportLimiter.Middleware))
	route(mux, http.MethodGet, "/api/projects/{id}/export/windows", middleware.Chain(http.HandlerFunc(projectHandler.ExportWindows), exportLimiter.Middleware))

	// Android build routes (BATCH 7.8.3)
	androidBuildLimiter := newLimiter("projects.androidbuild.ip", 5, time.Minute)
	route(mux, http.MethodPost, "/api/projects/{id}/build/android", middleware.Chain(http.HandlerFunc(androidBuildHandler.BuildAndroid), androidBuildLimiter.Middleware))
	route(mux, http.MethodGet, "/api/projects/{id}/builds/android/{buildId}", http.HandlerFunc(androidBuildHandler.GetAndroidBuildStatus))
	route(mux, http.MethodGet, "/api/projects/{id}/builds/{buildId}/artifact/{artifactId}", http.HandlerFunc(androidBuildHandler.DownloadAndroidArtifact))

	// Phase 3: Ask AI. Provider comes from AI_* env vars; without them the
	// endpoint reports AI_NOT_CONFIGURED honestly. Keys never leave the server.
	// Batch 7.5.0: multi-model routing (env-configurable tiers, deterministic
	// classifier, expert gating, token/cost metering, daily budget guard).
	routerCfg := ai.LoadRouterConfig(os.Getenv)
	aiHandler := ai.NewHandler(aiProvider, authService.Authenticate, db, ai.CookieConfig{Name: cfg.Cookie.Name},
		ai.WithPurchaseAvailability(purchaseService.PurchaseAvailable),
		ai.WithRouter(routerCfg))
	aiLimiter := newLimiter("ai.command.ip", 10, time.Minute)
	route(mux, http.MethodPost, "/api/ai/command", middleware.Chain(http.HandlerFunc(aiHandler.Command), aiLimiter.Middleware))
	route(mux, http.MethodGet, "/api/ai/credits", http.HandlerFunc(aiHandler.Credits))
	route(mux, http.MethodGet, "/api/ai/credits/activity", http.HandlerFunc(aiHandler.CreditActivity))

	// Task 12: credit packs + contextual purchase. Packages are public
	// product data (single server-authoritative definition); purchases and
	// the webhook are session/provider-scoped.
	creditsHandler := credits.NewHandler(purchaseService, authService.Authenticate, credits.CookieConfig{Name: cfg.Cookie.Name})
	route(mux, http.MethodGet, "/api/credits/packages", http.HandlerFunc(creditsHandler.Packages))
	route(mux, http.MethodPost, "/api/credits/purchases", http.HandlerFunc(creditsHandler.CreatePurchase))
	route(mux, http.MethodGet, "/api/credits/purchases/{id}", http.HandlerFunc(creditsHandler.GetPurchase))
	// Provider callbacks authenticate inside the provider boundary (Verify);
	// the endpoint itself is deliberately not session-scoped.
	route(mux, http.MethodPost, "/api/credits/webhook/{provider}", http.HandlerFunc(creditsHandler.Webhook))

	// Phase 3b: per-project media assets. Ownership rides the project — the
	// authorizer reuses the project service's owner-scoped lookup, so an
	// asset ID alone never grants access. Raw bytes are served only to the
	// owning session.
	assetService := asset.NewService(asset.NewStore(db), func(ctx context.Context, ownerID, projectID string) error {
		_, err := projectService.Get(ctx, ownerID, projectID)
		return err
	}, storage.NewLocalAdapter(filepath.Join(".data", "assets")))
	assetHandler := asset.NewHandler(assetService, authService.Authenticate, asset.CookieConfig{Name: cfg.Cookie.Name})

	// 6J package import: assets re-enter through the asset service's
	// validated Create path (MIME sniffed, capped) — never raw bytes.
	projectService.AssetInserter = func(ctx context.Context, ownerID, projectID, fileName string, data []byte) (string, error) {
		inserted, err := assetService.Create(ctx, ownerID, projectID, fileName, data)
		if err != nil {
			return "", err
		}
		return inserted.ID, nil // bare id — the importer remaps asset:<old> → asset:<new>
	}
	uploadLimiter := newLimiter("assets.upload.ip", 30, time.Minute)

	routeMethods(mux, "/api/projects/{id}/assets", map[string]http.Handler{
		http.MethodPost: middleware.Chain(http.HandlerFunc(assetHandler.Upload), uploadLimiter.Middleware),
		http.MethodGet:  http.HandlerFunc(assetHandler.List),
	})
	route(mux, http.MethodGet, "/api/assets/{id}/raw", http.HandlerFunc(assetHandler.Raw))
	route(mux, http.MethodDelete, "/api/assets/{id}", http.HandlerFunc(assetHandler.Delete))

	// TASK 69: the Feedback Center ("Kritik & Saran") — ONE canonical
	// submission route, anonymous or attributed, capped per IP so the
	// inbox cannot be flooded.
	feedbackStore := feedback.NewStore(db)
	feedbackHandler := feedback.NewHandler(feedbackStore, authService, config.CookieConfig{Name: cfg.Cookie.Name})
	feedbackLimiter := newLimiter("feedback.ip", 5, time.Minute)
	route(mux, http.MethodPost, "/api/feedback", middleware.Chain(http.HandlerFunc(feedbackHandler.Create), feedbackLimiter.Middleware))

	// BATCH 3: the Early Access waitlist — ONE canonical public signup route
	// behind the landing CTA. Anonymous, idempotent on email, and capped per IP
	// so the list cannot be flooded.
	waitlistStore := waitlist.NewStore(db)
	waitlistHandler := waitlist.NewHandler(waitlistStore)
	waitlistLimiter := newLimiter("waitlist.ip", 5, time.Minute)
	route(mux, http.MethodPost, "/api/waitlist", middleware.Chain(http.HandlerFunc(waitlistHandler.Create), waitlistLimiter.Middleware))

	// Every other path is a JSON 404 — future features get real routes,
	// never silent defaults.
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		httpx.WriteError(w, httpx.Errorf(http.StatusNotFound, httpx.CodeNotFound, "Route not found."))
	})

	return middleware.Chain(mux,
		middleware.Logger,
		middleware.Recover,
		middleware.SecureHeaders,
		middleware.CORS(cfg.AllowedOrigins),
		middleware.OriginGuard(cfg.AllowedOrigins),
	)
}

// clouddbAuthorizer adapts the project service's owner-scoped Get to the
// clouddb.Authorizer interface (no import cycle: clouddb defines the interface).
type clouddbAuthorizer struct{ projects *project.Service }

func (a clouddbAuthorizer) AuthorizeProject(ctx context.Context, ownerID, projectID string) error {
	_, err := a.projects.Get(ctx, ownerID, projectID)
	return err
}

// route registers a method-specific handler and a same-path fallback that
// answers every other method with an RFC-correct 405 and Allow header — the
// catch-all "/" would otherwise shadow method mismatches with a 404.
func route(mux *http.ServeMux, method, path string, h http.Handler) {
	routeMethods(mux, path, map[string]http.Handler{method: h})
}

// routeMethods registers one handler per method for a single path plus the
// shared 405 fallback. Multi-method paths (list+create, get+patch+delete)
// must use this — two route() calls on one path would register duplicate
// fallbacks and panic the mux.
func routeMethods(mux *http.ServeMux, path string, handlers map[string]http.Handler) {
	allow := make([]string, 0, len(handlers))
	for method, h := range handlers {
		mux.Handle(method+" "+path, h)
		allow = append(allow, method)
	}
	sort.Strings(allow)
	mux.Handle(path, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Allow", strings.Join(allow, ", "))
		httpx.WriteError(w, httpx.Errorf(http.StatusMethodNotAllowed, httpx.CodeMethodNotAllowed, "That method is not allowed for this route."))
	}))
}

// Run starts the API, applies migrations, and shuts down gracefully on
// SIGINT/SIGTERM.
func Run(cfg config.Config, db *sql.DB) error {
	// Staging and production must have a usable real email provider. Fail the
	// startup instead of running with LogMailer or an unavailable transport.
	mailer, err := resolveAuthMailer(cfg)
	if err != nil {
		return fmt.Errorf("startup: %w", err)
	}

	srv := &http.Server{
		Addr:         cfg.Addr,
		Handler:      New(cfg, db),
		ReadTimeout:  cfg.ReadTimeout,
		WriteTimeout: cfg.WriteTimeout,
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	// Background hygiene: purge expired sessions and tokens hourly.
	authService := auth.NewService(db, cfg, mailer, slog.Default())
	authService.StartCleanup(ctx)

	serverError := make(chan error, 1)
	go func() {
		slog.Info("api listening", "addr", cfg.Addr, "env", cfg.Env, "version", "0.2.0")
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			serverError <- err
		}
	}()

	select {
	case err := <-serverError:
		return err
	case <-ctx.Done():
		slog.Info("shutting down gracefully")
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		return srv.Shutdown(shutdownCtx)
	}
}

// resolveAuthMailer resolves the email transport by environment.
//
//   - development: Resend when it is enabled and valid; otherwise the explicit
//     development-only LogMailer (it logs that nothing was delivered and never
//     logs a link or token). An explicitly enabled but invalid Resend config
//     is an error.
//   - staging / production: a real Resend provider is mandatory. Missing,
//     disabled, or invalid configuration is an error, and the caller fails
//     startup (or fails closed with HTTP 503 when building the handler graph
//     without Run). LogMailer is never used there.
func resolveAuthMailer(cfg config.Config) (auth.Mailer, error) {
	logger := slog.Default()
	emailCfg := email.FromEnv()
	if cfg.Env != "" {
		emailCfg.Environment = cfg.Env
	}

	if !cfg.IsStrict() {
		if !emailCfg.Enabled {
			slog.Warn("auth email: development log mailer active; no email is delivered (set RESEND_API_KEY to use Resend)")
			return auth.NewLogMailer(logger), nil
		}
		provider, err := email.NewProvider(emailCfg)
		if err != nil {
			return nil, fmt.Errorf("email: development Resend configuration is invalid: %w", err)
		}
		if provider == nil {
			return nil, errors.New("email: development Resend provider is unavailable")
		}
		return provider, nil
	}

	// Staging and production: no silent LogMailer fallback.
	if !emailCfg.Enabled {
		return nil, fmt.Errorf("email: Resend is required in %s; set RESEND_ENABLED=true, RESEND_API_KEY, and RESEND_FROM_EMAIL", cfg.Env)
	}
	if emailCfg.APIKey == "" {
		return nil, fmt.Errorf("email: RESEND_API_KEY is required in %s", cfg.Env)
	}
	if emailCfg.FromEmail == "" {
		return nil, fmt.Errorf("email: RESEND_FROM_EMAIL is required in %s", cfg.Env)
	}
	provider, err := email.NewProvider(emailCfg)
	if err != nil {
		return nil, fmt.Errorf("email: invalid Resend configuration in %s: %w", cfg.Env, err)
	}
	if provider == nil {
		return nil, fmt.Errorf("email: Resend provider unavailable in %s", cfg.Env)
	}
	return provider, nil
}
