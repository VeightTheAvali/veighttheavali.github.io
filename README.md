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
- Offline-ready PWA darts scorer (`v2.14.0`).
- **Game Modes:** X01 (301/501/701/1001/Custom, Straight/Double/Master In & Out, Sets/Legs, Two Clear Legs, Sudden Death, Singles & Teams/Doubles), Cricket (Standard & Cut-Throat), **Pub Party Games** (**Shanghai**, **Killer**, **Halve-It**), Bull-Up, **Adaptive DartBot**, and **Ghost Mode**.
- **Remote Live Online 1v1 Matches:** Host or join live room-code matches over Firebase with turn locking, real-time score updates, QR invites, and Global Elo rating.
- **Input Modes & QOL:** Score Keypad, Dart-by-Dart, and interactive Canvas Dartboard with magnifier loupe, inline last-3 visit pills, rolling 5-match form badges, **Midnight / OLED Pure-Black / High-Contrast Bar** themes, haptics, quick-swap starter, quick rematch, undo winning visit, and desktop keyboard shortcuts (`?` cheatsheet).
- **Stats, Coach & Replay:**
  - **PDC-Style Leg Worm & Match Replay Graph:** Interactive visit-by-visit score-drop chart with 170 finish zone, 180/ton/bust/checkout markers, and leg breakdown.
  - **Checkout Weakness Coach, 2D Dispersion Bias & Clutch Analytics:** Identifies worst doubles/finishes, analyzes 2D `(x, y)` grouping radius & directional drift with smart aiming advice, launches 1-tap weakness drills, tracks deciding-leg/pressure metrics, and unlocks career badges & streaks.
- **Practice Drills:** Around the Clock, Bob's 27, 121 Checkout, JDC Challenge, and Target 99 with progress charts and dartboard heatmaps.
- **Leagues, Tournaments & Pub Night:** Round-Robin, Single Elimination, and Double Elimination brackets with seeding, plus **King of the Oche** (winner-stays-on pub queue with win streaks).
- **TV Broadcast, Multi-Board TV Wall & OBS HUD (`/dartscorer/tv.html`):** Live wireless Phone → TV sync via room codes with Clean, Stats, OBS Scorebug HUD, and a **Multi-Board TV Wall** displaying up to 4 live dartboards side-by-side.
- **Pub / Venue Mode, Bar Kiosk, Live Venue Tourneys & Leaderboards:** Create or check in to a venue (`?venue=slug`) with custom bar branding, PIN-locked shared tablet **Bar Kiosk Mode**, cloud-synced **Venue Tournament Director** (auto-dispatching fixtures to Boards 1–4 on the TV Wall), scannable QR codes, and a dedicated venue-only Elo leaderboard.
- **Accounts, Public Profiles, Cloud Sync & Global Elo:**
  - Optional guest mode (works offline in `localStorage`); sign in with **Email/Password** or **Google** to sync matches, practice history, tournaments, and profiles across devices.
  - **Customizable Public Profiles (`?profile=@handle`):** Custom photo/emoji avatars shown across leaderboards, roster, and live scoreboards, plus banners, bio, darts gear, badges, H2H, and clickable match history.
  - **Consent-based friend linking:** Link local guest players to friends' official `@handle`s via request or QR code (`?link=@handle`) with retroactive past-match sync.
  - **Global Server-Side Elo (`0–2500`):** 8 tiers (Iron → Grandmaster), `"Unranked"` placement matches weighted by match length, start score, and In/Out rules, and a live Global Elo leaderboard.

### Art Gallery (`/gallery/`)
- Commissioned artwork archive with a full-resolution lightbox modal (keyboard and button navigation) and an opt-in 18+ section.
