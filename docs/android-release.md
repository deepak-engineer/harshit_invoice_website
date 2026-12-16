# Crons Workforce Android App — Build, Signing & Keystore Backup Guide

## 1. Environment Configuration (Staging vs Production)

Never embed API keys, passwords, or signing secrets inside the bundle or git. Configure non-secret public build variables in `app/.env` (gitignored; see `app/.env.example`):

- **Local XAMPP (Android Emulator):**
  ```env
  EXPO_PUBLIC_API_URL=http://10.0.2.2/harshit_invoice_website/invoice_backend/api/v1
  EXPO_PUBLIC_APP_ENV=staging
  ```
  Debug builds load `android/app/src/debug/AndroidManifest.xml` + `src/debug/res/xml/network_security_config.xml`, permitting HTTP cleartext traffic strictly in debug builds.

- **Production HTTPS:**
  ```env
  EXPO_PUBLIC_API_URL=https://invoice.crons.online/invoice_backend/api/v1
  EXPO_PUBLIC_APP_ENV=production
  ```
  Release builds enforce `android:usesCleartextTraffic="false"` and `<base-config cleartextTrafficPermitted="false" />`.

---

## 2. Generating & Backing Up the Release / Upload Keystore

Keep all `.keystore` / `.jks` files **outside the repository** (for example `%USERPROFILE%\.crons-keys\crons-upload.keystore`).

1. Generate a 2048-bit RSA upload keystore valid for 25+ years:
   ```powershell
   New-Item -ItemType Directory -Force -Path "$env:USERPROFILE\.crons-keys" | Out-Null
   keytool -genkeypair -v `
     -keystore "$env:USERPROFILE\.crons-keys\crons-upload.keystore" `
     -alias crons-upload `
     -keyalg RSA -keysize 2048 -validity 10000 `
     -dname "CN=Crons Workforce, OU=Engineering, O=Crons, C=IN"
   ```
2. Record the keystore SHA-256 fingerprint (for Play Console / verification):
   ```powershell
   keytool -list -v -keystore "$env:USERPROFILE\.crons-keys\crons-upload.keystore" -alias crons-upload
   ```

### Mandatory Backup Checklist (Complete Immediately After Key Creation)
- [ ] **Google Play App Signing:** Enroll in Play App Signing in Google Play Console so Google holds the app signing key separately and your local key serves as a rotatable upload key.
- [ ] **Password Manager:** Store Store Password, Key Alias (`crons-upload`), Key Password, and SHA-256 fingerprint inside the team password vault.
- [ ] **Encrypted Offline Backup:** Copy `crons-upload.keystore` onto two independent encrypted backups (e.g., encrypted hardware drive + organization secret vault), **never** inside Git, shared Google Drive folders, or server `public_html`.
- [ ] **Owner Sign-Off:** Verify restore readability from the backup file using `keytool -list` before publishing v1.0.0.

---

## 3. Building a Signed Release APK / AAB

Pass keystore credentials solely via environment variables at build time (`app/plugins/withAndroidHygiene.js` wires Gradle `signingConfigs.release` automatically without writing secrets to disk):

```powershell
# 1. Regenerate native project using workspace dependencies (--no-install preserves root npm workspaces)
cd app
npx expo prebuild --platform android --no-install

# 2. Load paths and prompt securely for passwords (never saved to PowerShell command history)
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:CRONS_UPLOAD_STORE_FILE = "$env:USERPROFILE\.crons-keys\crons-upload.keystore"
$env:CRONS_UPLOAD_KEY_ALIAS = "crons-upload"
$storeSec = Read-Host -Prompt "Keystore password" -AsSecureString
$keySec = Read-Host -Prompt "Key password" -AsSecureString
$env:CRONS_UPLOAD_STORE_PASSWORD = [System.Net.NetworkCredential]::new('', $storeSec).Password
$env:CRONS_UPLOAD_KEY_PASSWORD = [System.Net.NetworkCredential]::new('', $keySec).Password

try {
  cd android
  .\gradlew.bat assembleRelease
  # Or for Google Play AAB upload:
  # .\gradlew.bat bundleRelease
} finally {
  Remove-Item Env:CRONS_UPLOAD_STORE_PASSWORD, Env:CRONS_UPLOAD_KEY_PASSWORD -ErrorAction SilentlyContinue
}
```

> **Verify Release Signature (`apksigner`):**
> ```powershell
> & "$env:LOCALAPPDATA\Android\Sdk\build-tools\36.0.0\apksigner.bat" verify --print-certs app\android\app\build\outputs\apk\release\app-release.apk
> ```
> Confirm `Signer #1 certificate DN` shows your upload certificate (`CN=Crons Workforce, ...`), never `CN=Android Debug`.

> **Windows MAX_PATH tip:** If CMake/Ninja codegen object paths exceed Windows' 260-character limit, map the repo root to a short drive letter first:
> ```powershell
> subst R: C:\xampp\htdocs\harshit_invoice_website
> pushd R:\app\android
> .\gradlew.bat assembleRelease
> popd
> subst R: /d
> ```

---

## 4. Android Security & Permission Hygiene Checklist

Enforced automatically by [app.config.ts](file:///c:/xampp/htdocs/harshit_invoice_website/app/app.config.ts) + [withAndroidHygiene.js](file:///c:/xampp/htdocs/harshit_invoice_website/app/plugins/withAndroidHygiene.js):
- `android:allowBackup="false"` on `<application>`.
- `android:usesCleartextTraffic="false"` and `@xml/network_security_config` denying cleartext in release builds (debug-only cleartext override isolated under `src/debug/`).
- Camera, audio recording, external storage, media photo/video, and background location (`CAMERA`, `RECORD_AUDIO`, `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`, `READ_MEDIA_*`, `ACCESS_BACKGROUND_LOCATION`) stripped via `tools:node="remove"`.
- `expo-location` uses `foregroundService` notification tracking (between Check-In and Check-Out only, 14h auto-stop), requiring **only** foreground location + `FOREGROUND_SERVICE_LOCATION`.
- R8 code minification (`enableMinifyInReleaseBuilds: true`) and resource shrinking (`enableShrinkResourcesInReleaseBuilds: true`) enabled for release builds.
- Auth tokens (`access_token` 15m, `refresh_token` 60d) and generated `device_id` reside strictly in Android Keystore via `expo-secure-store`.
