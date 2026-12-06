# StrikeForce

**StrikeForce** is a 2D run-and-gun action game built with **TypeScript** and **Phaser 4 (`4.2.1`)**, featuring 8 stages, 8 bosses, multiple visual themes, physical gamepad support, and built-in mobile touch controls (`RetroController` / Pillowfort touch-gamepad fallback).

> **Repository Status:**  
> This repository contains the TypeScript game source ([`src/`](src)), [`index.html`](index.html), [`manifest.webmanifest`](manifest.webmanifest), [`assets/`](assets), prebuilt web bundle ([`dist/bundle.js`](dist/bundle.js)), and [`pillowfort/`](pillowfort) type definitions. It does **not** include `node_modules` or a native `android/` wrapper by default — [`build-android.ps1`](build-android.ps1) automates all setup and Android packaging on Windows.

---

## Quick Automated Build (Windows PowerShell)

[`build-android.ps1`](build-android.ps1) is a self-contained Windows PowerShell script designed to work even on a **fresh Windows 10/11 machine** (with internet access).

### Run on Any Windows Laptop
```powershell
powershell -ExecutionPolicy Bypass -File .\build-android.ps1
```

### Common Commands
```powershell
# 1. First-time full setup & build (debug APK, release APK, Play Store AAB -> AB-dist/)
powershell -ExecutionPolicy Bypass -File .\build-android.ps1

# 2. Fast rebuild after code/asset edits (skips npm install if node_modules exists)
powershell -ExecutionPolicy Bypass -File .\build-android.ps1 -SkipInstall

# 3. Clean Gradle rebuild
powershell -ExecutionPolicy Bypass -File .\build-android.ps1 -Clean

# 4. Play Store production release with your own keystore & version bump
powershell -ExecutionPolicy Bypass -File .\build-android.ps1 `
  -VersionName "1.0.1" `
  -VersionCode 2 `
  -KeystorePath "C:\keys\strikeforce-upload.jks" `
  -KeyAlias "strikeforce" `
  -StorePass "<store-password>" `
  -KeyPass "<key-password>"

# 5. Install the generated debug APK directly onto a USB-connected Android phone
adb install -r .\AB-dist\StrikeForce-v1.0.0-debug.apk
```

### What `build-android.ps1` Automates
1. **Windows Dependencies:** Detects or auto-installs **Node.js LTS** (`winget`), **JDK 21–27** (uses Android Studio JBR or installs Temurin JDK 21 via `winget`), and **Android SDK** (uses existing `ANDROID_HOME` or downloads Android Command Line Tools, accepts SDK licenses, and installs `platform-tools` + target SDK platform).
2. **Project & npm Setup:** Creates `package.json` and `tsconfig.json` if missing, and installs `phaser@4.2.1`, `@capacitor/core`, `typescript`, `esbuild`, `@capacitor/cli`, and `@capacitor/android`.
3. **Offline Web Build (`www/`):** Runs `tsc --noEmit`, bundles `src/main.ts` + Phaser into `www/dist/bundle.js`, copies `assets/` and `manifest.webmanifest`, and removes external CDN `<script>` tags from `www/index.html` so the Android app runs 100% offline.
4. **Capacitor Android Setup (`android/`):** Creates `capacitor.config.json` and `android/` if missing, runs `npx cap sync android`, writes `android/local.properties`, and configures `sensorLandscape` orientation in `AndroidManifest.xml`.
5. **Release Keystore & Signing:** Generates a PKCS12 `.jks` keystore if missing (default: `%USERPROFILE%\.android\strikeforce-upload.jks`), writes `android/keystore.properties` (git-ignored), and injects `signingConfigs.release` into `android/app/build.gradle`.
6. **APK & AAB Packaging (`AB-dist/`):** Runs `gradlew.bat assembleDebug assembleRelease bundleRelease` and copies all deliverables into `AB-dist/`:
   - `AB-dist\StrikeForce-v<VersionName>-debug.apk` — Direct testing / USB sideload APK
   - `AB-dist\StrikeForce-v<VersionName>-release.apk` — Signed release APK for direct distribution
   - `AB-dist\StrikeForce-v<VersionName>-release.aab` — Signed Android App Bundle for Google Play Console
   - `AB-dist\build-info.txt` — Version, App ID, keystore reference, and `adb install` command

### Script Parameters
| Parameter | Default | Description |
| --- | --- | --- |
| `-AppName` | `"StrikeForce"` | Display app name and output file prefix |
| `-AppId` | `"com.strikeforce.game"` | Android `applicationId` / package name |
| `-VersionName` | `"1.0.0"` | Android `versionName` and artifact filename tag |
| `-VersionCode` | `1` | Integer Android `versionCode` (must increment for each Play Store upload) |
| `-OutputDir` | `"AB-dist"` | Output folder for packaged APK, AAB, and `build-info.txt` |
| `-KeystorePath` | `"$env:USERPROFILE\.android\strikeforce-upload.jks"` | Path to upload/release `.jks` keystore (created if missing) |
| `-KeyAlias` | `"strikeforce"` | Key alias inside the keystore |
| `-StorePass` | `"StrikeForce#2026"` | Keystore password (override for production Play Store releases) |
| `-KeyPass` | *(same as `-StorePass`)* | Key password |
| `-SkipInstall` | `$false` | Forces skipping `npm install` when `node_modules/` already exists (already skipped automatically when all required packages are present) |
| `-ForceInstall` | `$false` | Re-runs `npm install` even if all required packages are already present in `node_modules/` |
| `-Clean` | `$false` | Runs Gradle `clean` before building APK and AAB |

---

## Table of Contents

0. [Tech Stack & Module Breakdown](#tech-stack--module-breakdown)
1. [All Required Dependencies (Windows)](#1-all-required-dependencies-windows)
2. [Build & Run Locally on Windows](#2-build--run-locally-on-windows)
3. [Wrap for Android with Capacitor](#3-wrap-for-android-with-capacitor)
4. [Generate a Direct APK File](#4-generate-a-direct-apk-file)
5. [Generate a Signed AAB for Google Play Store](#5-generate-a-signed-aab-for-google-play-store)
6. [Troubleshooting on Windows](#6-troubleshooting-on-windows)

---

## Tech Stack & Module Breakdown

| Layer / Feature | Technology & Version | Where It Is Used (Modules / Files) |
| --- | --- | --- |
| **Language & Typing** | **TypeScript** (`ES2020` target, `typescript@^5.x`) | All game modules in [`src/`](src) (`main.ts`, `types.ts`, `platform.ts`, `scenes/`, `entities/`, `graphics/`, `audio/`, `data/`, `input/`, `ui/`) |
| **Game Engine & Renderer** | **Phaser `4.2.1`** (`Phaser.AUTO` WebGL/Canvas, `Phaser.Scale.RESIZE`) | Engine setup & tile-sprite hardware repeat patch in [`src/main.ts`](src/main.ts); scene lifecycle across [`BootScene.ts`](src/scenes/BootScene.ts), [`SplashScene.ts`](src/scenes/SplashScene.ts), [`TitleScene.ts`](src/scenes/TitleScene.ts), [`GameScene.ts`](src/scenes/GameScene.ts) |
| **2D Physics & Combat** | **Phaser Arcade Physics** (`gravity.y = 980`) | Player movement/platforms, enemies, mini-bosses, 8 stage bosses, and projectiles in [`Player.ts`](src/entities/Player.ts), [`EnemyManager.ts`](src/entities/EnemyManager.ts), [`MiniBoss.ts`](src/entities/MiniBoss.ts), [`BossManager.ts`](src/entities/BossManager.ts), [`ProjectileManager.ts`](src/entities/ProjectileManager.ts) |
| **Procedural Textures & Art** | **HTML5 Canvas 2D API** (`CanvasRenderingContext2D`) + PNG spritesheets & parallax layers | Runtime themed tiles/powerups/particles in [`PixelAtlas.ts`](src/graphics/PixelAtlas.ts); theme configs in [`themes.ts`](src/data/themes.ts) & [`ThemeModal.ts`](src/ui/ThemeModal.ts); static art in [`assets/sprites/`](assets/sprites), [`assets/backgrounds/`](assets/backgrounds), [`assets/ui/`](assets/ui) |
| **Audio & Soundtrack** | **Web Audio API** (`AudioContext`, `DynamicsCompressorNode`) + **HTML5 Audio** (`.mp3`) | Procedural SFX/weapon buffer synthesis and looping BGM playback (`bgm_title.mp3`, `bgm_stage.mp3`, `bgm_boss.mp3`) in [`SoundManager.ts`](src/audio/SoundManager.ts) & [`assets/audio/`](assets/audio) |
| **Stage & Game Data** | **TypeScript Data Configs** | 8 sector layouts, hazards, bridges, ambushes, and difficulty/weapon definitions in [`stages.ts`](src/data/stages.ts) & [`types.ts`](src/types.ts) |
| **Controls & Input** | **Phaser Keyboard/Multi-Touch** (`activePointers: 4`), **W3C Gamepad API**, **DOM Touch Overlay**, **Pillowfort Touch Gamepad SDK `v1`** | Keyboard/pointer aiming in [`Player.ts`](src/entities/Player.ts); USB/Bluetooth controller polling in [`GamepadManager.ts`](src/input/GamepadManager.ts); built-in mobile D-pad/buttons in [`RetroController.ts`](src/ui/RetroController.ts); Pillowfort overlay types in [`pillowfort/gamepad.d.ts`](pillowfort/gamepad.d.ts) |
| **Save / Persistence** | **Web Storage API (`localStorage` + in-memory fallback)** & **Pillowfort Storage SDK `v1`** | Progress, high scores, cleared stages, mute & theme state in [`platform.ts`](src/platform.ts) & [`pillowfort/storage.d.ts`](pillowfort/storage.d.ts) |
| **UI Shell, Font & PWA** | **HTML5 / CSS3** (`100dvh`), **Silkscreen TTF** (SIL OFL 1.1), **Web App Manifest** | Viewport/shell in [`index.html`](index.html); pixel font in [`assets/fonts/`](assets/fonts); install/icon metadata in [`manifest.webmanifest`](manifest.webmanifest) & [`assets/icons/`](assets/icons) |
| **Bundler & Build Tooling** | **esbuild** (`es2020`, IIFE bundle) & **Node.js / npm** (18/20+ LTS) | Compiles `src/main.ts` into [`dist/bundle.js`](dist/bundle.js) (or `www/dist/bundle.js` with Phaser bundled for offline Android) |
| **Android Packaging** | **Capacitor** (`@capacitor/core`, `@capacitor/cli`, `@capacitor/android`), **Android Gradle Plugin 9**, **JDK 21–27**, **Android SDK** (`platform-tools`, `cmdline-tools`) | Automated by [`build-android.ps1`](build-android.ps1) to wrap `www/` into `android/`, sign with `keytool` (PKCS12 `.jks`), and build `.apk` & `.aab` into `AB-dist/` |

---

## 1. All Required Dependencies (Windows)

### A. For Building & Running the Game Locally (Web / Browser)
| Dependency | Version / Details | Download / Install |
| --- | --- | --- |
| **Node.js & npm** | Node.js **18 LTS or 20+ LTS** (includes `npm` and `npx`) | [nodejs.org](https://nodejs.org/) (Windows `.msi` installer) |
| **Phaser** | `phaser@4.2.1` (matches `index.html`) | Installed via `npm` |
| **TypeScript** | `typescript@^5.x` (type-checking `src/**/*.ts` and `pillowfort/*.d.ts`) | Installed via `npm` |
| **Bundler (`esbuild`)** | `esbuild` (compiles `src/main.ts` into `dist/bundle.js`) | Installed via `npm` |
| **Local HTTP Server** | `serve` (`npx serve .`) or Python 3 (`python -m http.server`) | `npx serve` (no global install needed) |

### B. Additional Dependencies for Android APK / AAB Builds
| Dependency | Version / Details | Download / Install |
| --- | --- | --- |
| **Java Development Kit (JDK)** | **JDK 21–27** (required by Capacitor 9 / Gradle 9 / AGP 9) | Bundled with Android Studio (JBR) or [Adoptium Temurin JDK 21](https://adoptium.net/) |
| **Android Studio** | Latest stable (includes Android SDK, Gradle, Emulator, `adb`) | [developer.android.com/studio](https://developer.android.com/studio) |
| **Android SDK & Tools** | Android SDK Platform (API 37 / matching `variables.gradle`), Android SDK Build-Tools, Android SDK Platform-Tools (`adb`) | Installed via Android Studio **SDK Manager** |
| **Capacitor** | `@capacitor/core`, `@capacitor/cli`, `@capacitor/android` | Installed via `npm` |

#### Recommended Windows Environment Variables
After installing Android Studio and JDK, set these in **Windows Settings → System → About → Advanced system settings → Environment Variables**:
- `JAVA_HOME`: e.g. `C:\Program Files\Android\Android Studio\jbr` (or your Temurin JDK 21 path)
- `ANDROID_HOME`: `C:\Users\<YourUsername>\AppData\Local\Android\Sdk`
- Add to `Path`:
  - `%JAVA_HOME%\bin`
  - `%ANDROID_HOME%\platform-tools`

Verify in **PowerShell**:
```powershell
node -v
npm -v
java -version
adb version
```

---

## 2. Build & Run Locally on Windows

Open **PowerShell** in the project root (`D:\AB-Git\StrikeForce`).

### Step 1: Initialize `package.json` and Install Dependencies
If `package.json` does not exist yet:

```powershell
npm init -y
npm install phaser@4.2.1
npm install -D typescript esbuild
```

### Step 2: Create `tsconfig.json` (if not present)
Create a `tsconfig.json` in the project root so TypeScript recognizes both `src/` and `pillowfort/*.d.ts`:

```json
{
  "compilerOptions": {
    "target": "ES2020",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "noEmit": true
  },
  "include": ["src/**/*.ts", "pillowfort/**/*.d.ts"]
}
```

Run type-checking:
```powershell
npx tsc --noEmit
```

### Step 3: Build `dist/bundle.js`
[`index.html`](index.html) loads `dist/bundle.js` as a standard script. Build it with `esbuild`:

- **Option A — Bundle `phaser` inside `dist/bundle.js` (recommended for offline & Android):**
  ```powershell
  npx esbuild src/main.ts --bundle --outfile=dist/bundle.js --sourcemap --target=es2020
  ```
- **Option B — Watch mode while developing:**
  ```powershell
  npx esbuild src/main.ts --bundle --outfile=dist/bundle.js --sourcemap --target=es2020 --watch
  ```

> **Note:** [`index.html`](index.html) also includes `<script src="https://cdn.jsdelivr.net/npm/phaser@4.2.1/dist/phaser.min.js" ...>` and Pillowfort CDN scripts. When bundling `phaser` into `dist/bundle.js` for offline/Android use, you can remove the Phaser CDN `<script>` tag from your packaged copy so the game never depends on external CDNs. [`src/platform.ts`](src/platform.ts) already falls back safely to `localStorage` and the built-in touch controller ([`src/ui/RetroController.ts`](src/ui/RetroController.ts)) when Pillowfort scripts are unavailable.

### Step 4: Serve and Run in Browser
Do **not** open `index.html` directly via `file://` (browser CORS blocks local images, fonts, and MP3 audio in `assets/`). Start a local HTTP server from the project root:

```powershell
npx serve . -l 8080
```
*(Or using Python: `python -m http.server 8080`)*

Then open in Chrome / Edge:
```text
http://localhost:8080
```

> **Tip (Testing Mobile Touch Controls on Desktop):**  
> Open Chrome DevTools (`F12`), click **Toggle device toolbar** (`Ctrl+Shift+M`), select a mobile preset (e.g., Pixel 7), and refresh.

---

## 3. Wrap for Android with Capacitor

Because this project is a TypeScript + Phaser web game and does not yet contain a native `android/` project, **Capacitor** is the cleanest way to package it for Android Studio, APKs, and Play Store AABs.

### Step 1: Install Capacitor
In the project root (`D:\AB-Git\StrikeForce`):

```powershell
npm install @capacitor/core
npm install -D @capacitor/cli @capacitor/android
```

### Step 2: Prepare the `www` Web Output Folder
Capacitor packages a dedicated web directory (commonly `www/`) containing only the files needed at runtime:

```powershell
# Build the game bundle first
npx esbuild src/main.ts --bundle --minify --outfile=dist/bundle.js --target=es2020

# Create www/ and copy runtime files
New-Item -ItemType Directory -Force -Path www | Out-Null
Copy-Item index.html www\index.html
Copy-Item -Recurse -Force dist www\dist
Copy-Item -Recurse -Force assets www\assets
```

> **Offline Android Tip:** In `www\index.html`, remove the external `<script src="https://...">` CDN tags (since `phaser` is bundled in `www\dist\bundle.js`) so the APK/AAB works 100% offline.

### Step 3: Initialize Capacitor and Add Android Platform
```powershell
npx cap init "StrikeForce" com.strikeforce.neonvanguard --web-dir=www
npx cap add android
npx cap sync android
```

### Step 4: Run on an Android Phone or Emulator
1. Enable **Developer options** and **USB debugging** on your Android phone, then connect it via USB (or create an AVD in Android Studio).
2. Verify device detection:
   ```powershell
   adb devices
   ```
3. Open the Android project in Android Studio:
   ```powershell
   npx cap open android
   ```
4. Wait for Gradle Sync to finish in Android Studio, select your device/emulator from the toolbar, and click **Run (`Shift+F10`)**.

> Whenever you edit game code in `src/` or files in `assets/`, rebuild `dist/bundle.js`, copy to `www/`, and run `npx cap sync android`.

---

## 4. Generate a Direct APK File

You can generate an APK using either **Android Studio (GUI)** or **PowerShell (CLI)**.

### Method A: Debug APK (Fastest for Direct Testing on Your Phone)

**Using Android Studio:**
1. Open the `android/` folder in Android Studio (`npx cap open android`).
2. In the top menu: **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
3. Once complete, click **locate** in the notification popup.

**Using Windows PowerShell:**
```powershell
cd android
.\gradlew.bat assembleDebug
```

**Output APK path:**
```text
android\app\build\outputs\apk\debug\app-debug.apk
```

**Install directly to your connected Android phone via USB:**
```powershell
adb install -r android\app\build\outputs\apk\debug\app-debug.apk
```
*(Or copy `app-debug.apk` to your phone and open it to sideload.)*

---

### Method B: Signed Release APK (For Direct Distribution Outside Play Store)
1. First create a release keystore (see [Step 1 in Section 5](#step-1-create-an-upload-keystore-one-time)).
2. In Android Studio: **Build → Generate Signed Bundle / APK...** → choose **APK** → select your `.jks` keystore and passwords → choose **release** → **Create**.

Or via PowerShell (once `signingConfigs.release` is configured in `android\app\build.gradle`):
```powershell
cd android
.\gradlew.bat assembleRelease
```

**Output Release APK path:**
```text
android\app\build\outputs\apk\release\app-release.apk
```

---

## 5. Generate a Signed AAB for Google Play Store

Google Play requires a **signed Android App Bundle (`.aab`)** for all new app releases.

### Step 1: Create an Upload Keystore (One-Time)
Run in PowerShell (store the `.jks` file in a safe backed-up location outside git, e.g., `C:\Users\<YourUsername>\keystores\`):

```powershell
keytool -genkey -v -keystore C:\Users\$env:USERNAME\neon-vanguard-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias neon-vanguard
```

> **CRITICAL:** Back up your `.jks` keystore file and passwords safely. If you lose it, you cannot publish updates to the same Play Store app listing (unless using Play App Signing reset). Never commit `.jks` or keystore passwords to Git.

### Step 2: Generate the Signed `.aab`

#### Option 1: Using Android Studio GUI (Easiest)
1. Open `android/` in Android Studio (`npx cap open android`).
2. Go to **Build → Generate Signed Bundle / APK...**
3. Select **Android App Bundle** and click **Next**.
4. Choose your `.jks` keystore path, enter the Keystore password, Key alias (`neon-vanguard`), and Key password, then click **Next**.
5. Select the **release** build variant and click **Create**.
6. Locate the generated file at:
   ```text
   android\app\build\outputs\bundle\release\app-release.aab
   ```

#### Option 2: Using Gradle CLI on Windows
1. Configure `signingConfigs` in `android/app/build.gradle` (loading credentials from `keystore.properties` or environment variables).
2. Run in PowerShell:
   ```powershell
   cd android
   .\gradlew.bat bundleRelease
   ```
3. Output `.aab` path:
   ```text
   android\app\build\outputs\bundle\release\app-release.aab
   ```

### Step 3: Google Play Store Pre-Upload Checklist
- Set a unique `applicationId` in `android/app/build.gradle` (e.g., `com.yourname.neonvanguard`).
- Increment `versionCode` and update `versionName` for every new release.
- Ensure `compileSdk` and `targetSdk` meet current Google Play target API requirements (check in `android/variables.gradle`).
- Lock or configure screen orientation in `android/app/src/main/AndroidManifest.xml` (e.g., `android:screenOrientation="sensorLandscape"` for a side-scrolling game) and verify fullscreen/immersive mode.
- Upload `app-release.aab` in **Google Play Console → Testing (Internal testing) / Production → Create new release**.

---

## 6. Troubleshooting on Windows

- **Blank screen or missing textures/audio when opening `index.html`:**  
  You opened `index.html` using `file://`. Always serve over `http://localhost` using `npx serve . -l 8080`.
- **`gradlew.bat` fails with `JAVA_HOME is not set` or wrong Java version:**  
  Point `JAVA_HOME` to Android Studio's bundled JDK (`C:\Program Files\Android\Android Studio\jbr`) and restart PowerShell.
- **`adb` is not recognized:**  
  Add `%LOCALAPPDATA%\Android\Sdk\platform-tools` to your Windows `Path` environment variable.
- **Asset or font changes not appearing in Android APK/AAB:**  
  Re-bundle `dist/bundle.js`, re-copy `index.html`, `dist/`, and `assets/` into `www/`, and run `npx cap sync android` before rebuilding in Android Studio / Gradle.
