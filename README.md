# MediConnect – Your Health, Connected

An Android-first Expo SDK 57 / React Native appointment-booking application for a university project. It includes a local Demo Mode and optional Firebase Authentication, Firestore and callable Cloud Functions. Demo accounts and healthcare data are fictional; demo bookings are not healthcare appointments.

## Requirements

- macOS with Node.js 22 LTS and npm
- Android Studio with an Android SDK and emulator, or an Android phone with Expo Go
- For the optional Firebase backend: a Firebase project, Firebase CLI and a Java/Node environment supported by that CLI

The project is pinned to Expo SDK `~57.0.33`, React Native `0.86.3`, React `19.2.3`, and Expo Router `~57.0.31`. Do not mix in SDK 58 packages.

## Install and run on Mac

From the project directory:

```bash
npm install
npx expo install --check
npm run typecheck
npm run lint
npx expo start
```

In the Expo terminal, press `a` to open an installed Android emulator. Or install Expo Go from Google Play on an Android phone and scan the QR code. Both devices must be on the same network; if local discovery is blocked, start with `npx expo start --tunnel`.

To start the Android emulator directly:

```bash
npm run android
```

The current app uses Expo Go-compatible JavaScript Firebase SDK modules. A development build is not needed for this set of dependencies.

## Demo Mode

Open the app and choose **Get Started → Continue with Demo**. Demo Mode is explicitly identified throughout the app. It supports doctor and hospital search, service browsing, booking and rescheduling demo appointments, cancellation, profile edits, sample medical-history entries, in-app notifications and demo support requests. Demo state is saved locally on the device; it is not Firebase authentication or a real booking. There is no payment processing.

Sample patient: `patient@example.com`. The dedicated **Continue with Demo** button is the recommended entry point. Demo data includes fictional doctors, hospitals, appointments and LKR fees.

## Configure Firebase (optional)

1. Create a Firebase project and register an Android app with your Expo Android package ID.
2. Enable **Authentication → Email/Password** and create a **Cloud Firestore** database.
3. Copy `.env.example` to `.env` and fill in the Firebase **client** configuration values from Project settings. Do not commit `.env`; do not put service-account keys or admin credentials in the mobile app.
4. Deploy `firestore.rules` and the trusted booking functions:

   ```bash
   npm install --global firebase-tools
   firebase login
   firebase use --add
   firebase deploy --only firestore:rules,functions
   ```

5. Seed the `doctors` and `healthServices` collections with documents keyed by the IDs in `src/data/demo.ts`. Doctor documents need `name`, `specialty`, `hospital`, `fee`; services need `name`, `category`, `price`. The app uses sample doctor and hospital data when the corresponding collections are empty.
6. To enable bookings, provision one `appointmentSlots` document per resource/date/time. Document IDs follow:

   ```text
   doctor_<doctorId>_<YYYY-MM-DD>_<HHMMam|pm>
   service_<serviceId>_<YYYY-MM-DD>_<HHMMam|pm>
   ```

   Each slot document must contain `active: true` and `remaining: <capacity>`. For example, `doctor_dr-n-perera_2026-11-24_1030am`. Manage slot provisioning as a trusted administrative/backend task, never from the patient app.
7. Restart Expo after changing `.env`:

   ```bash
   npx expo start --clear
   ```

Firebase Auth uses AsyncStorage-backed persistence. Email/password is the only implemented sign-in method; the registration phone field is contact information, not phone/SMS authentication. Patient passwords are never stored in Firestore. The client calls `createAppointment` and `changeAppointment` Cloud Functions; Firestore rules deny direct client writes to appointments and slot capacity. Functions validate ownership and slot capacity and use Firestore transactions for booking, rescheduling and cancellation. These operations are unavailable until the matching Firebase project, seeded catalog/slots and deployed functions are configured.

## Screens

Welcome, login, registration, password reset, patient home, doctor search/details, hospital directory/details, healthcare services, appointment booking/confirmation/cancellation, appointments/history, notifications, profile/edit, medical history, wellness, FAQs/support and support confirmation. The five persistent tabs are Home, Doctors, Bookings, Alerts and Profile.

## Important

This is a student-project demo, not a medical device or care service. All included patient, doctor, facility and appointment data is fictional. Wellness content is general information, not medical advice. No real appointments, SMS sign-in, push notifications or payments are offered by the unconfigured demo.
