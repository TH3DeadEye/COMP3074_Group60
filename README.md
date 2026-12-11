# DUMPLO Driver

Mobile app for DUMPLO truck drivers, built for COMP 3074 (Group 60). A driver signs in, sees the day's pickups, opens one to get the details and directions, and marks it in progress, completed or missed.

This is a prototype. Sign-in uses Firebase Authentication (email and password) and pickups live in Cloud Firestore. There is no dispatch back end yet, so each driver's demo pickups are created for them the first time they sign in.

## Tech

- Expo + React Native
- TypeScript
- Expo Router (file-based routing)
- react-native-svg for icons
- react-native-maps (Google Maps) and expo-location for the route map
- Firebase Authentication and Cloud Firestore (JS SDK)

## Getting started

You need Node 20+ and npm.

1. Put `google-services.json` (Firebase console > Project settings > Your apps > Android app) in the project root. The app reads its Firebase config from this file.
2. In the Firebase console, enable **Authentication > Sign-in method > Email/Password**.
3. In the console, create the database: **Build > Firestore Database > Create database** (the `(default)` database; pick a region such as Toronto, `northamerica-northeast2`).
4. Publish the security rules in `firestore.rules`. Either paste the file into **Firestore Database > Rules** and press **Publish**, or from the project folder run `npx firebase-tools login` and then `npx firebase-tools deploy --only firestore:rules`. Without this the app shows a "permission denied" banner on the Today screen.
5. Create an account with **Create an account** on the login screen (or under **Authentication > Users > Add user** in the console).

```bash
npm install
npx expo start
```

From there press `a` for an Android emulator, `i` for the iOS simulator, `w` for web, or scan the QR code with Expo Go.

To build and run the native Android app:

```bash
npm run android
```
## Google Maps setup

The Route Map needs a Maps SDK for Android key. The Google Cloud project owner can use the team's existing Maps project or create a project with billing enabled.

1. Enable **Maps SDK for Android** in the project. See [Google's Android Maps setup](https://developers.google.com/maps/documentation/android-sdk/get-api-key).
2. In **APIs & Services → Credentials**, create or select the team's Maps key. Set **Application restrictions** to **Android apps**. Add package `com.group60.dumplodriver` and SHA-1 `5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25` from the shared debug keystore. Set **API restrictions** to **Maps SDK for Android**.
3. Add the key to the gitignored `.env.local` in the project root.
   ```bash
   EXPO_PUBLIC_GOOGLE_MAPS_API_KEY=your_key_here
   ```
4. Run `npm run android` to rebuild the manifest and verify that map tiles and the pickup preview load. Use the shared `android/app/debug.keystore` for debug builds.

The next-stop card shows a distance-based estimate if the Routes API is unavailable. For a traffic-aware ETA, enable **Routes API** for the prototype key only after checking that the endpoint accepts the team's app and certificate and rejects an incorrect package or certificate. See [Google's mobile web-service key guidance](https://developers.google.com/maps/api-security-best-practices#secure-client-side-web-service-calls).

Use the native Android build for Google Maps. The browser shows a stop list with directions links.

## Liquid glass

The login card, tab bar and a few accents use a glass look that depends on the device:

| Where | What you get |
| --- | --- |
| iOS 26 or later | Apple's real liquid glass (`expo-glass-effect`) |
| Android, Expo Go, iOS before 26, or Reduce Transparency on | A plain translucent panel in the same shape |

Android has a shader-based glass (`@uginy/react-native-liquid-glass`) for Android 13+ development builds, but it is switched off (`SHADER_GLASS_ENABLED` in `src/components/AndroidGlass.tsx`). On a real build it drew a muddy grey panel with colour smears, so Android uses the plain panel. If you turn it on, run `npm run android` to rebuild; the library is excluded from iOS builds on purpose.

## How the data works

Each signed-in driver only ever sees their own data, and the app updates live when anything changes in Firestore.

| Collection | What it holds | What a driver can do |
| --- | --- | --- |
| `drivers/{uid}` | truck, truck type, shift | read |
| `pickups/{id}` | one pickup for one day | read; change status with a matching audit event |
| `pickupEvents/{id}` | the audit log: one row per status change (status before and after, who, when) | read; add rows, never edit or delete |

- **First sign-in:** if a driver has no pickups for today, the app files six demo pickups and their starting history under their account. This is a stand-in for dispatch. The `create` rules for `drivers` and `pickups` exist only for this and would be removed once a back end creates pickups.
- **Status changes:** Scheduled pickups can move to In progress or Missed. In progress pickups can move to Completed or Missed. Completed, Missed and Cancelled are final. Missed requires a reason, and any status note is limited to 200 characters. Firestore checks the transition and its matching audit entry together, and rejects an entry whose "from" status isn't the pickup's real status. Pickup Details reads these entries as status history, newest first.
- **Sorting:** today's pickups are ordered by when their time window opens, then by stop number.
- **Accounts:** the login screen lets anyone create an account, and every account is treated as a driver. Checking a Driver role or an active flag needs a back end that manages users, so it is left out of this prototype.

## Differences from the design proposal

The screens and status rules follow the proposal. The data model is simpler, because there is no dispatch back end yet.

| Proposal | As built |
| --- | --- |
| Log entries in `pickups/{id}/statusLog/{logId}` | Top-level `pickupEvents/{id}` with `pickupId`, `fromStatus`, `status`, `detail`, `byUid`, `byName`, `clientAt` (phone time) and `at` (server time) |
| Separate `reason` and `note` fields | One `detail` field: the reason, then " — " and the note, e.g. "No access — gate locked" |
| `trucks` and `routes` collections | Truck, truck type and shift are fields on `drivers/{uid}` |
| `windowStart` and `windowEnd` timestamps | One `window` text such as "08:00 – 09:00" |
| `latitude` and `longitude` | `lat` and `lng` |
| Only accounts with the Driver role can sign in | Not checked (see Accounts above) |
| Status chips Scheduled, Active, Done, Missed | Today shows Done, To go, Missed and Cancelled |
| Firestore offline cache for pending writes | A queue saved on the phone, so changes survive a restart and show "Waiting to sync" |
- **Offline:** a status change is saved on the phone first and shown straight away, marked "Waiting to sync". It is sent as soon as there is a connection, oldest first, even if the app was closed in between. Each change keeps the time the driver made it, and sending the same change twice can't create a duplicate audit row. The Today chip shows "N waiting" or "Offline", and the Profile card explains the state. Signing out with changes still waiting keeps them for that account's next sign-in.

## Scripts

| Command | What it does |
| --- | --- |
| `npm start` | Start the Expo dev server |
| `npm run android` | Build and run on Android |
| `npm run web` | Run in the browser |
| `npm run typecheck` | Type-check with `tsc` |
| `npm run lint` | Lint with ESLint |
| `npm test` | Run unit tests for statuses and the offline queue |
| `npm run test:rules` | Run Firestore rule tests with a local emulator |

## Test plan

Run the automated checks from the project root. The rules tests use the disposable `demo-dumplo` project in the emulator.

```bash
npm run typecheck
npm run lint
npm test
npx firebase-tools emulators:exec --only firestore --project demo-dumplo "npm run test:rules"
```

For an Android demo build, run these checks with a test account.

| Area | Check |
| --- | --- |
| Today and Profile | Confirm the current date, status totals and driver email. Pull down to refresh. Check loading, empty and error states. Cancel sign-out, then confirm it and verify the app returns to Login. Check 48 dp touch targets and contrast with larger text and glass effects enabled. |
| Pickup Details | Open a Scheduled pickup. Confirm the sheet offers In progress and Missed. Verify the reason and 200-character note limit, mark it Missed, then verify the update button stays disabled and history shows the reason. Repeat with In progress → Completed. |
| Route map | Deny and then grant location permission. Verify the driver's dot, recentering, numbered status markers, map preview and next-stop ETA. Test Navigate with and without the Google Maps app. |
| Auth and sync | Try invalid credentials, then sign in with a test driver. Go offline, update a pickup and relaunch. Confirm the pending count, reconnect, then verify the count clears and history has one entry. Confirm a second account only sees its own pickups. |

Release the updated app and `firestore.rules` together. The rules require the audit event ID and the `fromStatus` written by this version when a driver changes status, so a phone still running an older build can't change a status once the new rules are published. Install the new build on every test phone first.

If `npx firebase-tools` fails with a `SlowBuffer` error, the installed Firebase CLI is too old for the Node version. Use Node 22, or update the CLI.

## Screens

1. **Login** – work email and password
   - **Sign up** – name, work email and password (linked from the login screen)
2. **Today** – the day's pickups, what's up next, and sync status
3. **Pickup details** – address, time window, job type, notes and history
4. **Route map** – all of today's stops on a map
5. **Update status** – bottom sheet to mark a pickup in progress, completed or missed
6. **Profile** – driver info, assigned truck, shift and sign out

## Project structure

```
src/
  app/               screens (Expo Router)
    index.tsx        login
    (tabs)/          today, map, profile
    pickup/[id]/     pickup details and status sheet
  components/        Icon, TabBar and shared UI pieces
  data/auth.tsx      auth context (sign in, sign out, session)
  data/pickups.tsx   pickups store: live Firestore subscriptions behind usePickups()
  data/pickupsRepo.ts  Firestore reads and writes (seed, status update + audit log)
  data/seed.ts       the demo pickups
  data/syncQueue.ts  offline queue logic (order, retries, what to show while waiting)
  data/queueStorage.ts  saves the queue on the phone
  data/useOnline.ts  online/offline hook
  data/model.ts      shared types and date helpers
  firebase.ts        Firebase app, auth and Firestore setup
  theme.ts           colors, fonts and text styles
firestore.rules      Firestore security rules
firebase.json        rules deploy and emulator config
```
