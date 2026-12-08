# Workshop Room

A live controller for hands-on workshops, shaped like a cartoon classroom.

- **Participants** join with a room code, QR code or link, pick a character and take a seat. On their phone they see the current step, an **I'm done** button and a **Raise hand** button.
- **The host** sees the whole classroom. Characters wave when they raise a hand, cheer when they finish, and get more frustrated the longer they're stuck. **Next step** only unlocks when everyone present is green. **Hold to force skip** moves on anyway and logs who was left behind.
- The participant's screen escalates too: calm, then amber, then pulsing red, then an SOS mode with hazard stripes and a vibration.

- **Schedule a room ahead of time**, with or without written steps. People can take a seat early; the room waits in a lobby until the host presses **Start workshop**. Without written steps the host guides out loud and the board just shows Step 1, Step 2 and so on.
- **Host links** (`/host/CODE?key=…`) let any browser co-host a room, for example a mentor's laptop. Share them only with co-hosts.

It's a PWA built with Vite and TypeScript (no framework) on Firebase Realtime Database, with anonymous sign-in.

## Pages

| Address | Who it's for |
| --- | --- |
| `/` | Participants: type a room code and join. This is the page to share. |
| `/r/CODE` | Participants: the join link and QR code go straight here. |
| `/host` | Hosts: open or schedule a classroom, and see the rooms this browser hosts. Locked behind the host access code. |
| `/host/CODE` | Hosts: run a room. Controls only work for the creator or someone who opened a host link (`?key=…`). |

### Host access code

Only browsers that have entered the host access code can open classrooms; the database rules refuse anyone else. The code lives at `config/hostPasscode`, which nobody can read from the app.

- Change it: `npx firebase database:set /config/hostPasscode new-code.json --project prod` (the file holds the code as a JSON string, e.g. `"gdg-abcd-efgh"`), or edit it in the Firebase console.
- Lock everyone out again: delete `hosts` in the console. Each host then enters the current code once more.
- Locally, `npm run dev` seeds the code `dev-host`.

## Run it locally

You need Node 20+ and Java 11+ (for the Firebase emulators).

```sh
npm install
npm run dev
```

This starts the Firebase Auth and Database emulators, then Vite at http://localhost:5173. No Firebase project or keys are needed. Rooms disappear when you stop it. The emulator UI is at http://localhost:4000.

### Testing tips

| What | How |
| --- | --- |
| Play several participants from one laptop | Open `/r/CODE?tab` in several tabs. `?tab` gives each tab its own identity. |
| Fill the room quickly | On the host page, **Add 6 test people** (dev only). Tap one to mark them done, raise their hand or remove them. |
| See the moods change without waiting | Add `?warp=60` to any URL (dev only) to run the clock 60 times faster. |
| Try real phones | Phones on the same Wi-Fi can open `http://<your-laptop-ip>:5173/r/CODE`. The emulators listen on all interfaces. |

## Deploy

The site is hosted on **Vercel** (`vercel.json`), and the live data lives in **Firebase**. Until the Firebase keys are set, the deployed site shows a setup notice.

### 1. Set up Firebase (once)

1. Create a Firebase project. Add a web app and copy its config.
2. In **Authentication**, enable the **Anonymous** provider. Under **Settings › Authorized domains**, add your Vercel domain.
3. Create a **Realtime Database**.
4. `npx firebase login`, then `npx firebase use --add` and pick your project.
5. `npx firebase deploy --only database` publishes `database.rules.json`.

### 2. Connect Vercel

1. In the Vercel project, open **Settings › Environment Variables** and add `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_DATABASE_URL`, `VITE_FIREBASE_PROJECT_ID` and `VITE_FIREBASE_APP_ID`.
2. Redeploy. Every push to `main` deploys again on its own.

For local work against the real project, copy `.env.example` to `.env` and fill in the same values. Firebase Hosting also still works: `npm run deploy`.

## How it works

```
rooms/{CODE}
  meta      { hostUid, title, rows, cols, createdAt }   host only
  steps     [ { t, b, c? } ]                            host only
  state     { step, stepStartedAt, finished? }          host only
  seats     { seatIndex: uid }                          claimed by transaction
  people    { uid: { name, sp, seat, online, joinedAt } }
  status    { uid: { s: work|help|done, k, at, claimedBy?, claimedAt? } }
  log       { pushId: { step, n, done, skipped, took, at } }
hostKeys/{CODE}          secret behind host links, unreadable
hostClaims/{CODE}/{uid}  a co-host's copy of the key, checked by the rules
```

- `status.k` is the `stepStartedAt` of the step it belongs to. When the host moves on, every old status stops counting, so nobody has to reset anything.
- `people.online` is kept up to date with `onDisconnect`. People who are away are dimmed and don't block **Next step**.
- Moods come from timestamps on each device: annoyed at 5, frustrated at 9 and meltdown at 13 minutes on a step, or 2, 4 and 6 minutes with an unanswered hand up. A claimed hand calms them down. Being behind 60% of the room adds one level. See `src/room.ts`.
- `meta.startsAt` and `state.lobby` hold a scheduled room in its lobby. Without `steps`, the room keeps going until the host presses **End workshop**.
- `database.rules.json` lets only the host and co-hosts change the step, size and log. Participants can only write their own person, status and seat, and only take an empty seat.

## Code map

| File | What it does |
| --- | --- |
| `src/characters.ts` | The 10 original characters and their shared SVG rig |
| `src/room.ts` | Data model, Firebase reads and writes, mood levels |
| `src/views/home.ts` | Join by code, or create a room with steps |
| `src/views/host.ts` | Classroom, teacher's desk controls, help queue, step log |
| `src/views/participant.ts` | The participant phone |
| `src/style.css` | All styles and character animations |

## Ideas for next

- A mentor role that only sees the help queue and can claim hands
- A projector view: just the classroom and a large QR code
- Google sign-in for hosts, so rooms follow them across devices
- An end-of-workshop report: which steps were slow, skipped or needed the most help
- Sounds for hands raised and everyone going green
