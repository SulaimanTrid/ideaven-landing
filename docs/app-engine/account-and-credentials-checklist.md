# App Engine — Account & Credentials Checklist

These are the external accounts/identifiers a component needs before its Android integration can work. No account was registered, and no secret was written into code.

Rules:
- Public identifiers (app IDs, project URLs, publishable keys, unit IDs) belong in the exported app configuration, supplied by the project owner.
- Private secrets (service-account JSON, secret keys, server tokens) must stay in IDEAVEN backend secret storage / the user's own server — never in project files, generated APKs or commits.
- Until a value is supplied, the component shows a placeholder and does not claim to work.

| Provider | Components | Artifacts required | Public / Private | Where it goes |
| --- | --- | --- | --- | --- |
| Firebase | Cloud Firestore, Firebase Authentication, Cloud Messaging, Realtime Database, Remote Config, Storage | Firebase project + `google-services.json` (public client config), per-service settings, Web API key; server credentials only for privileged flows | `google-services.json` is app config (still not committed to a public repo); service account JSON is private | Export build input (user supplied); private keys in backend secret store |
| Google Maps | Google Maps, Marker, Polygon, Circle, Line String, Feature Collection, Navigation | Google Maps API key (restricted by package/SHA) ; Cloud project with billing | Public app key (restricted) | Export configuration |
| Google Play Services | Google Account Picker, Play Games, InApp Review, InApp Update, Play Integrity, In App Billing | Google Play Console app, OAuth client ID, Play Games project ID, products, Play Console signing | Mostly console config; no secret in app | Play Console / export configuration |
| Google reCAPTCHA | Google reCaptcha | reCAPTCHA Enterprise site key (public) + private server key (secret) | Split | Site key in app; secret in backend |
| Supabase | Supabase Database, Supabase Storage, Supabase Authentication | Project URL + publishable (anon) key; service role key only server-side | URL + publishable key public; service role key private | App config; private key never in APK |
| Cloudinary | Cloudinary | Cloud name + unsigned upload preset | Public | App config |
| OneSignal | OneSignal InApp Messages, Management, Notifications | OneSignal App ID (+ FCM/Firebase project for push) | App ID public; REST API key private (server only) | App config / backend |
| Yandex | Yandex Translate | Yandex Cloud Translate API v2: API key + folder ID of the service account (official endpoint `https://translate.api.cloud.yandex.net/translate/v2/translate`) | Secret (server-side proxy only) | IDEAVEN backend env: `YANDEX_TRANSLATE_API_KEY`, `YANDEX_TRANSLATE_FOLDER_ID`. Never in frontend, Project IR or exports; legacy `apiKey` model props are stripped on read/save/publish/import/export |
| Twitter / X | Twitter | API v2 bearer token / OAuth credentials | Secret | Backend secret store |
| AdMob / Ad Manager | All Google AdMob / Google Ad Manager ad formats | AdMob App ID + ad unit IDs (one per format) | Public app IDs | Export configuration |
| AppLovin MAX | All AppLovin Max formats | SDK key + ad unit IDs | SDK key is app-level config | Export configuration |
| Meta Audience Network | Facebook Banner, Interstitial, Rewarded Video | Meta app ID + placement IDs | App config | Export configuration |
| Unity LevelPlay | Unity Banner/Interstitial/Rewarded Ad | Game ID + placement IDs | App config | Export configuration |
| Start.io | Start.io Banner, Cover, Interstitial, MREC, Native, Rewarded | App ID | App config | Export configuration |
| Tapjoy | Tapjoy Offerwall | Tapjoy app key (SDK key) | App config | Export configuration |
| Pollfish | Pollfish | Pollfish API key | App config | Export configuration |
| Google Sheets | Spreadsheet | OAuth client + user consent (per user) | OAuth client ID public; client secret server-side | Backend OAuth flow |
| Signed Android builds | In App Billing, Play Integrity, In App Update | Release keystore + Play App Signing | Private keystore | User-controlled build environment (never in the repo) |

## Blocked / no account needed
- Amazon Banner, Amazon Interstitial, AdColony Interstitial — retired SDKs. No registration recommended.
- LeadBolt — unverified availability; blocked until a maintained SDK is confirmed.
- AWS / Amazon Publisher Services — listed by the brief as monetization evaluation; the catalog has no Amazon publisher component, so no artifact is requested.
- Camera, Camcorder, Sound Recorder — no provider account. They need a browser or Android runtime permission (user-granted); the Android export requests it through `WebChromeClient` only when the model uses the component.

## Status
No credential in this checklist is configured in the repository. Component rows that require them show the requirement in their info note and stay disabled (catalog-only) until an integration is implemented and configured. For Yandex Translate, the server env variables are unset in this environment, so `POST /api/translate` returns an honest `TRANSLATION_NOT_CONFIGURED` error and the live vendor API call remains unverified until a real key and folder ID are supplied. Never place the key in `.env.example`, the frontend, a Project IR, or an export.
