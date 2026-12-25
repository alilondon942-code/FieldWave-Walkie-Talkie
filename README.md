# FieldWave Walkie Talkie

FieldWave is a browser-based, peer-to-peer push-to-talk voice app built with React, Vite and WebRTC.

## Current connection flow

This source currently uses a **manual QR/code handshake**: Phone A creates an invite (offer), Phone B scans/pastes it and creates an answer, then Phone A scans/pastes the answer. The signaling data is exchanged by the users; there is no hosted signaling service or automatic room discovery in this ZIP. Once the handshake succeeds, voice and encrypted data travel over WebRTC peer-to-peer.

The local `BroadcastChannel` discovery is only for tabs/windows in the same browser origin on the same device. It does not discover phones over the internet.

## Run locally

Requirements: Node.js 20.19+ or 22.12+ (Vite 8 requirement).

```bash
npm install
npm run dev
```

Open the HTTPS deployment (or localhost for development) on both phones. Microphone and camera/QR permissions require a secure context.

## Build

```bash
npm run lint
npm run build
```

## Network requirements and limitations

- Public STUN is enabled by default to improve NAT traversal. STUN alone cannot connect every network pair.
- Some carrier-grade NATs, corporate networks and restrictive Wi-Fi require a TURN relay. This project ZIP does **not** include a TURN server or TURN credentials. A production deployment should use a properly secured TURN service with short-lived credentials. Never put a permanent TURN secret in client-side `VITE_*` variables.
- A successful WebRTC connection is required before PTT audio/chat can work. Test on two different networks (for example, one phone on mobile data and one on Wi-Fi).
- Background/locked-screen Android operation is not guaranteed by this web/PWA source. Reliable background PTT needs a native Android foreground service and notification, plus microphone permission handling.
- The numbered channels are app-level labels, not real UHF/PMR radio frequencies. This app communicates over the internet, not licensed radio hardware.

## Android APK

The current source contains an Android export helper/UI, but it is not a complete, verified Android Studio project and this ZIP does not contain a built APK. Capacitor Android integration, native permissions, foreground service behavior and device testing must be completed before distributing an APK.

## Security

WebRTC uses DTLS-SRTP for media transport. The app also implements an ECDH-derived message encryption layer. Confirm the displayed safety code with the other participant through a trusted channel. Browser support for encoded audio frame encryption varies; the UI reports whether the additional frame cipher is active.
