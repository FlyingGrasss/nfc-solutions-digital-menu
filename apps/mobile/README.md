# NFCTurkey Admin Mobile

Admin and staff mobile client for the multi-restaurant NFCTurkey system. The first version focuses on operations rather than the customer menu:

- Dashboard and active-order overview
- Orders with optimistic status changes, item actions, flags, notes, pending extra orders, and payments
- Kitchen tickets filtered to approved and ready kitchen work
- Stock table with editable categories, quantities, order quantities, and minimum levels
- Expenses with period filters, categories, editing, delete confirmation/undo, and Gemini receipt parsing from camera, gallery, or pasted text
- Adisyon reports for sales, payments, products, staff actions, history, and day closure
- Staff account management for admins
- Restaurant ordering/security toggles and QR/NFC token duration
- Native order notifications while the app is running and polling

## Local setup

Copy `.env.example` to `.env` and set `EXPO_PUBLIC_API_URL` to the web app URL. For a physical iPhone on the same network, use the computer's LAN address instead of `localhost`.

```powershell
pnpm install
pnpm --filter nfc-solutions-turkey-admin start
```

`start` explicitly targets Expo Go. Open Expo Go on the phone and scan the QR code from there; scanning the QR with the regular camera can open the development URL in a browser instead. Use `pnpm --filter nfc-solutions-turkey-admin web` for the browser build, or `pnpm --filter nfc-solutions-turkey-admin dev-client` only after installing a custom development build.

The app uses the mobile-only `/api/auth/mobile` endpoint. It stores the signed session token in Expo SecureStore and sends it as a bearer token to the existing admin APIs.

## iPhone development build

```powershell
pnpm dlx eas-cli login
pnpm dlx eas-cli build --platform ios --profile development
```

Install the resulting development build on the iPhone, then run the Metro server with `pnpm --filter nfc-solutions-turkey-admin start`. A paid Apple Developer account is required for an EAS-signed physical-device build.

## Preview and release

```powershell
pnpm dlx eas-cli build --platform ios --profile preview
pnpm dlx eas-cli submit --platform ios --profile production
```

Android can be added later with the same profiles and `--platform android`.
