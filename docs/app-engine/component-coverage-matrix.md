# App Engine — Component Coverage Matrix

Generated from `apps/web/src/lib/project-model/kodular-catalog.tsx` by `scripts`-style audit script on 2026-12-21. Updated after Batch 2 on 2026-12-22 and after Batch 2.1 hardening on 2026-12-23.

Status meanings:
- **Live**: wired into the canonical model, the designer canvas / preview runtime, the inspector and the export HTML runtime.
- **Catalog-only (designed)**: the editor palette entry exists (name, category, icon, info note) and is disabled with an honest reason. No runtime, Android export dependency or Blockly definition is claimed.
- **Blocked / retired**: vendor SDK retired; kept visible for parity, not planned as a dependency.

Totals after Batch 2: 204 palette rows = 203 component rows + 1 import-extension action — 85 live, 118 catalog-only (116 generated catalog-only + 2 registry entries that still carry a designed reason: Activity Starter, Bluetooth Server), 1 import-extension action. Batch 1 added one new live catalog row (`audio-utilities`, Audio Utilities) and converted 41 existing designed rows to live. Batch 2 converted 17 rows to live: 12 Media, 4 Drawing and Animation (`image-sprite` replaced its old designed registry entry) and `animation-utilities`. Image Sprite is no longer a registry-designed entry. Note: Monetization has 37 rows (2 General + 35 Advertising); the requested list specifies 36 Advertising, so one Advertising component is still missing from the catalog and must be matched against the source list before Batch 5.

Registry facts after Batch 2: 109 component definitions exist before the Kodular catalog is merged (51 original including 2D/3D game entities not in the App palette + 42 Batch 1 definitions + 16 new Batch 2 types in `batch2-defs.tsx`; `image-sprite` replaces its old designed registry entry), plus 116 generated catalog-only definitions = 225 registry types. `KODULAR_LIVE_TYPES` lists 87 types, but 2 of them (Activity Starter, Bluetooth Server) remain `designed` in the registry, so 85 are truly live.

Implemented but not shown in the App palette (legacy components still in the registry/model/runtime): `container`, `divider`, `icon`, `password-input`, `clouddb`, `webdb`. They are not deleted in Batch 0; decide later whether to keep them as legacy or map them to Kodular rows.

No live component is a native Android View today: every live component runs as HTML/CSS/JS in the canonical web runtime and in the WebView export. The Android export manifest always declares `android.permission.INTERNET`; since Batch 2.1 it adds `CAMERA` and/or `RECORD_AUDIO` **only when the model uses a component that needs them** (`device-camera` → `CAMERA`; `camcorder` → both; `sound-recorder`/`speech-recognizer` → `RECORD_AUDIO`), with optional `<uses-feature>` entries. `MainActivity` now implements `WebChromeClient.onPermissionRequest` + runtime `requestPermissions` for trusted `file://`/`android_asset` origins and allowlisted video/audio capture resources, and `onShowFileChooser` for file pickers; nothing is granted automatically. Batch 2.1 Android code was verified only by static/unit tests on the generated files because no Android SDK/emulator/device is available in this environment; it is not device-tested. Batch 2.1 status audit: all 17 Batch 2 components remain **Live** (every row has a real implementation with honest capability errors and manual fallbacks).

### User Interface

| Component | Type | Subcategory | Status | Note |
| --- | --- | --- | --- | --- |
| Button | `button` | — | Live | — |
| Checkbox | `checkbox` | — | Live | — |
| Circular Progress | `circular-progress` | — | Live | — |
| Custom Progress | `custom-progress` | — | Live | — |
| Date Picker | `date-picker` | — | Live | — |
| Floating Action Button | `floating-action-button` | — | Live | — |
| Image | `image` | — | Live | — |
| Label | `text` | — | Live | — |
| Linear Progressbar | `linear-progressbar` | — | Live | — |
| List Picker | `list-picker` | — | Live | — |
| Notifier | `notifier` | — | Live | — |
| Radio Button | `radio-button` | — | Live | — |
| Rating Bar | `rating-bar` | — | Live | — |
| Slider | `slider` | — | Live | — |
| Snackbar | `snackbar` | — | Live | — |
| Spinner | `spinner` | — | Live | — |
| Spotlight | `spotlight` | — | Live | — |
| State Progress Bar | `state-progress-bar` | — | Live | — |
| Switch | `switch` | — | Live | — |
| Text Box | `text-input` | — | Live | — |
| Time Picker | `time-picker` | — | Live | — |

### Layout

| Component | Type | Subcategory | Status | Note |
| --- | --- | --- | --- | --- |
| Card View | `card` | General | Live | — |
| Grid View | `grid-view` | General | Live | — |
| Horizontal Arrangement | `row` | General | Live | — |
| Horizontal Scroll Arrangement | `h-scroll` | General | Live | — |
| Space | `spacer` | General | Live | — |
| Swipe Refresh Layout | `swipe-refresh-layout` | General | Live | — |
| Table Arrangement | `table` | General | Live | — |
| Vertical Arrangement | `column` | General | Live | — |
| Vertical Scroll Arrangement | `v-scroll` | General | Live | — |
| List View | `listview` | List | Live | — |
| List View Image and Text | `list-view-image-text` | List | Live | — |
| Bottom Navigation | `bottom-navigation` | Navigation | Live | — |
| Slide Menu Layout | `slide-menu-layout` | Navigation | Live | — |
| Tab Layout | `tab-layout` | Navigation | Live | — |
| View Pager | `view-pager` | Navigation | Live | — |
| Bottom Sheet | `bottom-sheet` | Views | Live | — |
| Chat View | `chat-view` | Views | Live | — |
| Gallery Viewer | `gallery-viewer` | Views | Live | — |
| Surface View | `surface-view` | Views | Live | — |
| View Flipper | `view-flipper` | Views | Live | — |
| Web Viewer | `web-viewer` | Views | Live | — |

### Media

| Component | Type | Subcategory | Status | Note |
| --- | --- | --- | --- | --- |
| Audio Picker | `audio-picker` | — | Live | Batch 2 — browser file input + FileReader (audio data URL, change event) |
| Camcorder | `camcorder` | — | Live | Batch 2 — `getUserMedia` + `MediaRecorder` video recording, with video file picker fallback. Batch 2.1: explicit permission/secure-context errors, recorder cleanup on stop/unmount/pause/hide; Android export requests CAMERA + RECORD_AUDIO at runtime through `WebChromeClient` (device test pending) |
| Camera | `device-camera` | — | Live | Batch 2 — `getUserMedia` photo capture with image picker fallback; type is `device-camera` to keep the existing game entity `camera` unchanged. Batch 2.1: stops the stream after capture/unmount/hide, explicit permission/secure-context errors; Android export requests CAMERA at runtime through `WebChromeClient` (device test pending) |
| Image Picker | `image-picker` | — | Live | Batch 2 — browser file input + FileReader (image preview, change event) |
| Metadata | `metadata` | — | Live | Batch 2 — reads image/video/audio dimensions and duration from HTML media elements. Batch 2.1: clear load-error and audio-dimension hints, manual fallback fields |
| OCR | `ocr` | — | Live | Batch 2 — browser `TextDetector` when available; honest capability error otherwise (no ML Kit in the web/export runtime). Batch 2.1: format check, capability message, manual OCR text fallback input |
| Player | `mediaplayer` | — | Live | — |
| QR Code | `qr-code` | — | Live | Batch 2 — browser `BarcodeDetector` when available; honest capability error otherwise. Batch 2.1: format check, capability message, manual QR result fallback input |
| Sound | `sound` | — | Live | — |
| Sound Recorder | `sound-recorder` | — | Live | Batch 2 — `getUserMedia` + `MediaRecorder` audio recording, with audio file picker fallback. Batch 2.1: explicit permission/secure-context errors, recorder cleanup on stop/unmount/pause/hide; Android export requests RECORD_AUDIO at runtime through `WebChromeClient` (device test pending) |
| Speech Recognizer | `speech-recognizer` | — | Live | Batch 2 — Web Speech API (`SpeechRecognition`/`webkitSpeechRecognition`); honest capability error when unavailable. Batch 2.1: mapped permission/network/no-speech errors, cleanup on stop/unmount, manual transcript fallback input |
| Text To Speech | `text-to-speech` | — | Live | — |
| Video Picker | `video-picker` | — | Live | Batch 2 — browser file input + FileReader (video preview, change event) |
| Video Player | `video-player` | — | Live | Batch 2 — HTML5 video with play/pause/ended events. Batch 2.1: emits `error` and shows a load-failure message |
| Yandex Translate | `yandex-translate` | — | Live | Batch 2 — translate component. Batch 2.1: calls the IDEAVEN server proxy `POST /api/translate` (official Yandex Cloud Translate API v2); the API key/folder ID live only in server env (`YANDEX_TRANSLATE_API_KEY`, `YANDEX_TRANSLATE_FOLDER_ID`), legacy `apiKey` prop is stripped from IR/import/export; honest "not configured" error when env is absent |

### Drawing and Animation

| Component | Type | Subcategory | Status | Note |
| --- | --- | --- | --- | --- |
| Ball | `ball` | — | Live | Batch 2 — bouncing ball with velocity/gravity/bounce, Play/Pause/Reset, `collide` and click events. Batch 2.1: Reset returns to model initial position, measured stage width, deduplicated `collide`, animation loop cleanup |
| Canvas | `canvas` | — | Live | Enhanced in Batch 2 — freehand pen drawing (pen color/width, pointer drawing, Clear canvas) and `touch` event; keeps `data-canvas` for draw blocks. Batch 2.1: no React prop update per pointermove (publishes on pointer end), releases pointer capture on `pointercancel` |
| Image Editor | `image-editor` | — | Live | Batch 2 — rotation/filters/brightness on a canvas; Apply produces a result data URL and `change`/`done` events. Batch 2.1: CORS/load error message, Apply disabled until image loads, high-resolution preview support, cleanup |
| Image Sprite | `image-sprite` | — | Live | Batch 2 — image sprite moving/bouncing in a stage with `collide` and click events; old designed registry entry replaced. Batch 2.1: same Reset/measured-width/dedupe/cleanup hardening as Ball |
| Lottie | `lottie` | — | Live | Batch 2 — built-in **subset** renderer (shape layers `el`/`rc`, fill, transform/keyframe `p`/`s`/`r`/`o`); not full lottie-web. Batch 2.1: parser reports unsupported features (text/image/solid/precomp/audio/camera layers, masks, mattes, referenced assets, parented layers, effects, paths/strokes/gradients/trim/groups) and the UI shows a warning; never claims full compatibility |

### Maps

| Component | Type | Subcategory | Status | Note |
| --- | --- | --- | --- | --- |
| Circle | `map-circle` | — | Catalog-only (designed) | — |
| Feature Collection | `feature-collection` | — | Catalog-only (designed) | — |
| Line String | `line-string` | — | Catalog-only (designed) | — |
| Map | `map` | — | Catalog-only (designed) | — |
| Marker | `marker` | — | Catalog-only (designed) | — |
| Navigation | `map-navigation` | — | Catalog-only (designed) | — |
| Polygon | `polygon` | — | Catalog-only (designed) | — |
| Rectangle | `rectangle` | — | Catalog-only (designed) | — |

### Sensors

| Component | Type | Subcategory | Status | Note |
| --- | --- | --- | --- | --- |
| Accelerometer Sensor | `accelerometer-sensor` | — | Live | — |
| Barcode Scanner | `barcode-scanner` | — | Catalog-only (designed) | — |
| Biometric Prompt | `biometric-prompt` | — | Catalog-only (designed) | — |
| Clock | `clock` | — | Live | — |
| Gravity Sensor | `gravity-sensor` | — | Catalog-only (designed) | — |
| Gyroscope Sensor | `gyroscope-sensor` | — | Catalog-only (designed) | — |
| Hygrometer | `hygrometer` | — | Catalog-only (designed) | — |
| Light Sensor | `light-sensor` | — | Catalog-only (designed) | — |
| Location Sensor | `location-sensor` | — | Live | — |
| Magnetic Field Sensor | `magnetic-field-sensor` | — | Catalog-only (designed) | — |
| Near Field | `near-field` | — | Catalog-only (designed) | — |
| Orientation Sensor | `orientation-sensor` | — | Catalog-only (designed) | — |
| Pedometer | `pedometer` | — | Catalog-only (designed) | — |
| Pressure Sensor | `pressure-sensor` | — | Catalog-only (designed) | — |
| Proximity Sensor | `proximity-sensor` | — | Catalog-only (designed) | — |
| Sound Sensor | `sound-sensor` | — | Catalog-only (designed) | — |
| Temperature Sensor | `temperature-sensor` | — | Catalog-only (designed) | — |

### Social

| Component | Type | Subcategory | Status | Note |
| --- | --- | --- | --- | --- |
| Contact Picker | `contact-picker` | — | Catalog-only (designed) | — |
| Email Picker | `email-picker` | — | Catalog-only (designed) | — |
| OneSignal InApp Messages | `onesignal-inapp-messages` | — | Catalog-only (designed) | Requires a OneSignal App ID and FCM configuration. |
| OneSignal Management | `onesignal-management` | — | Catalog-only (designed) | Requires a OneSignal App ID and FCM configuration. |
| OneSignal Notifications | `onesignal-notifications` | — | Catalog-only (designed) | Requires a OneSignal App ID and FCM configuration. |
| Phone Call | `phone-call` | — | Catalog-only (designed) | — |
| Phone Number Picker | `phone-number-picker` | — | Catalog-only (designed) | — |
| Sharing | `sharing` | — | Catalog-only (designed) | — |
| Texting | `texting` | — | Catalog-only (designed) | — |
| Twitter | `twitter` | — | Catalog-only (designed) | Requires X/Twitter API credentials. |

### Storage

| Component | Type | Subcategory | Status | Note |
| --- | --- | --- | --- | --- |
| Cloudinary | `cloudinary` | — | Catalog-only (designed) | Requires a Cloudinary cloud name and an unsigned upload preset. |
| File | `file` | — | Live | — |
| SQLite | `sqlite` | — | Catalog-only (designed) | — |
| Spreadsheet | `spreadsheet` | — | Catalog-only (designed) | — |
| Supabase Database | `supabase-database` | — | Catalog-only (designed) | Requires a Supabase project URL and publishable key. |
| Supabase Storage | `supabase-storage` | — | Catalog-only (designed) | Requires a Supabase project URL and publishable key. |
| Tiny DB | `tinydb` | — | Live | — |
| Tiny Web DB | `tiny-web-db` | — | Catalog-only (designed) | — |

### Utilities

| Component | Type | Subcategory | Status | Note |
| --- | --- | --- | --- | --- |
| Animation Utilities | `animation-utilities` | — | Live | Batch 2 — preset animations via Web Animations API (timer fallback), `done` event. Batch 2.1: transitional CSS fallback when WAAPI is unavailable, animation cleanup on unmount/rerender |
| Audio | `audio` | — | Catalog-only (designed) | Legacy catalog row; use Audio Utilities (`audio-utilities`) for the live Web Audio beep |
| Audio Utilities | `audio-utilities` | — | Live | Added in Batch 1 (Web Audio tone; fires click) |
| Battery Utilities | `battery-utilities` | — | Live | — |
| Color Utilities | `color-utilities` | — | Live | — |
| Cryptography | `cryptography` | — | Live | — |
| Decoration | `decoration` | — | Live | — |
| Device Utilities | `device-utilities` | — | Live | — |
| Image Utilities | `image-utilities` | — | Live | — |
| Keyguard Manager | `keyguard-manager` | — | Live | — |
| Package Utilities | `package-utilities` | — | Catalog-only (designed) | — |
| Resource Utilities | `resource-utilities` | — | Live | — |
| Screenshot | `screenshot` | — | Catalog-only (designed) | — |
| Shell | `shell` | — | Catalog-only (designed) | — |
| Wallpaper | `wallpaper` | — | Catalog-only (designed) | — |

### Dynamic Components

| Component | Type | Subcategory | Status | Note |
| --- | --- | --- | --- | --- |
| Dynamic Button | `dynamic-button` | — | Live | — |
| Dynamic Card View | `dynamic-card-view` | — | Live | — |
| Dynamic Image | `dynamic-image` | — | Live | — |
| Dynamic Label | `dynamic-label` | — | Live | — |
| Dynamic Space | `dynamic-space` | — | Live | — |
| Dynamic Text Box | `dynamic-text-box` | — | Live | — |

### Connectivity

| Component | Type | Subcategory | Status | Note |
| --- | --- | --- | --- | --- |
| Activity Starter | `activity-starter` | — | Catalog-only (designed) | Registry entry has its own designed reason (Android intent wiring on the roadmap) |
| Arduino | `arduino` | — | Catalog-only (designed) | — |
| Bluetooth Admin | `bluetooth-admin` | — | Catalog-only (designed) | — |
| Bluetooth Client | `bluetooth-client` | — | Live | — |
| Bluetooth Server | `bluetooth-server` | — | Catalog-only (designed) | Registry entry has its own designed reason (GATT peripheral needs a native runtime) |
| Download | `download` | — | Catalog-only (designed) | — |
| FTP | `ftp` | — | Catalog-only (designed) | — |
| Network | `network` | — | Catalog-only (designed) | — |
| Supabase Authentication | `supabase-auth` | — | Catalog-only (designed) | Requires a Supabase project URL and publishable key. |
| Web | `web` | — | Live | — |
| Wifi | `wifi` | — | Catalog-only (designed) | — |

### Google

| Component | Type | Subcategory | Status | Note |
| --- | --- | --- | --- | --- |
| Cloud Firestore | `cloud-firestore` | — | Catalog-only (designed) | Requires a Firebase project and google-services.json. |
| Firebase Authentication | `firebase-authentication` | — | Catalog-only (designed) | Requires a Firebase project and google-services.json. |
| Firebase Cloud Messaging | `firebase-cloud-messaging` | — | Catalog-only (designed) | Requires a Firebase project and google-services.json. |
| Firebase Realtime Database | `firebase-realtime-database` | — | Catalog-only (designed) | Requires a Firebase project and google-services.json. |
| Firebase Remote Config | `firebase-remote-config` | — | Catalog-only (designed) | Requires a Firebase project and google-services.json. |
| Firebase Storage | `firebase-storage` | — | Catalog-only (designed) | Requires a Firebase project and google-services.json. |
| Google Account Picker | `google-account-picker` | — | Catalog-only (designed) | Requires a Google OAuth client ID. |
| Google Maps | `google-maps` | — | Catalog-only (designed) | Requires a Google Maps API key. |
| Google Play Games | `google-play-games` | — | Catalog-only (designed) | Requires a Google Play Games project ID. |
| Google reCaptcha | `google-recaptcha` | — | Catalog-only (designed) | Requires a reCAPTCHA Enterprise site key. |
| InApp Review | `inapp-review` | — | Catalog-only (designed) | Requires Google Play Console setup. |
| InApp Update | `inapp-update` | — | Catalog-only (designed) | Requires Google Play Console setup. |
| Play Integrity | `play-integrity` | — | Catalog-only (designed) | Requires Google Play Console setup. |
| Youtube Player | `youtube-player` | — | Catalog-only (designed) | Requires a YouTube IFrame API key. |

### Monetization

| Component | Type | Subcategory | Status | Note |
| --- | --- | --- | --- | --- |
| In App Billing | `in-app-billing` | General | Catalog-only (designed) | Requires Google Play Console products. |
| Pollfish | `pollfish` | General | Catalog-only (designed) | Requires a Pollfish API key. |
| AdColony Interstitial | `adcolony-interstitial` | Advertising | Catalog-only (designed) | AdColony SDK is retired — no new integration. |
| Amazon Banner | `amazon-banner` | Advertising | Catalog-only (designed) | Amazon Mobile Ads is retired — no new integration. |
| Amazon Interstitial | `amazon-interstitial` | Advertising | Catalog-only (designed) | Amazon Mobile Ads is retired — no new integration. |
| AppLovin Max App Open | `applovin-app-open` | Advertising | Catalog-only (designed) | — |
| AppLovin Max Banner | `applovin-banner` | Advertising | Catalog-only (designed) | — |
| AppLovin Max Interstitial | `applovin-interstitial` | Advertising | Catalog-only (designed) | — |
| AppLovin Max MREC | `applovin-mrec` | Advertising | Catalog-only (designed) | — |
| AppLovin Max Native | `applovin-native` | Advertising | Catalog-only (designed) | — |
| AppLovin Max Rewarded | `applovin-rewarded` | Advertising | Catalog-only (designed) | — |
| Facebook Banner | `facebook-banner` | Advertising | Catalog-only (designed) | — |
| Facebook Interstitial | `facebook-interstitial` | Advertising | Catalog-only (designed) | — |
| Facebook Rewarded Video | `facebook-rewarded-video` | Advertising | Catalog-only (designed) | — |
| Google Ad Manager App Open | `gam-app-open` | Advertising | Catalog-only (designed) | — |
| Google Ad Manager Banner | `gam-banner` | Advertising | Catalog-only (designed) | — |
| Google Ad Manager Interstitial | `gam-interstitial` | Advertising | Catalog-only (designed) | — |
| Google Ad Manager Native Ad Layout | `gam-native` | Advertising | Catalog-only (designed) | — |
| Google Ad Manager Rewarded | `gam-rewarded` | Advertising | Catalog-only (designed) | — |
| Google Ad Manager Rewarded Interstitial | `gam-rewarded-interstitial` | Advertising | Catalog-only (designed) | — |
| Google AdMob App Open | `admob-app-open` | Advertising | Catalog-only (designed) | — |
| Google AdMob Banner | `admob-banner` | Advertising | Catalog-only (designed) | — |
| Google AdMob Interstitial | `admob-interstitial` | Advertising | Catalog-only (designed) | — |
| Google AdMob Native Ad Layout | `admob-native` | Advertising | Catalog-only (designed) | — |
| Google AdMob Rewarded | `admob-rewarded` | Advertising | Catalog-only (designed) | — |
| Google AdMob Rewarded Interstitial | `admob-rewarded-interstitial` | Advertising | Catalog-only (designed) | — |
| LeadBolt | `leadbolt` | Advertising | Catalog-only (designed) | LeadBolt SDK availability is unverified — not integrated. |
| Start.io Banner | `startio-banner` | Advertising | Catalog-only (designed) | — |
| Start.io Cover Ad | `startio-cover` | Advertising | Catalog-only (designed) | — |
| Start.io Interstitial | `startio-interstitial` | Advertising | Catalog-only (designed) | — |
| Start.io MREC Ad | `startio-mrec` | Advertising | Catalog-only (designed) | — |
| Start.io Native Ad Layout | `startio-native` | Advertising | Catalog-only (designed) | — |
| Start.io Rewarded Ad | `startio-rewarded` | Advertising | Catalog-only (designed) | — |
| Tapjoy Offerwall | `tapjoy-offerwall` | Advertising | Catalog-only (designed) | Requires a Tapjoy app key. |
| Unity Banner Ad | `unity-banner` | Advertising | Catalog-only (designed) | — |
| Unity Interstitial Ad | `unity-interstitial` | Advertising | Catalog-only (designed) | — |
| Unity Rewarded Ad | `unity-rewarded` | Advertising | Catalog-only (designed) | — |

### LEGO MINDSTORMS

| Component | Type | Subcategory | Status | Note |
| --- | --- | --- | --- | --- |
| EV3 Color Sensor | `ev3-color-sensor` | LEGO EV3 | Catalog-only (designed) | — |
| EV3 Commands | `ev3-commands` | LEGO EV3 | Catalog-only (designed) | — |
| EV3 Gyro Sensor | `ev3-gyro-sensor` | LEGO EV3 | Catalog-only (designed) | — |
| EV3 Motors | `ev3-motors` | LEGO EV3 | Catalog-only (designed) | — |
| EV3 Sound | `ev3-sound` | LEGO EV3 | Catalog-only (designed) | — |
| EV3 Touch Sensor | `ev3-touch-sensor` | LEGO EV3 | Catalog-only (designed) | — |
| EV3 UI | `ev3-ui` | LEGO EV3 | Catalog-only (designed) | — |
| EV3 Ultrasonic Sensor | `ev3-ultrasonic-sensor` | LEGO EV3 | Catalog-only (designed) | — |
| NXT Color Sensor | `nxt-color-sensor` | LEGO NXT | Catalog-only (designed) | — |
| NXT Direct Commands | `nxt-direct-commands` | LEGO NXT | Catalog-only (designed) | — |
| NXT Drive | `nxt-drive` | LEGO NXT | Catalog-only (designed) | — |
| NXT Light Sensor | `nxt-light-sensor` | LEGO NXT | Catalog-only (designed) | — |
| NXT Sound Sensor | `nxt-sound-sensor` | LEGO NXT | Catalog-only (designed) | — |
| NXT Touch Sensor | `nxt-touch-sensor` | LEGO NXT | Catalog-only (designed) | — |
| NXT Ultrasonic Sensor | `nxt-ultrasonic-sensor` | LEGO NXT | Catalog-only (designed) | — |

### Extension

| Component | Type | Subcategory | Status | Note |
| --- | --- | --- | --- | --- |
| Import extension | `__import-extension` | — | Live (upload dialog) | — |
