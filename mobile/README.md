# Foodly Mobile

The Expo app is a separate Android/iOS client for the existing Foodly backend. It uses the same `/v1` REST API as the web app.

## Run locally

1. Install Node.js and dependencies:

   ```powershell
   npm install
   ```

2. Copy `.env.example` to `.env` and set `EXPO_PUBLIC_API_URL` to the backend's reachable origin. Do not add `/v1` to the value.
3. Start Expo:

   ```powershell
   npx expo start
   ```

4. Open the project in Expo Go, or press `a` for an Android emulator / `i` for the iOS simulator. Building/running the iOS native app locally requires macOS; Expo Go can be used from other development machines.

## API address examples

- Android emulator: `http://10.0.2.2:8000`
- iOS simulator: `http://localhost:8000`
- Physical phone: use the computer's LAN IP (for example `http://192.168.1.20:8000`) and make sure the backend is listening on the network interface and the firewall allows the port.

The example `.env` value is for an Android emulator; change it for other devices. `EXPO_PUBLIC_API_URL` is bundled into the client and must contain only the public backend URL, never credentials or API keys. For production, use HTTPS.

## Included flows

- Sign in and sign up, with tokens stored using Expo SecureStore and access-token refresh.
- Restaurant selection and create, edit, and delete operations.
- Profile and password settings, owner-managed restaurant details and logo.
- Image upload from the photo library or camera, all three generation modes, scene/premium references, promo text, and CTA.
- Publications gallery with portrait/landscape previews, private/public filters, public-link sharing and revocation, and native image export/share.
- Team invite codes, join requests, owner approvals, member removal, ownership transfer, and leaving a team.
- Real-time notifications over authenticated SSE, with reconnects while the app is active.
- Account profile, credit balance, and the Calendar placeholder.

Regenerate the app icons from `assets/foodly-mark.svg` with `npm run generate-icons`.

The app uses the backend's existing access controls. Mobile requests do not bypass authentication or restaurant membership checks.
