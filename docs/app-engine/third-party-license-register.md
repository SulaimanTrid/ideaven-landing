# App Engine — Third-Party License Register

Audit date: 2026-12-21. License values must be re-verified against the exact artifact version at integration time (licenses can change between releases).

## Already in use

| Component | Artifact | License | Notes |
| --- | --- | --- | --- |
| Editor UI | Next.js, React, TypeScript | MIT / Apache-2.0 | Existing dependencies |
| Icons | `lucide-react` | ISC | Used for the Kodular palette glyphs and menu bar icons (one icon system) |
| Blockly editor | `blockly` | Apache-2.0 | Existing dependency |
| Android export shell | `androidx.appcompat:appcompat` | Apache-2.0 | Only current Gradle dependency |
| Android build tools | Android Gradle Plugin, Kotlin | Apache-2.0 | Build-time only |

## Evaluated candidates (not installed)

| Capability | Artifact | License (verify at exact version) | Class |
| --- | --- | --- | --- |
| Material components | `com.google.android.material:material` | Apache-2.0 | ANDROIDX |
| ConstraintLayout / ViewPager2 / RecyclerView | AndroidX artifacts | Apache-2.0 | ANDROIDX |
| CameraX | `androidx.camera:*` | Apache-2.0 | ANDROIDX |
| Media3 | `androidx.media3:*` | Apache-2.0 | ANDROIDX |
| ExifInterface / Biometric / Room / Credential Manager | AndroidX artifacts | Apache-2.0 | ANDROIDX |
| Lottie | `com.airbnb.android:lottie`, `lottie-web` | Apache-2.0 / MIT | OPEN_SOURCE |
| MapLibre Native Android | `org.maplibre.gl:android-sdk` | BSD-2-Clause (verify) | OPEN_SOURCE |
| Apache Commons Net | `commons-net:commons-net` | Apache-2.0 | OPEN_SOURCE |
| ML Kit Text Recognition / Barcode Scanning | Google ML Kit | Google APIs Terms of Service (proprietary; some parts open source) | VENDOR_SDK |
| Google Mobile Ads (AdMob / Ad Manager) | `play-services-ads` | Google APIs ToS (proprietary) | VENDOR_SDK |
| Google Maps SDK | `play-services-maps` | Google APIs ToS (proprietary) | VENDOR_SDK |
| Google Play services (Auth, Games, Review, Update, Integrity) | Play libraries | Google APIs ToS (proprietary) | VENDOR_SDK |
| Firebase BoM | `com.google.firebase:firebase-bom` | Google APIs ToS / Apache-2.0 depending on module | VENDOR_SDK |
| OneSignal SDK | `com.onesignal:OneSignal` | Verify (OneSignal SDK license) | VENDOR_SDK |
| Supabase Kotlin client | `io.github.jan-tennert.supabase:*` | MIT | OPEN_SOURCE (tooling compatibility warning) |
| AppLovin MAX | `com.applovin:applovin-sdk` | AppLovin proprietary SDK terms | VENDOR_SDK |
| Meta Audience Network | `com.facebook.android:audience-network-sdk` | Meta platform terms (proprietary) | VENDOR_SDK |
| Unity LevelPlay | `com.unity3d.ads:unity-ads` | Unity Ads proprietary terms | VENDOR_SDK |
| Start.io | `com.startapp:inapp-sdk` | Start.io proprietary terms | VENDOR_SDK |
| Tapjoy | `com.tapjoy:tapjoy-android-sdk` | Tapjoy proprietary terms | VENDOR_SDK |
| Pollfish | Pollfish Android SDK | Pollfish proprietary terms | VENDOR_SDK |
| YouTube IFrame Player | YouTube IFrame Player API | YouTube API Services Terms | VENDOR_SDK (web) |

## Rejected / blocked (no license adopted)

| Component | Reason |
| --- | --- |
| Amazon Mobile Ads (`amazon-banner`, `amazon-interstitial`) | Retired |
| AdColony (`adcolony-interstitial`) | Retired |
| LeadBolt | Unverified availability |
| Jetty 10 | Not adopted as production foundation |
| Material Design Lite | Not adopted as production foundation |

## Obligations to carry into the export
- Keep license notices for Apache-2.0 / MIT / ISC / BSD dependencies included in an exported project (only for dependencies actually added).
- Vendor SDKs are governed by their own terms and often additional distribution/consent requirements (ads, tracking). Those must be surfaced in the export notes before enabling any ad/monetization integration.
