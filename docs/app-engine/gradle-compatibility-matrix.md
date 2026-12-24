# App Engine — Gradle & Build Compatibility Matrix

Audit date: 2026-12-21. Updated after Batch 2 on 2026-12-22 and after Batch 2.1 hardening on 2026-12-23. Source of truth: `apps/api/internal/project/export.go` (`WriteAndroidProject`) and the Gradle wrapper files bundled with the export.

## Current exported Android project (as generated today)

| Item | Value | Source |
| --- | --- | --- |
| Gradle wrapper | 8.7 (`gradle-8.7-bin.zip`, asserted by `cmd/verify-android-export`) | `export.go` |
| Android Gradle Plugin | 8.5.2 | `app/build.gradle.kts` template |
| Kotlin Android plugin | 2.0.0 | `build.gradle.kts` template |
| compileSdk | 34 | `app/build.gradle.kts` template |
| minSdk | 24 | `app/build.gradle.kts` template |
| targetSdk | 34 | `app/build.gradle.kts` template |
| Java / Kotlin target | 17 | `compileOptions` / `kotlinOptions` |
| Android runtime | Single `AppCompatActivity` hosting a `WebView` that loads `file:///android_asset/index.html` | `MainActivity.kt` template |
| Dependencies | `androidx.appcompat:appcompat:1.7.0` only | `app/build.gradle.kts` template |
| Manifest permissions | `android.permission.INTERNET` always (Batch 1.1). Batch 2.1 adds `CAMERA` only when the model uses `device-camera`/`camcorder`, and `RECORD_AUDIO` only when it uses `camcorder`/`sound-recorder`/`speech-recognizer`, with optional `<uses-feature android:required="false">` entries. No location or other dangerous permission is declared. | `AndroidManifest.xml` template |
| Minification | Disabled (`isMinifyEnabled = false`) | `app/build.gradle.kts` template |

The export is currently a WebView shell. No native component SDK is present in the template.

## Compatibility warnings (must be verified against current official docs before any integration)

| Topic | Constraint | Impact on this project | Decision |
| --- | --- | --- | --- |
| Google Mobile Ads Next-Gen | Preferred by Google since July 2026; requires minSdk 24 and compileSdk 35+ (`ads-mobile-sdk:1.7.0`) | Current project: minSdk 24 (OK), compileSdk 34 (not OK) | If AdMob/Ad Manager Next-Gen is chosen, compileSdk must move to 35 and AGP/Kotlin must be revalidated. Legacy `play-services-ads:25.6.0` is deprecated. Do not bump silently. |
| Material Components for Android | `material:1.14.0` requires compileSdk 36.1+, minSdk 23+, built with AGP 8.11.1 / Gradle 8.13; Views library is in maintenance mode | Current project: compileSdk 34, AGP 8.5.2, Gradle 8.7 | Use an older compatible version after verification, or make an explicit toolchain upgrade plan. Prefer web-runtime UI first. |
| Firebase BoM | `firebase-bom:35.3.0` (Dec 2026) — verify transitive compileSdk expectations | Current project: compileSdk 34 | Revalidate before adding any Firebase module. |
| Tapjoy | `tapjoy-android-sdk:14.9.0` requires Kotlin 2.0.0 or later | Current Kotlin is 2.0.0 (at the minimum) | Pin and verify build; do not raise Kotlin silently. |
| AppLovin MAX | `applovin-sdk:13.7.1` requires minSdk 24 | Current minSdk 24 (OK) | Verify at integration. |
| Google Navigation SDK | Stricter Gradle/AGP requirements; must not be combined with a separate Google Maps SDK integration in the same app | The catalog has "Navigation" (Maps) and "Google Maps" | The dependency resolver must reject the combination Maps SDK + Navigation SDK in one export. |
| Supabase Kotlin SDK | May require newer Kotlin/Android tooling than Kotlin 2.0.0 | Current template uses Kotlin 2.0.0 | Prefer Supabase REST (HTTP) from the app runtime, or revalidate tooling first. |
| Amazon Mobile Ads | Retired | Catalog rows `amazon-banner`, `amazon-interstitial` | Blocked, not planned. |
| AdColony SDK | Retired | Catalog row `adcolony-interstitial` | Blocked, not planned. |
| Jetty 10 | Not a new production foundation | None | Rejected. |
| Material Design Lite | Not a new production foundation | None | Rejected. |
| ML Kit OCR / Barcode | On-device models; some variants download models from Play Services | OCR, Barcode Scanner, QR Code | Candidate; Batch 2 uses browser TextDetector/BarcodeDetector with honest capability errors. Verify model bundling vs. download choice before a native integration. |
| CameraX | Requires Java 8+ / AndroidX (Java 17 configured — OK) | Camera, Camcorder | Candidate; Batch 2 uses browser getUserMedia/MediaRecorder in WebView. Batch 2.1 adds the native `WebChromeClient` permission flow + conditional `CAMERA`/`RECORD_AUDIO` manifest entries; CameraX is not needed. |
| Media3 | Requires AndroidX + Java 17 (OK); minSdk 21+ | Player, Video Player | Candidate; Batch 2 Video Player uses HTML5 video in WebView. |

## Batch 2 (Media, Drawing, Animation) build impact

- No new Gradle dependency, Gradle/AGP/Kotlin version change, or compileSdk/minSdk change was added.
- Batch 2 runs inside the existing WebView shell as HTML/CSS/JS in the exported `index.html` runtime. No native bridge is registered.
- **Batch 2.1 hardening:** `MainActivity.kt` now uses a `WebChromeClient` with `onPermissionRequest` + runtime `requestPermissions` (`onRequestPermissionsResult`) for `RESOURCE_VIDEO_CAPTURE` and `RESOURCE_AUDIO_CAPTURE`. It accepts only the app's own trusted origin (`file://` + `/android_asset/`), checks the manifest declares the needed `CAMERA`/`RECORD_AUDIO`, requests only the missing runtime permissions, denies on cancel/unknown/overlapping requests, and never auto-grants camera or microphone. `onShowFileChooser` (ACTION_GET_CONTENT) + `onActivityResult` support the file-picker components. `onPause`/`onDestroy` call the page's `window.__ideavenStopMedia()` and release WebView resources.
- The manifest adds `CAMERA` and/or `RECORD_AUDIO` (plus optional `<uses-feature android:required="false">`) only when the embedded model uses the relevant component; a project without those components keeps `INTERNET` only.
- Web Speech API (`SpeechRecognition`) and `TextDetector`/`BarcodeDetector` are not guaranteed in Android WebView; the runtime shows an honest capability error and a manual fallback input when the API is missing. `audio`/video/camera file inputs also fall back to `onShowFileChooser`.
- Yandex Translate calls the IDEAVEN server proxy `POST /api/translate` (`YANDEX_TRANSLATE_API_KEY` + `YANDEX_TRANSLATE_FOLDER_ID` in server env only); the export uses `API_PUBLIC_URL` / `APP_URL` to build the proxy URL and contains no API key. The Android app still needs `INTERNET` for the proxy call.
- **Not verified on Android:** no Android SDK/emulator/device is available in this environment, so the Kotlin `MainActivity`, manifest and runtime permission flow were checked only by static/unit tests on the generated files. A real build + device/emulator test remains required before claiming APK camera/mic support.

## WebView security notes

- `MainActivity` enables JavaScript and DOM storage and loads `file:///android_asset/index.html`. No JavaScript bridge is registered today.
- Media capture is allowed only for the trusted local origin (`file://` under `/android_asset/`) and only for allowlisted video/audio capture resources; denial/cancel results in `request.deny()`, and a runtime permission result is checked before `request.grant()`.
- If a native bridge is added later, keep it behind an allowlist, validate every argument, and do not expose file access to untrusted content.
- The manifest declares `INTERNET` plus `CAMERA`/`RECORD_AUDIO` only when a used component needs them. Do not add other permissions without a component requiring them.
- `Shell` (arbitrary command execution) must not be implemented without a security review.

## Planned dependency resolution (Batch 6, not built yet)

1. Read the Project IR, collect the component types used in every screen.
2. Map each type to entries in the dependency catalog (`component → artifact + version + permission + manifest entries`).
3. Deduplicate artifacts, detect version conflicts and known incompatible pairs (e.g. Maps SDK + Navigation SDK).
4. Merge permissions and manifest declarations; fail the export with a clear issues list on conflicts.
5. Include ONLY required dependencies; an app that uses only web components keeps the single `appcompat` dependency.
6. Add ProGuard/R8 rules per dependency only when minification is enabled (currently disabled).
7. Produce a reproducible build (pinned versions + bundled Gradle wrapper).

## Build-system change policy

No silent upgrade. Any change to AGP, Gradle, Kotlin, compileSdk or targetSdk requires an explicit compatibility plan and re-running the Android export verification first.
