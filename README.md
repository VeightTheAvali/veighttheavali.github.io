# veight.dev

Personal website and web-app collection at **[www.veight.dev](https://www.veight.dev)**.

## Features

### Home (`/`)
- Bio, live age counter, and social links.
- **Live Mood Status:** Real-time mood status (click the profile picture to authenticate and update).
- **Spotify Now Playing:** Live currently playing track with a real-time progress bar.
- Custom cursor trail (respects `prefers-reduced-motion`) and custom 404 page.

### Japanese Flashcards (`/flashcards/`)
- Vocabulary flashcards for Japanese, Romaji, and Czech with difficulty ratings (`1`–`4` keyboard shortcuts) and typing mode (Kana or Romaji).
- **Script Trainer:** Hiragana, Katakana, and Kanji drills (multiple-choice or typing) with an interactive character progress chart.
- **Pack Editor & Stats:** Create, rename, and edit custom packs, import/export JSON/CSV/TSV, and view mastery statistics.

### Dart Scorer (`/dartscorer/`)
- Offline-ready PWA darts scorer.
- **Game Modes:** X01 (301/501/701/1001/Custom, Straight/Double/Master In & Out, Sets/Legs, Two Clear Legs, Sudden Death, Singles & Teams/Doubles), Cricket (Standard & Cut-Throat), Bull-Up, and DartBot AI.
- **Input Modes:** Score Keypad, Dart-by-Dart, and interactive Canvas Dartboard with magnifier loupe and keyboard shortcuts.
- **Practice Drills:** Around the Clock, Bob's 27, 121 Checkout, JDC Challenge, and Target 99 with progress charts and dartboard heatmaps.
- **Leagues & Tournaments:** Round-Robin, Single Elimination, and Double Elimination brackets with seeding and per-stage formats.
- **TV Broadcast & OBS HUD (`/dartscorer/tv.html`):** Live wireless Phone → TV sync via room codes with Clean, Stats, and customizable OBS Scorebug HUD layouts.
- **Accounts, Cloud Sync & Global Elo:**
  - Optional guest mode (works offline in `localStorage`); in-progress matches and device/TV settings always stay local.
  - Sign in with **Email/Password** or **Google** to sync completed matches, practice history, tournaments, and profiles across devices.
  - **Consent-based friend linking:** Link local guest players to friends' official `@handle`s (confirmed in their account) so shared matches sync directly to their stats.
  - **Global Server-Side Elo (`0–2500`):** 8 tiers (Iron → Grandmaster), 5 `"Unranked"` placement matches with performance-based calibration, and a live Global Elo leaderboard.

### Art Gallery (`/gallery/`)
- Commissioned artwork archive with a full-resolution lightbox modal (keyboard and button navigation) and an opt-in 18+ section.
