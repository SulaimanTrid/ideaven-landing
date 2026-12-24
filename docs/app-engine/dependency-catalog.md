# App Engine — Dependency Catalog

Audit date: 2026-12-21. Scope: every component in `apps/web/src/lib/project-model/kodular-catalog.tsx`.

Status legend: **Integrated** = already part of a shipped path; **Candidate** = evaluated for the Android export, not yet installed or wired; **Blocked** = retired / rejected.

No new Gradle or pnpm dependency was added in Batch 0, Batch 1, Batch 1.1, Batch 2 or Batch 2.1 (Batch 1.1 declares `android.permission.INTERNET` in the export manifest; Batch 2.1 conditionally declares `CAMERA`/`RECORD_AUDIO` only when the model uses a relevant media component and adds the `WebChromeClient` permission flow in `MainActivity.kt`; no artifact or Gradle version changed). Batch 1 (UI, Layout, Dynamic, Utilities) is implemented entirely with the existing web stack and browser APIs (Battery Status, Screen Wake Lock, Web Audio, crypto.subtle, HTML inputs/iframes); no Material/AndroidX view dependency is needed for it. Batch 2 (Media, Drawing, Animation) is also implemented web-first with browser APIs only (`getUserMedia`, `MediaRecorder`, Web Speech API, `TextDetector`, `BarcodeDetector`, FileReader/file inputs, HTML5 audio/video, Canvas 2D, Web Animations API, fetch, and a built-in Lottie subset renderer in JavaScript). No new npm package (for example `lottie-web`) or Gradle artifact (CameraX, Media3, ML Kit, Lottie Android) was added; the existing `qrcode` npm dependency belongs to the publish UI and is not used by the QR Code component. The Android export today is a Kotlin WebView shell (`apps/api/internal/project/export.go`) with a single Gradle dependency: `androidx.appcompat:appcompat:1.7.0`. Every runtime component is implemented as web JavaScript/CSS in the canonical model + export HTML runtime, not as a native Android View.

Coordinates below are the official, maintained artifacts as published by the vendor/Maven at audit time. **Re-verify the exact latest stable version and its license in the vendor documentation before adding any line to `app/build.gradle.kts`.**

### Versions verified on 2026-12-21 (official sources)

| Artifact | Verified stable | Source |
| --- | --- | --- |
| `com.google.android.material:material` | 1.14.0 (requires compileSdk 36.1+, minSdk 23+) | github.com/material-components/material-components-android releases / getting-started |
| `androidx.appcompat:appcompat` | 1.8.0 (template uses 1.7.0) | developer.android.com/jetpack/androidx/releases/appcompat |
| `androidx.core:core-ktx` | 1.20.0 | developer.android.com/jetpack/androidx/releases/core |
| `androidx.activity:activity` | 1.13.1 | developer.android.com/jetpack/androidx/versions |
| `androidx.fragment:fragment` | 1.9.2 | developer.android.com/jetpack/androidx/versions |
| `androidx.constraintlayout:constraintlayout` | 2.2.2 | developer.android.com/jetpack/androidx/releases/constraintlayout |
| `androidx.recyclerview:recyclerview` | 1.4.0 | developer.android.com/jetpack/androidx/releases/recyclerview |
| `androidx.biometric:biometric` | 1.4.0 | developer.android.com/jetpack/androidx/releases/biometric |
| `androidx.exifinterface:exifinterface` | 1.4.2 | developer.android.com/jetpack/androidx/releases/exifinterface |
| `androidx.credentials:credentials` | 1.6.0 | developer.android.com/jetpack/androidx/releases/credentials |
| `com.airbnb.android:lottie` | 6.7.1 | github.com/airbnb/lottie-android releases / central.sonatype.com |
| `androidx.camera:camera-*` | 1.7.0 | developer.android.com/jetpack/androidx/releases/camera |
| `androidx.media3:media3-exoplayer`, `media3-ui` | 1.11.1 | developer.android.com/jetpack/androidx/releases/media3 |
| `com.google.mlkit:text-recognition` (bundled) | 16.0.1 | developers.google.com/ml-kit/vision/text-recognition/v2/android |
| `com.google.android.gms:play-services-mlkit-text-recognition` (unbundled) | 19.0.2 | developers.google.com/ml-kit/release-notes |
| `com.google.mlkit:barcode-scanning` (bundled) | 17.3.0 | developers.google.com/ml-kit/release-notes |
| `com.google.android.gms:play-services-mlkit-barcode-scanning` (unbundled) | 18.3.1 | developers.google.com/ml-kit/release-notes |
| `com.google.android.gms:play-services-maps` | 20.1.0 | developers.google.com/android/guides/setup |
| `com.google.android.gms:play-services-location` | 21.4.0 | developers.google.com/android/guides/setup |
| `org.maplibre.gl:android-sdk` | 13.8.0 | maplibre.org/maplibre-native/docs/book/platforms/android/release.html |
| `com.google.firebase:firebase-bom` | 35.3.0 | firebase.google.com/support/release-notes/android |
| `com.onesignal:OneSignal` | 5.11.2 | central.sonatype.com/artifact/com.onesignal/OneSignal |
| `com.android.billingclient:billing-ktx` | 9.2.1 | developer.android.com/google/play/billing/release-notes |
| `com.google.android.libraries.ads.mobile.sdk:ads-mobile-sdk` (Next-Gen) | 1.7.0 (minSdk 24, compileSdk 35+) | developers.google.com/admob/android/next-gen/sdk |
| `com.google.android.gms:play-services-ads` (Legacy) | 25.6.0 | developers.google.com/admob/android/sdk |
| `com.applovin:applovin-sdk` | 13.7.1 (minSdk 24) | github.com/AppLovin/AppLovin-MAX-SDK-Android/releases |
| `com.facebook.android:audience-network-sdk` | 6.22.1 | developers.facebook.com/documentation/audience-network/setting-up/platform-setup/android/add-sdk |
| `com.startapp:inapp-sdk` | 5.5.2 | support.start.io Android SDK change log / central.sonatype.com |
| `com.unity3d.ads:unity-ads` | 9.8.0 (LevelPlay Android) | docs.unity.com/en-us/grow/levelplay/sdk/android/changelog |
| `com.tapjoy:tapjoy-android-sdk` | 14.9.0 (requires Kotlin 2.0.0+) | docs.unity.com/en-us/grow/offerwall/android/introduction/quickstart |
| `com.pollfish:pollfish-googleplay` | 6.5.0 | pollfish.com/docs/android/google-play |

Note: Material 1.14.0 needs compileSdk 36.1+; GMA Next-Gen needs compileSdk 35+. The current export template uses compileSdk 34, so adopting either needs an explicit build-tool upgrade decision. Prefer web-runtime implementations for components that do not need native APIs.

## 1. Built-in web runtime (BUILT_IN / WEB_PACKAGE) — Integrated

| Capability | Technology | Class | Notes |
| --- | --- | --- | --- |
| Editor, palette, inspector, canvas | Next.js + React + TypeScript (existing) | WEB_PACKAGE | Existing stack; no additions |
| Blockly editor | `blockly` (existing) | WEB_PACKAGE | Existing dependency |
| Icons | `lucide-react` 1.92.0 (existing) | WEB_PACKAGE (ISC) | Palette glyphs for all 203 catalog rows use this one icon system; no second icon library |
| Audio, speech, canvas, file, geolocation, accelerometer | Browser Web APIs | BUILT_IN | Already used by the live web components |
| Media, Drawing, Animation (Batch 2) | Browser APIs: getUserMedia, MediaRecorder, Web Speech, TextDetector, BarcodeDetector, FileReader, HTML5 media, Canvas 2D, Web Animations API, fetch | BUILT_IN | Implemented web-first; no new package installed. Support varies by browser/WebView (see notes below) |
| 3D rendering | Three.js (existing) | WEB_PACKAGE | Existing dependency |

## 2. Android export shell — Integrated

| Artifact | Coordinate | Class | Notes |
| --- | --- | --- | --- |
| Android Gradle Plugin | `com.android.application` 8.5.2 | BUILD_TOOL | Existing export template |
| Kotlin Android plugin | `org.jetbrains.kotlin.android` 2.0.0 | BUILD_TOOL | Existing export template |
| AppCompat | `androidx.appcompat:appcompat:1.7.0` | ANDROIDX | Only current dependency |

## 3. UI, Layout, Dynamic Components — Batch 1 (implemented web-first; native candidates not installed)

| Capability | Candidate artifact | Class | Permission / config | Status |
| --- | --- | --- | --- | --- |
| Material components (TextInputLayout, Chip, TabLayout, BottomNavigationView, SwipeRefreshLayout, CoordinatorLayout, BottomSheetDialog, ViewPager2, RecyclerView, CardView) | `com.google.android.material:material` (stable) | ANDROIDX | None | Not installed — Batch 1 runs as web HTML/CSS/JS in WebView |
| Constraint layouts | `androidx.constraintlayout:constraintlayout` | ANDROIDX | None | Candidate |
| ViewPager2 / RecyclerView | `androidx.viewpager2:viewpager2`, `androidx.recyclerview:recyclerview` | ANDROIDX | None | Candidate |
| Lottie (Lottie component) | `com.airbnb.android:lottie` + `lottie-web` (npm) | OPEN_SOURCE (Apache-2.0) | None | Candidate |
| Date/Time pickers, Spinner, RatingBar, SeekBar/Slider, ProgressBar, CheckBox, RadioButton, Switch | Android framework Views | BUILT_IN | None | Not installed — Batch 1 uses native HTML inputs/buttons in WebView |
| Shell | Android `Runtime.exec` via a host Activity | BUILT_IN | No separate SDK; security review required | Candidate (high risk) |

## 4. Media, Drawing & Animation — Batch 2 (implemented web-first; native artifacts not installed)

Batch 2 is implemented in the canonical web runtime and export HTML runtime with browser APIs only. The rows below stay candidates for a future native Android integration; no artifact or Gradle dependency was added in Batch 2 or Batch 2.1. Batch 2.1 adds the native Android permission flow for WebView media (`WebChromeClient.onPermissionRequest` + runtime `requestPermissions`) and conditionally declares `CAMERA`/`RECORD_AUDIO` in the export manifest only when the model needs them; a project without media components keeps `INTERNET` only. `TextDetector`/`BarcodeDetector` support varies by WebView version and falls back with an honest error + manual input. Lottie uses the built-in subset renderer (shape layers, fill, basic transform keyframes) with an explicit unsupported-feature warning, not `lottie-web` or `com.airbnb.android:lottie`.

| Capability | Candidate artifact | Class | Permission / config | Status |
| --- | --- | --- | --- | --- |
| Camera, Camcorder | `androidx.camera:camera-core`, `camera-camera2`, `camera-lifecycle`, `camera-view` (CameraX) | ANDROIDX | `CAMERA` (+ `RECORD_AUDIO` for camcorder); runtime permission | Candidate — web-first Batch 2 uses getUserMedia/MediaRecorder; Batch 2.1 adds the WebView `WebChromeClient` runtime permission flow + conditional manifest permission (device test pending); native artifact not installed |
| Player / Video Player / Audio | `androidx.media3:media3-exoplayer`, `media3-ui` | ANDROIDX | None (network for streams) | Candidate — Batch 2 Video Player uses HTML5 video in WebView; native artifact not installed |
| Image Picker / Video Picker / Audio Picker | Android Photo Picker (AndroidX Activity Result contracts) | BUILT_IN / ANDROIDX | None for picker | Candidate — Batch 2 uses browser file inputs + FileReader |
| Image metadata | `androidx.exifinterface:exifinterface` | ANDROIDX | `READ_MEDIA_IMAGES` on older APIs | Candidate — Batch 2 reads HTML media dimensions/duration |
| OCR | ML Kit Text Recognition (`com.google.mlkit:text-recognition`, on-device) | VENDOR_SDK | Optional bundled model download | Candidate — Batch 2 uses browser TextDetector with honest capability error |
| Barcode Scanner / QR Code | ML Kit Barcode Scanning (`com.google.mlkit:barcode-scanning`) | VENDOR_SDK | Camera | Candidate — Batch 2 QR Code uses browser BarcodeDetector with honest capability error |
| Speech Recognizer / Text To Speech | Android `SpeechRecognizer`, `TextToSpeech` | BUILT_IN | `RECORD_AUDIO` for recognizer | Candidate — Speech Recognizer uses Web Speech API; native WebView speech not wired |
| Sound Recorder | `MediaRecorder` | BUILT_IN | `RECORD_AUDIO` | Candidate — web-first Batch 2 uses browser getUserMedia/MediaRecorder |
| Yandex Translate | Yandex Cloud Translate API v2 (`https://translate.api.cloud.yandex.net/translate/v2/translate`) | BACKEND_SERVICE | `YANDEX_TRANSLATE_API_KEY` + `YANDEX_TRANSLATE_FOLDER_ID` in server env only | Integrated via server proxy `POST /api/translate` (Batch 2.1); frontend/export call the proxy and carry no key; legacy `apiKey` props are stripped from IR/import/export. Live vendor call not tested here because no key is configured; tests use an `httptest` stub for the official request/response shape |

## 5. Maps, Sensors, Connectivity, LEGO — Batch 3 candidates

| Capability | Candidate artifact | Class | Permission / config | Status |
| --- | --- | --- | --- | --- |
| Map, Marker, Polygon, Circle, Line String | Google Maps SDK for Android (`com.google.android.gms:play-services-maps`) **or** MapLibre Native (`org.maplibre.gl:android-sdk`) | VENDOR_SDK / OPEN_SOURCE | Google Maps API key; MapLibre style URL | Candidate — pick ONE provider per app |
| Feature Collection | GeoJSON parsing (app code, no extra SDK) | BUILT_IN | None | Candidate |
| Sensors (accelerometer, gravity, gyroscope, light, magnetic field, pressure, proximity, sound level, temperature, hygrometer, pedometer, orientation) | Android `SensorManager` + `Sensor` types | BUILT_IN | None | Candidate |
| Location Sensor | Android `LocationManager` / Play Services Location | BUILT_IN / VENDOR_SDK | `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION` | Candidate |
| Biometric Prompt | `androidx.biometric:biometric` | ANDROIDX | `USE_BIOMETRIC` | Candidate |
| Near Field | Android `NfcAdapter` | BUILT_IN | `NFC` | Candidate |
| Bluetooth Admin / Client / Server | Android Bluetooth/BLE APIs (or web Web Bluetooth in browser) | BUILT_IN | `BLUETOOTH_SCAN`, `BLUETOOTH_CONNECT`, `BLUETOOTH_ADVERTISE` (API 31+) | Candidate |
| Wifi | Android `WifiManager` | BUILT_IN | `ACCESS_WIFI_STATE`, `CHANGE_WIFI_STATE` | Candidate |
| Network | Android `ConnectivityManager` | BUILT_IN | `ACCESS_NETWORK_STATE` | Candidate |
| Download | Android `DownloadManager` | BUILT_IN | `INTERNET`, notifications | Candidate |
| FTP | Apache Commons Net (`commons-net:commons-net`) | OPEN_SOURCE (Apache-2.0) | `INTERNET` | Candidate |
| Arduino / USB Serial | Android USB Host API (`UsbManager`) | BUILT_IN | `USB_PERMISSION` / device filter | Candidate |
| EV3 / NXT (LEGO MINDSTORMS) | Android Bluetooth SPP + LEGO EV3/NXT command protocol (app code) | BUILT_IN + OPEN protocol docs | `BLUETOOTH_*` | Candidate — hardware required to verify |
| Activity Starter | Android `Intent` | BUILT_IN | None | Candidate |
| Supabase Authentication | Supabase Auth REST (or Supabase Kotlin SDK, see compatibility matrix) | BACKEND_SERVICE | Project URL + publishable key | Candidate |

## 6. Storage, Cloud, Google, Social — Batch 4 candidates

| Capability | Candidate artifact | Class | Permission / config | Status |
| --- | --- | --- | --- | --- |
| SQLite | Android `SQLiteOpenHelper` / Room (`androidx.room:room-runtime`, `room-compiler`) | BUILT_IN / ANDROIDX | None | Candidate |
| File, Tiny DB | App-private storage (`Context.filesDir`) | BUILT_IN | None | Candidate |
| Spreadsheet | Google Sheets REST API via user OAuth | BACKEND_SERVICE | OAuth client | Candidate |
| Supabase Database / Storage | Supabase REST (PostgREST, Storage) | BACKEND_SERVICE | Project URL + publishable key; private keys server-side only | Candidate |
| Cloudinary | Cloudinary unsigned upload REST | BACKEND_SERVICE | Cloud name + upload preset | Candidate |
| Tiny Web DB | IDEAVEN backend or user REST endpoint | BACKEND_SERVICE | Endpoint URL | Candidate |
| Firebase Firestore / Realtime DB / Storage / Auth / Remote Config / FCM | Firebase Android BoM (`com.google.firebase:firebase-bom`) modules | VENDOR_SDK | `google-services.json`; per-service config | Candidate |
| OneSignal (InApp Messages, Management, Notifications) | OneSignal Android SDK (`com.onesignal:OneSignal`) | VENDOR_SDK | OneSignal App ID + FCM | Candidate |
| Google Account Picker | AndroidX Credential Manager (`androidx.credentials:credentials`, `credentials-play-services-auth`) | ANDROIDX | Google OAuth client ID | Candidate |
| Google Play Games | Play Games Services SDK | VENDOR_SDK | Play Console project | Candidate |
| Google reCaptcha | reCAPTCHA Enterprise SDK | VENDOR_SDK | Site key | Candidate |
| InApp Review / InApp Update | Play Core (`com.google.android.play:review`, `app-update`) | VENDOR_SDK | Play Console | Candidate |
| Play Integrity | Play Integrity API (`com.google.android.play:integrity`) | VENDOR_SDK | Play Console | Candidate |
| Youtube Player | YouTube IFrame Player API (WebView) | VENDOR_SDK | API key | Candidate |
| Contact / Email / Phone / SMS Picker | Android ContactsContract, Intents, `SmsManager` | BUILT_IN | `READ_CONTACTS`, `SEND_SMS`, `CALL_PHONE` (runtime) | Candidate |
| Twitter / X | X API v2 | BACKEND_SERVICE | Bearer token server-side | Candidate |

## 7. Monetization — Batch 5 candidates

| Capability | Candidate artifact | Class | Config | Status |
| --- | --- | --- | --- | --- |
| In App Billing | Play Billing Library (`com.android.billingclient:billing-ktx`) | VENDOR_SDK | Play Console products | Candidate |
| Google AdMob / Ad Manager | Google Mobile Ads SDK (`com.google.android.gms:play-services-ads`) | VENDOR_SDK | AdMob App ID + ad unit IDs | Candidate — see compatibility warning (Next-Gen requires minSdk 24 / compileSdk 35) |
| AppLovin MAX (all formats) | AppLovin MAX SDK (`com.applovin:applovin-sdk`) | VENDOR_SDK | SDK key + ad unit IDs | Candidate |
| Meta Audience Network (Facebook Banner/Interstitial/Rewarded) | `com.facebook.android:audience-network-sdk` | VENDOR_SDK | Placement IDs + audience network app ID | Candidate |
| Unity LevelPlay (Unity ads) | `com.unity3d.ads:unity-ads` | VENDOR_SDK | Game ID + placement IDs | Candidate |
| Start.io (all formats) | `com.startapp:inapp-sdk` | VENDOR_SDK | App ID | Candidate |
| Tapjoy Offerwall | `com.tapjoy:tapjoy-android-sdk` | VENDOR_SDK | App key | Candidate |
| Pollfish | Pollfish Android SDK | VENDOR_SDK | API key | Candidate — verify current Maven artifact |
| Amazon Banner / Interstitial | — | BLOCKED | Amazon Mobile Ads is retired | Not planned |
| AdColony Interstitial | — | DEPRECATED / BLOCKED | AdColony SDK retired | Not planned |
| LeadBolt | — | BLOCKED | Availability unverified; no maintained SDK found | Not planned |

## 8. Extensions — Batch 6

| Capability | Approach | Class | Status |
| --- | --- | --- | --- |
| Import extension (upload file) | Existing manifest-package import dialog (`import-extension.tsx`): validated + registered, blocks appear in Blocks mode | BUILT_IN (IDEAVEN package format) | Integrated (IDEAVEN manifest packages only) |
| Kodular `.aix` compatibility | Would require parsing Android library archives (manifest, classes.jar, resources, `@DesignerComponent` annotations) | — | **Not implemented.** The importer does not claim `.aix` compatibility. Treated as untrusted input if added later. |

## 9. Explicitly rejected foundations

- Jetty 10 — not adopted.
- Material Design Lite — not adopted.
- Amazon Mobile Ads, AdColony — retired, not adopted.
