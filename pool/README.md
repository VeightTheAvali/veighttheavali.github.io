# Pool & Snooker Tracker (`/pool/`)

Offline-first, mobile-first PWA billiards tracker at **[veight.dev/pool](https://www.veight.dev/pool/)**.

## Features
- **8-Ball & 9-Ball Quick Logger:** 3-second rack logging or Race-to-N matches with Break player, Win Type (Clean Win, Break & Run, 8-Ball Foul, Scratch on 8, Golden Break, Early Combo), and optional opponent balls remaining.
- **Live Snooker Scoreboard:** Finite state machine backed by an immutable Action Stack for 100% bug-free Undo. Supports 15-Red / 10-Red / 6-Red, strict `ON_RED` / `ON_COLOR` lock with `+Multi-Red`, `CLEARANCE`, automatic `RE-SPOTTED BLACK`, live points remaining & Snookers Required banner, Foul modal (4–7 pts, reds potted, Free Ball, Force Replay), `No Foul` turn switch, Concede, and Screen Wake Lock.
- **Per-Mode Elo & Skill Tiers:** Separate Elo ratings for 8-Ball, 9-Ball, and Snooker + Overall Elo, dynamic K-factor (placement `K=40`, standard `K=24`, multi-frame `K=32`), Ranked (5+ games) vs All Players, Elo history graphs, and full club Elo replay.
- **Clubs, Guests & Cloud Sync:** Auto-starts in local offline mode; sign in with Google, Email/Password, or Email Link to create/join shared Cloud Firestore clubs (reusing `dartscorer-3fcfb`), add Guest slots with 6-character claim codes, and spectate live Snooker matches via `onSnapshot`.
- **H2H Rivalries, Killer & Mini Tournaments:** Side-by-side Head-to-Head stats, Nemesis & Favorite Opponent badges, 3–8 player Killer / Cutthroat mode, and Knockout / Round-Robin tournament generator.

## Cloud Firestore Setup (One-Time)
1. Open the Firebase Console for **`dartscorer-3fcfb`** → **Build → Firestore Database** → Create database.
2. Paste `pool/firestore.rules` into the **Rules** tab and publish.
3. Add the composite index from `pool/firestore.indexes.json` (`matches`: `clubId ASC`, `playedAt DESC`).
