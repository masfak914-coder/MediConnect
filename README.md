# MediConnect – Your Health, Connected

An Android-first Expo SDK 58 and React Native healthcare application for a university project. Patient access uses Firebase Authentication and Cloud Firestore.

## Requirements

- Node.js 22.13+ or 24.3+ LTS and npm
- An Android phone with Expo Go for SDK 58, or Android Studio with an Android SDK and emulator
- For patient access: the configured Firebase project with Email/Password enabled and its default Firestore database

The project uses Expo SDK `~58.0.26`, React Native `0.88.1`, React `19.3.0`, and Expo Router `~58.0.32`. The lockfile records the resolved versions.

## Install and test Phase 1 on Android

Run these commands from the project directory.

```bash
npm ci
npx expo install --check
npm run typecheck
npm run lint
npx expo-doctor
EXPO_NO_DOTENV=1 EXPO_NO_CLIENT_ENV_VARS=1 npx expo start --go
```

The start command skips loading `.env` and inlining client environment variables for the Phase 1 test. Put the phone and computer on the same Wi-Fi network. Open Expo Go on your Android phone and scan the QR code shown in the terminal. Verify that the Welcome screen appears and **Get Started** opens Login. [Expo Go for Android SDK 58](https://expo.dev/go?sdkVersion=58&platform=android&device=true)

If the phone cannot reach Metro over Wi-Fi, retry with a tunnel.

```bash
EXPO_NO_DOTENV=1 EXPO_NO_CLIENT_ENV_VARS=1 npx expo start --go --tunnel
```

To open an installed Android emulator, press `a` in the Expo terminal.

## Phase 2 Firebase Console setup

1. Open the existing MediConnect project in Firebase Console. Go to **Project settings → General → Your apps → Web app → SDK setup and configuration → Config**. If the project needs a web app registration, click **Add app → Web (`</>`)**, name it `MediConnect`, and click **Register app**. The Firebase JavaScript SDK uses the web app's client configuration in Expo Go. [Register a Firebase web app](https://firebase.google.com/docs/web/setup)
2. Keep your existing `.env` if it matches that project. For a fresh checkout, copy `.env.example` to `.env`. Map `apiKey`, `authDomain`, `projectId`, and `appId` from `firebaseConfig` to `EXPO_PUBLIC_FIREBASE_API_KEY`, `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN`, `EXPO_PUBLIC_FIREBASE_PROJECT_ID`, and `EXPO_PUBLIC_FIREBASE_APP_ID`. The matching `storageBucket`, `messagingSenderId`, and `measurementId` are optional. Keep `.env` and service-account keys out of Git. The mobile app uses client configuration only.
3. Go to **Build → Authentication → Get started → Sign-in method → Email/Password**. Enable **Email/Password** and click **Save**. Leave **Email link (passwordless sign-in)** off. To review the reset email, open **Authentication → Templates → Password reset**. [Firebase email/password authentication](https://firebase.google.com/docs/auth/web/password-auth)
4. Go to **Build → Firestore Database**. If the database does not exist, click **Create database**, select **Standard edition**, keep database ID `(default)`, choose your region, and select **Start in production mode**. [Create a Firestore database](https://firebase.google.com/docs/firestore/quickstart)
5. Before deploying, compare the Console project ID with `EXPO_PUBLIC_FIREBASE_PROJECT_ID` and review the current rules in **Firestore Database → Rules** alongside `firestore.rules`. Then deploy only the reviewed rules using the explicit project ID. [Firebase CLI](https://firebase.google.com/docs/cli)

   ```bash
   npx firebase-tools login
   npx firebase-tools projects:list
   npx firebase-tools deploy --only firestore:rules --project YOUR_REVIEWED_PROJECT_ID
   ```

## Verify Phase 2 on Android

Run `npx expo start --go --clear` with the existing `.env` and scan the QR code in Expo Go.

1. Register with a test email you control. Enter a name, a phone number with 7–15 digits, and a matching password of at least eight characters. Check that Home opens after registration.
2. In **Firebase Console → Authentication → Users**, find the email and copy the UID. In **Firestore Database → Data → patients → UID**, confirm `uid`, `name`, `email`, `phone`, and the server-generated `createdAt` timestamp.
3. Open **Profile → Log out**. Confirm Login appears and Back does not reopen a patient screen. Log in again and confirm Home opens.
4. Fully close and reopen Expo Go, then reopen MediConnect. Confirm it restores the signed-in session and opens Home. A reachable Firestore database is required to load the patient profile after a cold start.
5. Log out, use **Forgot Password?**, and open the reset email. Set a new password and verify that it works on Login.
6. Register a second test patient. In **Firestore Database → Rules → Rules playground**, simulate a `get` on `/patients/FIRST_UID` as the first UID, the second UID, and an unauthenticated visitor. Expect allow, deny, and deny respectively. Also simulate an update to the first patient's `role` as the first UID and expect deny. [Test Firestore rules](https://firebase.google.com/docs/firestore/security/test-rules-emulator)

If Firebase creates the account before a profile write fails, **Complete your profile** lets that account retry the Firestore write. Logging in again with the same email after restarting also opens profile completion if the document is still missing. The phone is stored as contact information. Firebase Authentication handles the password.

## Phase 3 Firestore catalog

The app uses live Firestore listeners for the following collections. Use stable document IDs and numeric LKR amounts.

| Collection | Catalog fields |
| --- | --- |
| `doctors` | `name`, `specialty`, `qualification`, `hospitalId`, `hospital`, `fee`, `bio`, optional `imageKey` or `imageUrl` |
| `hospitals` | `name`, `city`, `address`, `phone`, `services` (list of strings), optional `color` |
| `healthcareServices` | `name`, `category` (`Lab test` or `Health package`), `price`, `description` |
| `healthTips` | `title`, `copy`, optional `icon`, `featured` for Wellness, and `featuredOnHome` for Home |
| `faqs` | `question`, `answer` |

Set `order` to a number for display order and `isActive` to `false` to hide a record in the app. Older documents with no `isActive` are visible. Doctors link to the live hospital name through `hospitalId`. Use the bundled portrait keys for existing images and HTTPS URLs for externally hosted photos. The catalog rules allow public reads and require the Admin SDK or Firebase Console for writes. `isActive` controls app visibility, so keep private fields out of catalog documents.

### Preview and apply the seed

```bash
npm run seed:firestore -- --dry-run
```

This offline preview lists the 18 fictional seed candidates. To compare against a reviewed Firebase project, provide Application Default Credentials from an administrative workstation. If you use `GOOGLE_APPLICATION_CREDENTIALS`, point it to a file outside the repository.

```bash
npm run seed:firestore -- --dry-run --check-existing --project YOUR_REVIEWED_PROJECT_ID
npm run seed:firestore -- --apply --project YOUR_REVIEWED_PROJECT_ID --confirm-project YOUR_REVIEWED_PROJECT_ID
```

The online preview reads existing documents without writing. Apply creates missing documents by stable ID and skips existing documents, including documents created between preview and apply. It copies compatible records from the older `healthServices` and `healthcarePackages` collections into `healthcareServices`, preserving their IDs and prices. The older collections remain available to existing clients. The seed covers the five catalog collections. Keep Admin credentials out of Expo environment variables.

### Verify Phase 3

Run the listener and offline seed tests from the project directory. The rules suite requires a fresh local Firebase Emulator Suite session.

```bash
node --test tests/catalog.listeners.test.cjs
npx firebase-tools emulators:exec --only auth,firestore --project demo-mediconnect "node --test tests/firestore.catalog.test.cjs"
```

After reviewing the target and `firestore.rules`, deploy the rules with the [Firebase Console setup command](#phase-2-firebase-console-setup) and apply the reviewed seed. Run `npx expo start --go --clear`, sign in, and check that Doctors, Hospitals, Healthcare Services, Wellness, and FAQs show Firestore data. Search doctors by name and specialty, hospitals by name and city, and services by category. With the app open, use a test project to change a doctor's fee, create a hospital, and set a record's `isActive` to `false`. Confirm the changes appear without a restart. Repeat a signed-in patient write and a guest catalog read in the Rules Playground to confirm deny and allow respectively.

## Phase 4 UI navigation

Welcome opens Login. Registration, password reset, and profile completion use the Phase 2 Firebase flows. After sign-in, Expo Router keeps one tab bar under the active patient screen.

| Tab | Routes |
| --- | --- |
| Home | Dashboard, global search, hospital directory and details, service directory and details, Wellness, and Help & support |
| Doctors | Doctor search and doctor details |
| Bookings | Upcoming appointments, previous appointments, and doctor booking or rescheduling |
| Alerts | Patient notifications |
| Profile | Patient details, edit profile, and medical history |

Password reset, appointment status, cancellation review, and support receipts use full-screen layouts. A support receipt appears after Firestore acknowledges the submission in the current session. Appointment confirmation requires a confirmed record belonging to the signed-in patient. The Hospital Details banner accepts an optional HTTPS `imageUrl` on the hospital document. It shows the hospital icon when a photo is unavailable.

### Mockup review

| Reference | Gap reviewed and Phase 4 result |
| --- | --- |
| 01 Welcome | The prototype cross tile now contains the original MediConnect mark. The title, tagline, and Get Started placement follow the reference. |
| 02 Login | The pale-blue header and official wordmark anchor the form. Password visibility, reset, and registration controls have accessible labels. |
| 03 Create account | Registration keeps all five fields, with mobile autofill, scrollable spacing, and Firebase validation feedback. |
| 04 Home | The lab and package cards open their respective filters. The appointment card uses the next stored booking or an empty state. |
| 05 Find a doctor | Search and specialty chips use live provider records, and an incoming hospital link filters by `hospitalId`. |
| 06 Doctor details | The detail header has Back and the booking action stays above the tabs. Hospital, biography, and LKR fee come from the selected records. |
| 07 Hospital details | The banner supports a catalog photo and an icon fallback. Address, contact, services, and specialists use the selected hospital. |
| 08 Hospitals | The directory keeps city and name search, summary cards, and a View details action. |
| 09 Healthcare services | Category filters and item details show the live description and LKR price. Plan a booking opens the preview. |
| 10 Book appointment | Dates and times come from the doctor's real-time Firestore schedule. Confirmation waits for Firestore to save the appointment. |
| 11 My appointments | Upcoming and past records have distinct layouts. Reschedule and Cancel open review screens. |
| 12 Notifications | Patient notices show timestamps and a read/unread distinction. Empty accounts have a clear empty state. |
| 13 My profile | The summary includes the patient's phone number. Appointment history opens the History view directly. |
| 14 Medical history | Allergies, medical conditions, and clinical notes show records for the signed-in patient or category-specific empty states. |
| 15 Health and wellness | The featured panel and topic cards use Firestore content and the existing icon mapping. |
| 16 Health and support | FAQs expand by document ID. Contact support opens the existing form with submission feedback. |
| 17 Booking confirmed | The success layout requires a confirmed appointment owned by the current patient. |
| 18 Cancel appointment | The review shows the selected appointment and offers Keep Appointment or Confirm Cancellation. |
| 19 Password reset | The branded lock layout includes an email form and displays success after Firebase accepts the request. |
| 20 Request received | The success layout requires an acknowledged support submission in the current session. |

### Verify the UI on Android

Start with `npx expo start --go --clear`. Sign in with a test patient and verify the five tabs, Home shortcuts, doctor and hospital details, service filters, Wellness, FAQs, and profile editing. Try the forms on a smaller device with the keyboard open. For a patient without records, expect the appointments, notifications, and medical history empty states. On a test project, submit a support request and verify that the receipt follows an acknowledged write. Open a doctor booking and check that the Confirm Appointment button is disabled until you select an available time. For populated catalog views, follow the [Phase 3 setup](#phase-3-firestore-catalog).

## Phase 4.5 Firestore reads

| Screen | Query and fields |
| --- | --- |
| My Appointments, Home appointment, and appointment status | `appointments` with `patientId ==` the authenticated UID. Each record uses its document ID, `doctorName`, `date` (`YYYY-MM-DD`), `time`, `status`, `consultationType`, numeric `fee`, and a doctor or service ID for the provider link. The screen sorts dates and times after the read. |
| Alerts | `notifications` with the same `patientId` filter. Alerts use their document ID, `title`, and `message`. The app sorts by `createdAt` (Firestore timestamp or ISO string) and reads `isRead`, `read`, or `readAt`. |
| Hospitals and Hospital Details | List `hospitals` or read `hospitals/{id}`. `name` and `city` are required. The detail uses `address`, `phone`, and `services` when provided. Associated specialists come from `doctors` with `hospitalId ==` the selected hospital ID. |
| Lab tests, Packages, and Service Details | List `healthcareServices` or read `healthcareServices/{id}`. The list filters locally for `Lab test` and `Health package`. Records need `name` and numeric `price`, with optional `description`. |
| Booking preview | Read `doctors/{id}` and `hospitals/{hospitalId}` for doctor details and the fee. Availability comes from `src/data/bookingSchedule.ts`; rescheduling gets the doctor ID from the patient's appointment. |
| Doctors, Wellness, and Help & support | Read `doctors`, `healthTips`, and `faqs` using the fields in [Phase 3 Firestore catalog](#phase-3-firestore-catalog). |

The local rules allow public catalog reads and deny client catalog writes. Appointment reads and updates are restricted to the authenticated owner. The app commits each new doctor appointment, its reservation and its Alerts entry together. A lab or package request commits with its own Alerts entry. Reservation reads reveal only occupied doctor/date/time combinations and require authentication. The private lists use Firestore's default single-field `patientId` indexes, and hospital specialist lists use the default index on `doctors.hospitalId`. The older `appointments(patientId, date)` composite index stays in `firestore.indexes.json` for earlier clients. [Rules and query constraints](https://firebase.google.com/docs/firestore/security/rules-query) · [Firestore indexes](https://firebase.google.com/docs/firestore/query-data/index-overview)

Run these commands to check the project's public read access and preview possible seed records.

```bash
node --env-file=.env scripts/checkFirestore.cjs
npm run seed:firestore -- --dry-run
```

The read-only check uses the app's configuration as a signed-out client and validates the required fields of up to 50 documents per collection. It reports counts and error codes. The offline seed preview plans 18 documents across five collections and makes zero writes. Phase 4.5 repeat probes returned zero records from all five public collections and both legacy service paths. An earlier service request returned `permission-denied`. Signed-out appointment and notification requests were denied as expected. A live patient account and populated live catalog still need verification.

Before publishing anything, confirm that the Console project matches the app's `.env` and that you're viewing the `(default)` Firestore database. In **Firestore Database → Rules**, compare the deployed rules with `firestore.rules`. In **Indexes**, check for single-field exemptions on `appointments.patientId`, `notifications.patientId`, or `doctors.hospitalId` if a query reports an index error. Review and approve a rules deployment or catalog seed separately. After the catalog is present, rerun the read-only check. Then run `npx expo start --go --clear`, sign in as an existing test patient, and verify Bookings, Alerts, Hospitals, and both service categories. Open a doctor and service booking preview to check the displayed hospital and prices and that confirmation is disabled.

Use Google Cloud Application Default Credentials from outside the repository to compare the deployed default-database rules and check which seed document IDs already exist. The rules comparison prints a unified diff if the release differs from the local file. [Set up local Application Default Credentials](https://cloud.google.com/docs/authentication/set-up-adc-local-dev-environment)

```bash
node --env-file=.env scripts/checkFirestore.cjs --rules
npm run seed:firestore -- --dry-run --check-existing --catalog-only --project YOUR_REVIEWED_PROJECT_ID
```

Use `--catalog-only` for the approved seed of the 18 listed candidates. It limits the plan to those IDs and skips legacy import. Carry the same option into `--apply` after reviewing the online preview.

For a direct check of the two private Firestore queries, use an existing Firebase Email/Password test patient in your Mac's zsh terminal. The diagnostic keeps the sign-in session in memory and prints only counts or error codes. It uses the same `patientId` query as the app and works without Admin credentials.

```zsh
(
  set +x
  read -r 'patient_email?Test patient email: ' </dev/tty
  read -rs 'patient_password?Test patient password: ' </dev/tty
  printf '\n' >/dev/tty
  printf '%s\n' "$patient_email" "$patient_password" | node --env-file=.env scripts/checkFirestore.cjs --patient
)
```

## Phase 5 Firestore-managed appointment schedules

Doctor availability is read in real time from `doctorSchedules/{doctorId}` with Firestore `onSnapshot()`. Doctor Details and Book Appointment use that same schedule. Dates and times are not configured in runtime TypeScript. The existing Functions source is retained, but this availability flow does not call Cloud Functions or read `doctorSlots`/`publishedDoctorSlots`; no Functions deployment, Blaze plan, or per-slot documents are required.

### Enter a doctor's weekly schedule in Firebase Console

In **Firestore Database → Data**, create a collection named `doctorSchedules`. Create a document whose ID exactly matches an existing doctor ID. For the example below, use document ID `dr-n-perera`. Add the top-level fields and then add the seven date fields inside the `schedule` map:

| Field Name | Firestore Type | Exact Value |
| --- | --- | --- |
| `doctorId` | string | `dr-n-perera` |
| `active` | boolean | `true` |
| `schedule` | map | Add the seven date entries shown below |
| `schedule.2026-12-01` | array of strings | `["09:00", "10:30", "14:00", "16:00"]` |
| `schedule.2026-12-02` | array of strings | `["09:30", "11:00", "15:00"]` |
| `schedule.2026-12-03` | array of strings | `["10:00", "11:30", "14:30"]` |
| `schedule.2026-12-04` | array of strings | `["09:00", "11:00", "14:00"]` |
| `schedule.2026-12-05` | array of strings | `["09:30", "10:30", "15:30", "16:00"]` |
| `schedule.2026-12-06` | array of strings | `["10:00", "13:00", "14:30"]` |
| `schedule.2026-12-07` | array of strings | `["09:00", "11:30", "15:00", "16:00"]` |

Use the date as the map field name in `YYYY-MM-DD` format and 24-hour `HH:mm` strings for each array. Times are interpreted in `Asia/Colombo`. Create one document per doctor using that doctor's existing catalog ID in both the document ID and `doctorId`. Set `active` to `false` to hide the schedule. Console edits update the app listener automatically. Past dates and times are hidden in the app.

Doctor and hospital details and the consultation fee still come from their existing Firestore catalog documents. The patient selects a date, time, and supported consultation type in Book Appointment. My Appointments loads bookings for the signed-in UID; the appointment is confirmed in the UI only after Firestore acknowledges its write and the saved record is read back.

### Reservations, security, and limitations

Booking re-reads `doctorSchedules/{doctorId}` inside the Firestore transaction before creating the appointment and reservation. A stable reservation ID is derived from doctor ID, date, and time. Rescheduling acquires the new reservation and releases the old one atomically; cancellation updates the appointment and releases its reservation atomically. Local rules restrict appointment reads and changes to the authenticated owner, restrict schedule reads to signed-in users, deny client schedule writes, and require the reservation key and appointment to match the current schedule.

This remains a student demonstration rather than production scheduling. Firestore Rules can validate schedule membership and reservation ownership, but a trusted backend is still recommended for production-grade policy enforcement and protection from modified clients. Local rule changes are not deployed automatically. Review them and use a test project or emulator before requesting any deployment. No live database records or rules are changed by these instructions.

### Run checks and manually verify booking

```bash
npx tsc --noEmit
npm run lint
npx expo install --check
node --test tests/booking.schedule.test.cjs tests/doctor-schedules.test.cjs
```

End-to-end Firestore booking, restart persistence, cancellation, rescheduling, and cross-patient denial must still be verified against a Firestore emulator or an approved test project. In Console, after a test booking, inspect `appointments` for the authenticated UID, doctor/hospital details, date, time, consultation type, fee, status, and timestamps; inspect `appointmentReservations` for the matching reserved doctor/date/time.

## Phase 6 Flexible lab and package requests

Lab-test and health-package requests use the separate `serviceBookings` collection. They do not use doctor schedules, reservations, or the fixed-slot doctor booking flow. Doctor appointments are unchanged.

### Configure service booking

In **Firestore Database → Data**, create `bookingSettings/services` with these fields. The values below are examples you can change in Firebase Console; the app reads the current values at runtime.

| Field | Firestore type | Example value |
| --- | --- | --- |
| `bookingWindowDays` | number (integer) | `30` |
| `active` | boolean | `true` |
| `timezone` | string | `Asia/Colombo` |
| `morningTime` | string (`HH:mm`) | `09:00` |
| `afternoonTime` | string (`HH:mm`) | `14:00` |

All five fields are required. Times must be distinct, valid 24-hour strings. The app requires this settings document and does not substitute default times. On a selected date it displays only the configured Morning and Afternoon options that are still in the future. The selected service must be active in `healthcareServices` with a supported category and numeric price. A request saves the authenticated `patientId`, service details and price read from that catalog, `date` (`YYYY-MM-DD`), selected `session`, its configured `time` (`HH:mm`), `timezone`, `status: "Requested"`, and server timestamps in `serviceBookings`. The user can later reschedule or cancel their own request. Older requests without a `session` remain readable with their saved time; rescheduling them stores the newly selected session. `Requested` means the facility has not confirmed the visit.

Local Firestore rules allow signed-in reads of settings, but only a user with the Firebase Auth custom claim `admin: true` can change `bookingSettings/services`. Service booking records are owner-readable and owner-updatable under field and status restrictions; deletion and direct catalog writes are denied. No live claims, records, or rules are changed or deployed by this feature; review local rule changes before any deployment.

The app validates the booking window and future configured session time against the configured timezone before writing. Firestore Rules validate ownership, service price, and that the saved time matches the selected session in the current settings. Rules cannot reliably enforce arbitrary IANA timezone conversion, the date window, or whether the configured time is still in the future. Those checks remain client-side; use a trusted backend before relying on them for facility capacity or guarantees.

### Verify

```bash
npm run typecheck
npm run lint
node --test tests/service-booking.schedule.test.cjs tests/service-bookings.test.cjs
```

Use Firebase emulators or an approved test project to verify the rules and persistence across app restarts. Do not deploy the local rule changes without review and approval.

## In-app popups and Firestore Alerts

**Profile → Health Reminders – Every 5 Minutes** shows a blue popup after five active minutes and again every five active minutes. Returning from the background starts a fresh countdown. Turning the toggle off stops new reminders. The reminder works without a Firestore write.

After Firestore saves a doctor booking, the popup shows the selected doctor, date and time. Lab and package bookings show **Booking Request Submitted** and indicate that provider confirmation is pending. Both use the same short-lived popup. The existing **Alerts** tab keeps its saved booking records and previous reminders.

Use Expo Go on Android or iOS to test the popup. Keep MediConnect active for five minutes with health reminders enabled and confirm the popup disappears after about four seconds. Background and reopen the app to check that it waits a fresh five minutes. For booking tests, use a test patient in an approved test environment with the existing booking-alert rules. The local rules remove the unused permission to create new Firestore health reminders and preserve access to previously saved records.

## Important

MediConnect is a student project. Use fictional details and a test email you control when evaluating the patient account flow.
