<div align="center">

# adi@yt

### YouTube and YouTube Music in one app — for the browser, Android and the TV — on your own server

*"YouTube if Apple made it":* a soft, frosted, Apple-style interface crossed with a terminal look,
built on **Invidious** for video and **Navidrome** (Subsonic) for music. No Google account, no ads,
no tracking, one history everywhere.

![Web](https://img.shields.io/badge/Web-PWA-30D158?style=flat-square&logo=googlechrome&logoColor=white)
![Android](https://img.shields.io/badge/Android-Kotlin_+_Compose-3DDC84?style=flat-square&logo=android&logoColor=white)
![Android TV](https://img.shields.io/badge/Android_TV-native-3DDC84?style=flat-square&logo=androidtv&logoColor=white)
![Invidious](https://img.shields.io/badge/video-Invidious-E33232?style=flat-square)
![Navidrome](https://img.shields.io/badge/music-Navidrome_/_Subsonic-0084FF?style=flat-square)
![Python](https://img.shields.io/badge/store-Python_stdlib-3776AB?style=flat-square&logo=python&logoColor=white)

[What it does](#what-it-does) · [Apps](#the-apps) · [Architecture](#architecture) · [Repo layout](#repo-layout) · [Self-hosting](#self-hosting)

</div>

---

## What it does

**🎬 Video mode**
- Home with recommendations, subscriptions, history and **continue watching** that follows you across devices
- **Shorts** on their own page (can be switched off), sponsor segments skipped, dislike counts shown
- Quality picker, captions, picture-in-picture, a full queue

**🎵 Music mode** — a proper music app, not a video app playing audio
- Library from Navidrome plus songs streamed on demand, mixed freely in playlists
- **Liked songs**, playlists, **radio**, lyrics, queue, search across both worlds
- **Import playlists from Spotify and Apple Music**
- Offline downloads on Android

**📡 Everywhere at once**
- One account → the same history, likes and playlists on web, phone and TV
- **Play on…** any TV or your Mac; the phone becomes the remote
- Sign-up from the app, but new users only get in after the owner approves them

## The apps

| App | Platform | Highlights |
|---|---|---|
| **adi@yt web** | Browser / installable PWA | Full video + music modes, keyboard-first, service worker, TV layout (`tv.html`) |
| **adi@yt for Android** | Phone (Kotlin, Jetpack Compose) | Native player, background playback, PiP, offline downloads, music mode |
| **adi@tv** | Android TV / Fire TV (native) | Video and music player built for the remote, sleep timer, chapters, captions, Play on |
| **Hall home** | Android TV launcher | Cinematic 60 fps home screen: apps first, live TV and music, a button to stop background apps |
| **Hall live** | Android TV | Live TV from the iptv-org playlist with a programme guide, grouped by category |

## Architecture

```mermaid
flowchart LR
  subgraph Clients
    W["adi@yt web"]
    A["adi@yt Android"]
    T["adi@tv / Hall home / Hall live"]
  end
  Clients -->|video| INV["Invidious + companion"]
  Clients -->|music| ND["Navidrome (Subsonic API)"]
  Clients -->|"likes, layouts, stats, covers"| ST["adi@yt store (Python)"]
  ST -->|"token check"| INV
  Clients -. "Play on / remote" .-> HUB["JellsTrip hub (optional)"]
```

- **Invidious** handles video, subscriptions and history (one account per person, so everything syncs).
- **Navidrome** (any Subsonic server) handles the music library.
- **adi@yt store** (`store/store.py`, ~600 lines, stdlib only) keeps per-user extras — home layout, saved
  items, playlist covers, listening stats. Every write is authorised with the user's Invidious token.
- **Play on / remote** uses the [JellsTrip hub](https://github.com/DevangChaturvedi-git/jellstrip-apps)
  when it's available.

## Repo layout

| Path | What |
|---|---|
| `web/` | The web app (vanilla JS, no framework): `app.js`, `player.js`, `tv.js`, styles, service worker, fonts, Shaka player |
| `web/s/` | adi@search front end |
| `web/jellyfin-theme/` | adi@yt look for Jellyfin (overrides on top of [ElegantFin](https://github.com/lscambo13/ElegantFin)) |
| `store/` | The per-user store backend |
| `android/` | adi@yt for Android (Gradle; builds the `share` flavour) |
| `tv/adi-tv/` | adi@tv native TV app |
| `tv/hall-home/`, `tv/hall-live/` | TV launcher and live-TV app |
| `tv/couch-tv-hall/` | The first hall-TV home, built on couch-tv |
| `tv/tools/` | Live-TV playlist + guide generator, remote helper |

## Self-hosting

Right now the apps point at my server (`yt.adi.arpa`). **Next up:** a first-launch screen where you enter
your own Invidious and Navidrome addresses — or join mine if I've approved you. Until then, the server
addresses live in `web/app.js`, `android/app/src/main/kotlin/adi/yt/Api.kt` and each TV app's `Net.java`.

Release builds read the signing password from `ADI_SIGNING_PASSWORD` and expect your own keystore.

<div align="center"><sub>Part of <a href="https://github.com/DevangChaturvedi-git/JellsTrip">JellsTrip</a> · built by Devang Chaturvedi</sub></div>
