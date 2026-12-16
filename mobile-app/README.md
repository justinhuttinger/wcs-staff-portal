# WCS Staff app (iOS + Android)

A native shell around the staff portal's phone version. The app opens
`https://portal.wcstrength.com/mobile`, so every portal deploy reaches the app
the moment it ships: a new store build is only needed when something in this
folder changes (icons, permissions, native plugins, the app version).

| | |
|---|---|
| App ID (both stores) | `com.westcoaststrength.staff` |
| Name on the home screen | WCS Staff |
| Built with | Capacitor 8 (`ios/`, `android/` are its native projects) |
| Builds run on | Codemagic (`/codemagic.yaml`): no Mac needed |

## Staying signed in

Staff stay signed in until they tap **Sign out**, also after the app is closed,
the phone restarts, or it goes weeks unused:

- The portal keeps a refresh token and trades it for a new session whenever the
  old one runs out (`portal/src/lib/api.js`).
- Only the server rejecting that refresh token signs someone out. No signal, or
  the server waking up, shows "Can't reach WCS / You're still signed in" with a
  retry, instead of the login screen.
- Inside the app the tokens are also saved in native storage, because iOS can
  clear a web view's storage (`portal/src/lib/nativeSession.js`).
- **Supabase must not time sessions out.** Dashboard → Authentication →
  Sessions: leave "Time-box user sessions" and "Inactivity timeout" off
  (never). Either one would sign staff out on its own schedule.

## One-time setup

### 1. Apple: create the app (App Store Connect)
1. Apps → **+** → New App: iOS, name "WCS Staff", bundle ID
   `com.westcoaststrength.staff` (register it under Certificates, IDs &
   Profiles → Identifiers first if it is not in the list), SKU `wcs-staff`.
2. Copy the app's **Apple ID** (App Information) into `APP_STORE_APPLE_ID` in
   `/codemagic.yaml`.
3. Users and Access → Integrations → App Store Connect API → generate a key
   with the **App Manager** role. Download the `.p8` (only offered once).
   Do not revoke or change any key or certificate ABC set up for the member app.

### 2. Google: create the app (Play Console)
1. Create app → "WCS Staff", App, Free.
2. Setup → API access → create a service account with Release access to this
   app; download its JSON key.
3. Make an upload key (any machine with Java), and keep the file and passwords
   somewhere safe; losing it means a Google support request:
   `keytool -genkey -v -keystore wcs-staff-upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000`

### 3. Codemagic (free tier covers this)
1. Sign up with GitHub and add the `wcs-staff-portal` repo.
2. Team settings → Integrations → Developer Portal: add the `.p8` key, named
   **WCS App Store Connect**.
3. Team settings → Code signing identities:
   - iOS certificates: generate a new **Apple Distribution** certificate.
   - Android: the upload key is not in Code signing identities. It is stored
     as secure app variables in group **android_keystore**:
     `WCS_KEYSTORE_B64` (the `.jks`, base64), `WCS_KEYSTORE_PASSWORD`,
     `WCS_KEY_ALIAS` (`upload`). The build decodes it.
4. Environment variables: group **google_play**, variable
   `GCLOUD_SERVICE_ACCOUNT_CREDENTIALS` = the service account JSON (secure).

## Releasing a build

Nothing to do by hand. Most changes don't need a build at all: the app loads
the live portal, so a portal deploy reaches it at once.

When something under `mobile-app/` (or `codemagic.yaml`) changes on `master`,
Codemagic builds both apps by itself (a build can also be started from
Codemagic, through its API, or with an `app-v*` tag):

- **iOS**: build number = last TestFlight build + 1, version `1.0.<build>`.
  Uploaded to TestFlight, then submitted to App Review and released when
  Apple approves it (a submission still in review is replaced). Screenshots,
  privacy answers and review notes carry over from the last version.
- **Android**: version code = last Play build + 1, version `1.0.<build>`.
  Uploaded to **closed testing (Alpha)**; Google reviews it (about a day) and
  the staff Google Group gets it.

Put `[skip ci]` in a commit message to stop Codemagic building that push.

## Getting it onto devices

### Company iPhones/iPads through Jamf Now
Publish the iOS app as a **Custom App** for your own organization. That is
Apple's channel for in-house apps managed through Apple Business Manager, and
what Jamf Now installs.

1. App Store Connect → the app → Pricing and Availability → App Distribution
   Methods → **Private**, and add your organization's **Apple Business Manager
   Organization ID** (ABM → Preferences → Enrollment information).
2. Submit for review. Provide a demo login (a test staff account) in App Review
   Information.
3. Once approved, in **Apple Business Manager** → Apps and Books → Custom Apps,
   get licenses for WCS Staff (free) and assign them to the location Jamf Now
   syncs with.
4. **Jamf Now** → Apps → the app shows up from Apps and Books; assign it to
   your blueprints. It installs silently on supervised devices.

Staff on personal iPhones can get the same Custom App through redemption codes
from ABM (Apps and Books → the app → redemption codes).

### Android
Roll out from Internal testing (add staff emails as testers) or promote to a
production release. Testers install from the opt-in link Play Console gives.

## Local development

```bash
cd mobile-app
npm install
npx cap sync          # after changing capacitor.config.json or plugins
npx cap open android  # Android Studio
npx cap open ios      # Xcode (Mac only)
```

To point the app at a local portal while developing, temporarily change
`server.url` in `capacitor.config.json` (do not commit that change).
`www/` holds only the offline page shown when the portal cannot be loaded at all.
