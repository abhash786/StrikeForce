<#
.SYNOPSIS
    Automated Windows setup and build script for StrikeForce (Android APK & Play Store AAB).

.DESCRIPTION
    Works on any clean Windows 10/11 machine:
    1. Detects or installs Node.js LTS, JDK 17-21 (or Android Studio JBR), and Android SDK / Command Line Tools + licenses.
    2. Initializes package.json / tsconfig.json if missing and installs all npm dependencies (Phaser 4.2.1 + Capacitor).
    3. Bundles src/main.ts + Phaser into www/dist/bundle.js and prepares offline-ready assets.
    4. Initializes/syncs the Capacitor Android project (android/) and configures landscape orientation.
    5. Creates a release upload keystore (if missing) and configures Gradle release signing.
    6. Builds Debug APK, Signed Release APK, and Signed Release AAB.
    7. Packages all final APK & AAB deliverables into the "AB-dist" folder.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\build-android.ps1
    .\build-android.ps1 -VersionName "1.0.1" -VersionCode 2 -KeystorePath "C:\keys\upload.jks" -KeyAlias "strikeforce" -StorePass "secret"
#>

[CmdletBinding()]
param(
    [string]$AppName = "StrikeForce",
    [string]$AppId = "com.strikeforce.game",
    [string]$VersionName = "1.0.0",
    [int]$VersionCode = 1,
    [string]$OutputDir = "AB-dist",
    [string]$KeystorePath = "$env:USERPROFILE\.android\strikeforce-upload.jks",
    [string]$KeyAlias = "strikeforce",
    [string]$StorePass = "StrikeForce#2026",
    [string]$KeyPass = "",
    [switch]$SkipInstall,
    [switch]$Clean
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

if ([string]::IsNullOrWhiteSpace($KeyPass)) {
    $KeyPass = $StorePass
}

$ProjectRoot = $PSScriptRoot
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Write-Step {
    param([string]$Message)
    Write-Host ""
    Write-Host "============================================================" -ForegroundColor Cyan
    Write-Host " $Message" -ForegroundColor Cyan
    Write-Host "============================================================" -ForegroundColor Cyan
}

function Write-Info {
    param([string]$Message)
    Write-Host "[INFO] $Message" -ForegroundColor Gray
}

function Write-WarnMsg {
    param([string]$Message)
    Write-Host "[WARN] $Message" -ForegroundColor Yellow
}

function Write-Ok {
    param([string]$Message)
    Write-Host "[ OK ] $Message" -ForegroundColor Green
}

function Write-Utf8NoBom {
    param(
        [string]$Path,
        [string]$Content
    )
    $parent = Split-Path -Parent $Path
    if ($parent -and -not (Test-Path $parent)) {
        New-Item -ItemType Directory -Force -Path $parent | Out-Null
    }
    [System.IO.File]::WriteAllText($Path, $Content, $Utf8NoBom)
}

function Invoke-Checked {
    param(
        [string]$FilePath,
        [string[]]$Arguments = @(),
        [string]$WorkingDirectory = $ProjectRoot
    )
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    Push-Location $WorkingDirectory
    try {
        & $FilePath @Arguments
        $code = $LASTEXITCODE
        if ($code -ne 0) {
            throw "Command failed with exit code ${code}: $FilePath $($Arguments -join ' ')"
        }
    } finally {
        Pop-Location
        $ErrorActionPreference = $prevEap
    }
}

function Refresh-SessionPath {
    $machinePath = [System.Environment]::GetEnvironmentVariable("Path", "Machine")
    $userPath = [System.Environment]::GetEnvironmentVariable("Path", "User")
    $env:Path = "$userPath;$machinePath"
}

function Resolve-NodeJs {
    if (-not (Get-Command node -ErrorAction SilentlyContinue) -or -not (Get-Command npm -ErrorAction SilentlyContinue)) {
        Write-WarnMsg "Node.js/npm not found in PATH. Attempting automatic installation via winget..."
        if (Get-Command winget -ErrorAction SilentlyContinue) {
            Invoke-Checked -FilePath "winget" -Arguments @("install", "--id", "OpenJS.NodeJS.LTS", "-e", "--accept-package-agreements", "--accept-source-agreements")
            Refresh-SessionPath
        }
        if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
            $defaultNodeDir = "C:\Program Files\nodejs"
            if (Test-Path "$defaultNodeDir\node.exe") {
                $env:Path = "$defaultNodeDir;$env:Path"
            } else {
                throw "Node.js (18/20+ LTS) is required. Install from https://nodejs.org/ and re-run this script."
            }
        }
    }
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    $nodeVer = & node -v
    $npmVer = & npm -v
    $ErrorActionPreference = $prevEap
    Write-Ok "Node.js $nodeVer | npm $npmVer"
}

function Get-JavaMajorVersion {
    param([string]$JavaExe)
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $verOut = (& $JavaExe -version 2>&1) -join "`n"
    } finally {
        $ErrorActionPreference = $prevEap
    }
    if ($verOut -match 'version\s+"(\d+)(?:\.(\d+))?') {
        $major = [int]$Matches[1]
        if ($major -eq 1 -and $Matches[2]) {
            return [int]$Matches[2]
        }
        return $major
    }
    return 0
}

function Resolve-JavaJdk {
    $candidates = @()
    if ($env:JAVA_HOME) { $candidates += $env:JAVA_HOME }
    $candidates += @(
        "C:\Program Files\Android\Android Studio\jbr",
        "C:\Program Files\Android\Android Studio\jre",
        "$env:LOCALAPPDATA\Programs\Android Studio\jbr"
    )
    $programRoots = @("C:\Program Files\Eclipse Adoptium", "C:\Program Files\Microsoft", "C:\Program Files\Java", "C:\Program Files\Zulu")
    foreach ($root in $programRoots) {
        if (Test-Path $root) {
            Get-ChildItem -Path $root -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending | ForEach-Object {
                $candidates += $_.FullName
            }
        }
    }

    $javaCmd = Get-Command java -ErrorAction SilentlyContinue
    if ($javaCmd) {
        $candidates += (Split-Path (Split-Path $javaCmd.Source -Parent) -Parent)
    }

    $foundJavaHome = $null
    foreach ($dir in ($candidates | Select-Object -Unique)) {
        $javaExe = Join-Path $dir "bin\java.exe"
        $keytoolExe = Join-Path $dir "bin\keytool.exe"
        if ($dir -and (Test-Path $javaExe) -and (Test-Path $keytoolExe)) {
            $major = Get-JavaMajorVersion -JavaExe $javaExe
            if ($major -ge 17 -and $major -le 21) {
                $foundJavaHome = $dir
                break
            }
        }
    }

    if (-not $foundJavaHome -and (Get-Command winget -ErrorAction SilentlyContinue)) {
        Write-WarnMsg "Compatible JDK (17-21) not found. Installing Eclipse Adoptium Temurin JDK 17 via winget..."
        Invoke-Checked -FilePath "winget" -Arguments @("install", "--id", "EclipseAdoptium.Temurin.17.JDK", "-e", "--accept-package-agreements", "--accept-source-agreements")
        Refresh-SessionPath
        if (Test-Path "C:\Program Files\Eclipse Adoptium") {
            $jdkDir = Get-ChildItem "C:\Program Files\Eclipse Adoptium" -Directory | Where-Object { $_.Name -match 'jdk-17|jdk-21' } | Sort-Object Name -Descending | Select-Object -First 1
            if ($jdkDir) { $foundJavaHome = $jdkDir.FullName }
        }
    }

    if (-not $foundJavaHome) {
        throw "JDK 17 or 21 (or Android Studio JBR) is required for Android Gradle builds. Install Temurin JDK 17 or Android Studio and re-run."
    }

    $env:JAVA_HOME = $foundJavaHome
    $javaBin = Join-Path $foundJavaHome "bin"
    if ($env:Path -notlike "*$javaBin*") {
        $env:Path = "$javaBin;$env:Path"
    }
    Write-Ok "JAVA_HOME = $env:JAVA_HOME"
}

function Install-AndroidCommandLineTools {
    param([string]$SdkRoot)

    $cmdlineLatest = Join-Path $SdkRoot "cmdline-tools\latest"
    $sdkManagerExe = Join-Path $cmdlineLatest "bin\sdkmanager.bat"
    if (Test-Path $sdkManagerExe) {
        return $sdkManagerExe
    }

    Write-Info "Downloading Android Command Line Tools into $cmdlineLatest ..."
    New-Item -ItemType Directory -Force -Path (Join-Path $SdkRoot "cmdline-tools") | Out-Null

    $downloadUrl = "https://dl.google.com/android/repository/commandlinetools-win-11076708_latest.zip"
    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        $studioPage = Invoke-WebRequest -Uri "https://developer.android.com/studio" -UseBasicParsing -TimeoutSec 15
        if ($studioPage.Content -match 'https://dl\.google\.com/android/repository/commandlinetools-win-\d+_latest\.zip') {
            $downloadUrl = $Matches[0]
        }
    } catch {
        Write-Info "Using default Android Command Line Tools URL."
    }

    $tempZip = Join-Path $env:TEMP "android-commandlinetools-win.zip"
    $tempExtract = Join-Path $env:TEMP "android-cmdline-extract"
    if (Test-Path $tempExtract) { Remove-Item -Path $tempExtract -Recurse -Force }

    Invoke-WebRequest -Uri $downloadUrl -OutFile $tempZip -UseBasicParsing
    Expand-Archive -Path $tempZip -DestinationPath $tempExtract -Force

    $extractedInner = Join-Path $tempExtract "cmdline-tools"
    if (-not (Test-Path $extractedInner)) {
        $extractedInner = $tempExtract
    }
    if (Test-Path $cmdlineLatest) {
        Remove-Item -Path $cmdlineLatest -Recurse -Force
    }
    Move-Item -Path $extractedInner -Destination $cmdlineLatest -Force
    Remove-Item -Path $tempZip -Force -ErrorAction SilentlyContinue
    Remove-Item -Path $tempExtract -Recurse -Force -ErrorAction SilentlyContinue

    if (-not (Test-Path $sdkManagerExe)) {
        throw "Failed to install Android Command Line Tools at $cmdlineLatest"
    }
    Write-Ok "Installed Android Command Line Tools"
    return $sdkManagerExe
}

function Resolve-AndroidSdk {
    $candidates = @()
    if ($env:ANDROID_HOME) { $candidates += $env:ANDROID_HOME }
    if ($env:ANDROID_SDK_ROOT) { $candidates += $env:ANDROID_SDK_ROOT }
    $candidates += @(
        "$env:LOCALAPPDATA\Android\Sdk",
        "$env:USERPROFILE\AppData\Local\Android\Sdk",
        "C:\Android\Sdk"
    )

    $foundSdk = $null
    foreach ($dir in $candidates) {
        if ($dir -and (Test-Path $dir)) {
            $foundSdk = (Resolve-Path $dir).Path
            break
        }
    }

    if (-not $foundSdk) {
        $foundSdk = "$env:LOCALAPPDATA\Android\Sdk"
        Write-WarnMsg "Android SDK not found. Bootstrapping fresh Android SDK at: $foundSdk"
        New-Item -ItemType Directory -Force -Path $foundSdk | Out-Null
    }

    $env:ANDROID_HOME = $foundSdk
    $env:ANDROID_SDK_ROOT = $foundSdk

    $sdkManager = Get-ChildItem -Path (Join-Path $foundSdk "cmdline-tools") -Filter "sdkmanager.bat" -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
    $sdkManagerPath = if ($sdkManager) { $sdkManager.FullName } else { $null }

    $licensesDir = Join-Path $foundSdk "licenses"
    $hasLicense = Test-Path (Join-Path $licensesDir "android-sdk-license")
    $hasPlatformTools = Test-Path (Join-Path $foundSdk "platform-tools\adb.exe")

    if (-not $hasLicense -or -not $hasPlatformTools) {
        if (-not $sdkManagerPath) {
            $sdkManagerPath = Install-AndroidCommandLineTools -SdkRoot $foundSdk
        }
        $prevEap = $ErrorActionPreference
        $ErrorActionPreference = "Continue"
        try {
            if (-not $hasLicense) {
                Write-Info "Accepting Android SDK licenses..."
                ("y`n" * 12) | & $sdkManagerPath --sdk_root="$foundSdk" --licenses | Out-Null
            }
            if (-not $hasPlatformTools) {
                Write-Info "Installing Android platform-tools..."
                & $sdkManagerPath --sdk_root="$foundSdk" "platform-tools"
                if ($LASTEXITCODE -ne 0) { throw "sdkmanager failed to install platform-tools." }
            }
        } finally {
            $ErrorActionPreference = $prevEap
        }
    }

    $platformTools = Join-Path $foundSdk "platform-tools"
    if ((Test-Path $platformTools) -and ($env:Path -notlike "*$platformTools*")) {
        $env:Path = "$platformTools;$env:Path"
    }

    Write-Ok "ANDROID_HOME = $env:ANDROID_HOME"
}

function Ensure-TargetSdkPackages {
    param([string]$AndroidDir)

    $varsGradle = Join-Path $AndroidDir "variables.gradle"
    if (-not (Test-Path $varsGradle)) { return }

    $varsText = [System.IO.File]::ReadAllText($varsGradle, $Utf8NoBom)
    $compileSdk = $null
    if ($varsText -match 'compileSdkVersion\s*=\s*(\d+)') {
        $compileSdk = $Matches[1]
    }
    if (-not $compileSdk) { return }

    $platformDir = Join-Path $env:ANDROID_HOME "platforms\android-$compileSdk"
    if (-not (Test-Path $platformDir)) {
        $sdkManager = Get-ChildItem -Path (Join-Path $env:ANDROID_HOME "cmdline-tools") -Filter "sdkmanager.bat" -Recurse -ErrorAction SilentlyContinue | Select-Object -First 1
        $sdkManagerPath = if ($sdkManager) { $sdkManager.FullName } else { Install-AndroidCommandLineTools -SdkRoot $env:ANDROID_HOME }

        Write-Info "Installing Android SDK platform android-$compileSdk..."
        $prevEap = $ErrorActionPreference
        $ErrorActionPreference = "Continue"
        try {
            ("y`n" * 12) | & $sdkManagerPath --sdk_root="$env:ANDROID_HOME" --licenses | Out-Null
            & $sdkManagerPath --sdk_root="$env:ANDROID_HOME" "platforms;android-$compileSdk"
            if ($LASTEXITCODE -ne 0) {
                Write-WarnMsg "sdkmanager exited with $LASTEXITCODE; Gradle will attempt auto-download if needed."
            }
        } finally {
            $ErrorActionPreference = $prevEap
        }
    }
}

# ============================================================================
# STEP 1: Verify & Configure Windows Dependencies
# ============================================================================
Write-Step "1/7 Checking Windows Dependencies (Node.js, JDK, Android SDK)"
Resolve-NodeJs
Resolve-JavaJdk
Resolve-AndroidSdk

# ============================================================================
# STEP 2: Initialize Project Config & Install npm Packages
# ============================================================================
Write-Step "2/7 Setting up package.json, tsconfig.json & npm dependencies"

$packageJsonPath = Join-Path $ProjectRoot "package.json"
if (-not (Test-Path $packageJsonPath)) {
    Write-Info "Creating package.json..."
    $pkgJson = @"
{
  "name": "strikeforce",
  "version": "$VersionName",
  "private": true,
  "description": "StrikeForce - 8-sector tactical run-and-gun action game",
  "scripts": {
    "typecheck": "tsc --noEmit",
    "build": "esbuild src/main.ts --bundle --minify --outfile=dist/bundle.js --target=es2020",
    "serve": "serve . -l 8080",
    "cap:sync": "cap sync android"
  }
}
"@
    Write-Utf8NoBom -Path $packageJsonPath -Content $pkgJson
    Write-Ok "Created package.json"
}

$tsconfigPath = Join-Path $ProjectRoot "tsconfig.json"
if (-not (Test-Path $tsconfigPath)) {
    Write-Info "Creating tsconfig.json..."
    $tsconfig = @"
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
"@
    Write-Utf8NoBom -Path $tsconfigPath -Content $tsconfig
    Write-Ok "Created tsconfig.json"
}

$requiredRuntime = @("phaser@4.2.1", "@capacitor/core")
$requiredDev = @("typescript", "esbuild", "@capacitor/cli", "@capacitor/android")

if (-not $SkipInstall -or -not (Test-Path (Join-Path $ProjectRoot "node_modules"))) {
    Write-Info "Installing runtime npm dependencies ($($requiredRuntime -join ', '))..."
    Invoke-Checked -FilePath "npm" -Arguments (@("install", "--no-audit", "--no-fund") + $requiredRuntime)

    Write-Info "Installing dev/Android npm dependencies ($($requiredDev -join ', '))..."
    Invoke-Checked -FilePath "npm" -Arguments (@("install", "-D", "--no-audit", "--no-fund") + $requiredDev)
    Write-Ok "npm dependencies installed"
} else {
    Write-Info "Skipping npm install (-SkipInstall specified and node_modules exists)"
}

# ============================================================================
# STEP 3: Type-Check & Build Offline-Ready Web Bundle into www/
# ============================================================================
Write-Step "3/7 Building game bundle & preparing www/ web package"

Write-Info "Running TypeScript type check..."
$prevEap = $ErrorActionPreference
$ErrorActionPreference = "Continue"
Push-Location $ProjectRoot
try {
    & npx tsc --noEmit
    if ($LASTEXITCODE -ne 0) {
        Write-WarnMsg "TypeScript reported type warnings/errors (continuing with esbuild bundle)."
    } else {
        Write-Ok "TypeScript type check passed"
    }
} finally {
    Pop-Location
    $ErrorActionPreference = $prevEap
}

$wwwDir = Join-Path $ProjectRoot "www"
if (Test-Path $wwwDir) {
    Remove-Item -Path $wwwDir -Recurse -Force
}
New-Item -ItemType Directory -Force -Path (Join-Path $wwwDir "dist") | Out-Null

Write-Info "Bundling src/main.ts + Phaser into www/dist/bundle.js..."
Invoke-Checked -FilePath "npx" -Arguments @(
    "esbuild", "src/main.ts",
    "--bundle", "--minify",
    "--outfile=www/dist/bundle.js",
    "--target=es2020"
)

# Copy index.html and strip external CDN <script> tags so the Android package runs 100% offline
$indexHtmlPath = Join-Path $ProjectRoot "index.html"
$indexContent = [System.IO.File]::ReadAllText($indexHtmlPath, $Utf8NoBom)
$offlineHtml = [System.Text.RegularExpressions.Regex]::Replace(
    $indexContent,
    '(?im)^\s*<script\b[^>]*src=["'']https?://[^"'']+["''][^>]*>\s*</script>\s*(\r?\n)?',
    ''
)
Write-Utf8NoBom -Path (Join-Path $wwwDir "index.html") -Content $offlineHtml

if (Test-Path (Join-Path $ProjectRoot "manifest.webmanifest")) {
    Copy-Item -Path (Join-Path $ProjectRoot "manifest.webmanifest") -Destination (Join-Path $wwwDir "manifest.webmanifest") -Force
}
Copy-Item -Path (Join-Path $ProjectRoot "assets") -Destination (Join-Path $wwwDir "assets") -Recurse -Force
Write-Ok "Prepared offline-ready web assets in www/"

# ============================================================================
# STEP 4: Initialize & Sync Capacitor Android Project
# ============================================================================
Write-Step "4/7 Setting up Capacitor Android project"

$capConfigPath = Join-Path $ProjectRoot "capacitor.config.json"
$capConfigTsPath = Join-Path $ProjectRoot "capacitor.config.ts"
if (-not (Test-Path $capConfigPath) -and -not (Test-Path $capConfigTsPath)) {
    Write-Info "Creating capacitor.config.json..."
    $capJson = @"
{
  "appId": "$AppId",
  "appName": "$AppName",
  "webDir": "www",
  "android": {
    "backgroundColor": "#060913"
  }
}
"@
    Write-Utf8NoBom -Path $capConfigPath -Content $capJson
    Write-Ok "Created capacitor.config.json"
}

$androidDir = Join-Path $ProjectRoot "android"
if (-not (Test-Path $androidDir)) {
    Write-Info "Adding Capacitor Android platform..."
    Invoke-Checked -FilePath "npx" -Arguments @("cap", "add", "android")
    Write-Ok "Created android/ project"
}

Write-Info "Syncing www/ assets to android/..."
Invoke-Checked -FilePath "npx" -Arguments @("cap", "sync", "android")

Ensure-TargetSdkPackages -AndroidDir $androidDir

# Write android/local.properties with forward-slashed SDK path
$sdkPropValue = $env:ANDROID_HOME.Replace("\", "/")
Write-Utf8NoBom -Path (Join-Path $androidDir "local.properties") -Content "sdk.dir=$sdkPropValue`n"

# Protect local signing secrets in android/.gitignore
$androidGitignore = Join-Path $androidDir ".gitignore"
if (Test-Path $androidGitignore) {
    $giContent = [System.IO.File]::ReadAllText($androidGitignore, $Utf8NoBom)
    if ($giContent -notmatch 'keystore\.properties') {
        $giContent = $giContent.TrimEnd() + "`r`nkeystore.properties`r`n*.jks`r`n*.keystore`r`n"
        Write-Utf8NoBom -Path $androidGitignore -Content $giContent
    }
}

# Ensure landscape orientation in AndroidManifest.xml if not already configured
$manifestPath = Join-Path $androidDir "app\src\main\AndroidManifest.xml"
if (Test-Path $manifestPath) {
    $manifestXml = [System.IO.File]::ReadAllText($manifestPath, $Utf8NoBom)
    if ($manifestXml -notmatch 'android:screenOrientation=') {
        $manifestXml = $manifestXml -replace '(<activity\b[^>]*android:name="[^"]*MainActivity")', '$1 android:screenOrientation="sensorLandscape"'
        Write-Utf8NoBom -Path $manifestPath -Content $manifestXml
        Write-Info "Configured sensorLandscape orientation in AndroidManifest.xml"
    }
}

# ============================================================================
# STEP 5: Ensure Release Keystore & Signing Config
# ============================================================================
Write-Step "5/7 Configuring Release Keystore & Gradle Signing"

$keystoreDir = Split-Path -Parent $KeystorePath
if ($keystoreDir -and -not (Test-Path $keystoreDir)) {
    New-Item -ItemType Directory -Force -Path $keystoreDir | Out-Null
}

if (-not (Test-Path $KeystorePath)) {
    Write-Info "Generating new release upload keystore at: $KeystorePath"
    $keytoolExe = Join-Path $env:JAVA_HOME "bin\keytool.exe"
    Invoke-Checked -FilePath $keytoolExe -Arguments @(
        "-genkeypair", "-v",
        "-keystore", $KeystorePath,
        "-storetype", "PKCS12",
        "-keyalg", "RSA",
        "-keysize", "2048",
        "-validity", "10000",
        "-alias", $KeyAlias,
        "-storepass", $StorePass,
        "-keypass", $KeyPass,
        "-dname", "CN=$AppName, OU=Mobile, O=StrikeForce, L=Local, S=Local, C=US"
    )
    Write-WarnMsg "Generated keystore with default/provided credentials. Back up '$KeystorePath' safely for Play Store updates!"
} else {
    Write-Ok "Using existing keystore: $KeystorePath"
}

$keystorePropsPath = Join-Path $androidDir "keystore.properties"
$storeFileProp = $KeystorePath.Replace("\", "/")
$keystorePropsContent = @"
storeFile=$storeFileProp
storePassword=$StorePass
keyAlias=$KeyAlias
keyPassword=$KeyPass
"@
Write-Utf8NoBom -Path $keystorePropsPath -Content $keystorePropsContent

$appBuildGradlePath = Join-Path $androidDir "app\build.gradle"
if (-not (Test-Path $appBuildGradlePath)) {
    throw "Expected Gradle file not found: $appBuildGradlePath"
}

$gradleText = [System.IO.File]::ReadAllText($appBuildGradlePath, $Utf8NoBom)

# Update versionCode / versionName if present
$gradleText = [System.Text.RegularExpressions.Regex]::Replace($gradleText, 'versionCode\s+\d+', "versionCode $VersionCode")
$gradleText = [System.Text.RegularExpressions.Regex]::Replace($gradleText, 'versionName\s+"[^"]*"', "versionName `"$VersionName`"")

if ($gradleText -notmatch 'signingConfigs') {
    Write-Info "Injecting release signingConfigs into android/app/build.gradle..."

    $propsLoader = @"
def keystorePropertiesFile = rootProject.file("keystore.properties")
def keystoreProperties = new Properties()
if (keystorePropertiesFile.exists()) {
    keystoreProperties.load(new FileInputStream(keystorePropertiesFile))
}

"@
    $androidRegex = New-Object System.Text.RegularExpressions.Regex('android\s*\{')
    $gradleText = $androidRegex.Replace($gradleText, "$propsLoader`$&", 1)

    $signingBlock = @"
    signingConfigs {
        release {
            if (keystorePropertiesFile.exists()) {
                storeFile file(keystoreProperties['storeFile'])
                storePassword keystoreProperties['storePassword']
                keyAlias keystoreProperties['keyAlias']
                keyPassword keystoreProperties['keyPassword']
            }
        }
    }
    buildTypes {
"@
    $buildTypesRegex = New-Object System.Text.RegularExpressions.Regex('(\r?\n)\s*buildTypes\s*\{')
    $gradleText = $buildTypesRegex.Replace($gradleText, "`r`n$signingBlock", 1)

    $releaseBlockRegex = New-Object System.Text.RegularExpressions.Regex('(buildTypes\s*\{[\s\S]*?\n\s*release\s*\{)')
    $gradleText = $releaseBlockRegex.Replace($gradleText, "`$1`r`n            signingConfig signingConfigs.release", 1)
}
Write-Utf8NoBom -Path $appBuildGradlePath -Content $gradleText
Write-Ok "Release signing configured"

# ============================================================================
# STEP 6: Build Debug APK, Signed Release APK, and Signed Release AAB
# ============================================================================
Write-Step "6/7 Building APK and Play Store AAB with Gradle"

$gradlew = Join-Path $androidDir "gradlew.bat"
if (-not (Test-Path $gradlew)) {
    throw "Gradle wrapper not found: $gradlew"
}

$gradleTasks = @()
if ($Clean) {
    $gradleTasks += "clean"
}
$gradleTasks += @("assembleDebug", "assembleRelease", "bundleRelease")

Write-Info "Running: .\gradlew.bat $($gradleTasks -join ' ')"
Invoke-Checked -FilePath $gradlew -Arguments $gradleTasks -WorkingDirectory $androidDir
Write-Ok "Gradle APK & AAB builds completed"

# ============================================================================
# STEP 7: Package Deliverables into AB-dist/
# ============================================================================
Write-Step "7/7 Packaging outputs into $OutputDir"

$abDistDir = Join-Path $ProjectRoot $OutputDir
if (Test-Path $abDistDir) {
    Remove-Item -Path $abDistDir -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $abDistDir | Out-Null

$debugApkSrc = Join-Path $androidDir "app\build\outputs\apk\debug\app-debug.apk"
$releaseApkSrc = Join-Path $androidDir "app\build\outputs\apk\release\app-release.apk"
$releaseAabSrc = Join-Path $androidDir "app\build\outputs\bundle\release\app-release.aab"

$copiedFiles = @()

if (Test-Path $debugApkSrc) {
    $dest = Join-Path $abDistDir "$AppName-v$VersionName-debug.apk"
    Copy-Item -Path $debugApkSrc -Destination $dest -Force
    $copiedFiles += $dest
} else {
    Write-WarnMsg "Debug APK not found at $debugApkSrc"
}

if (Test-Path $releaseApkSrc) {
    $dest = Join-Path $abDistDir "$AppName-v$VersionName-release.apk"
    Copy-Item -Path $releaseApkSrc -Destination $dest -Force
    $copiedFiles += $dest
} else {
    Write-WarnMsg "Release APK not found at $releaseApkSrc"
}

if (Test-Path $releaseAabSrc) {
    $dest = Join-Path $abDistDir "$AppName-v$VersionName-release.aab"
    Copy-Item -Path $releaseAabSrc -Destination $dest -Force
    $copiedFiles += $dest
} else {
    Write-WarnMsg "Release AAB not found at $releaseAabSrc"
}

$buildInfo = @"
App Name     : $AppName
App ID       : $AppId
Version      : $VersionName (versionCode $VersionCode)
Built At     : $(Get-Date -Format "yyyy-MM-dd HH:mm:ss zzz")
Keystore     : $KeystorePath
Key Alias    : $KeyAlias
Output Files :
$($copiedFiles | ForEach-Object { "  - $_" } | Out-String)
Install Debug APK via USB:
  adb install -r "$($abDistDir)\$AppName-v$VersionName-debug.apk"
"@
Write-Utf8NoBom -Path (Join-Path $abDistDir "build-info.txt") -Content $buildInfo

Write-Step "BUILD COMPLETE"
Write-Ok "Packaged files in: $abDistDir"
Get-ChildItem -Path $abDistDir | Format-Table Name, @{Label="Size (MB)"; Expression={[math]::Round($_.Length / 1MB, 2)}}, LastWriteTime -AutoSize
