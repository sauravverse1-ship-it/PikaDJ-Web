# PikaDJ Web — Standalone Android Music & DJ App

**PikaDJ Web** packages the PikaDJ React + Liquid Glass + WebAudio Dual-Deck DJ engine into a **100% standalone native Android music application** with an embedded Kotlin InnerTube backend.

## Architecture
- **Frontend (`web/`)**: React + Vite + TypeScript Liquid Glass UI with Dual-Deck DJ console, waveforms, 3-band EQ, FX rack, sampler pads, and Hook-First Auto-DJ transitions.
- **Embedded Native Backend (`android/.../PikaWebLocalServer.kt` & `InnerTubeClient.kt`)**: Runs a local `127.0.0.1` HTTP/1.1 server directly inside the Android app, serving bundled assets (`assets/web/`) and proxying YouTube Music InnerTube metadata, search, playlists, lyrics, and 256 KiB chunked `googlevideo.com` audio streams — zero external server required.
- **Native Playback Shell (`MainActivity.kt` & `DjPlaybackService.kt`)**: Fullscreen dark edge-to-edge music app with `FOREGROUND_SERVICE_MEDIA_PLAYBACK`, `MediaSessionCompat` lock-screen/notification controls, and playback wake-lock.

## Automated APK Builds
Every push to `main` triggers `.github/workflows/build.yml` to compile `web/`, bundle it into Android assets, build `app-release.apk`, and publish a signed APK to **GitHub Releases**.
