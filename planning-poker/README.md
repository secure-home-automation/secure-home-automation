# Planning Poker

A small real-time planning poker app for our Scrum team's sprint planning.

- Sign in with Google. Only the 5 team accounts listed in the Firestore rules can get in.
- Cards: 1, 2, 3, 5, 8, 13, **?** (not sure / need more info) and **☕** (need a break).
- Only the Scrum Master (the facilitator email in the rules) can start rounds, reveal, re-vote and save estimates;
  everyone else just votes. This is enforced by the Firestore rules too.
- Votes stay hidden until the Scrum Master presses **Reveal cards**. Before that, others only see *that* you voted.
  This is enforced by the Firestore security rules, not just the UI, so nobody can peek with dev tools.
- After the reveal: average, nearest card, range, agreement, who should explain (lowest and highest), and a
  vote distribution. **Re-vote** starts a fresh round on the same story.
- **Save to history** records the final estimate; **CSV** downloads every estimated story (useful for sprint docs).
- Several rooms: add `?room=name` to the URL (default room is `team`).

Static site (HTML, CSS, JS, no build step) hosted on GitHub Pages; Firebase Authentication (Google) and
Cloud Firestore provide login and real-time sync, on Firebase's free Spark plan.
`vendor/firebase.js` is the Firebase JS SDK 13.5.1 bundled with esbuild.

## One-time setup (Scrum Master, about 10 minutes)

1. **Create the Firebase project.** Go to <https://console.firebase.google.com>, *Create a project*
   (e.g. `sha-planning-poker`). Google Analytics is not needed.
2. **Add a web app.** Project overview > *Web* (`</>`) > nickname `planning-poker` > *Register app*
   (no Firebase Hosting). Copy the `firebaseConfig` values into [`firebase-config.js`](firebase-config.js).
   These values are not secrets; the security rules protect the data.
3. **Turn on Google sign-in.** Build > Authentication > *Get started* > Sign-in method > *Google* > Enable > Save.
4. **Allow the GitHub Pages domain.** Authentication > Settings > *Authorized domains* > Add domain:
   `secure-home-automation.github.io`.
5. **Create the database.** Build > Firestore Database > *Create database* > Standard edition, location
   `asia-south1 (Mumbai)` > *Start in production mode*.
6. **Paste the rules.** Firestore > Rules: paste [`firestore.rules`](firestore.rules), replace the five
   `memberN@gmail.com` placeholders with the team's real Google emails and `scrum.master@gmail.com` with the
   Scrum Master's (lower case), then *Publish*.
   Keep the real emails only in the console, since this repository may be public.
7. **Turn on GitHub Pages.** Repository > Settings > Pages > Build and deployment > Source: **GitHub Actions**.
   GitHub Pages needs the repository to be public on the free plan.
   The workflow [`.github/workflows/pages.yml`](../.github/workflows/pages.yml) deploys this folder on every
   push to `main` that touches it (or run it by hand from the Actions tab).

The site is then at <https://secure-home-automation.github.io/secure-home-automation/>.

## Changing the team

Edit the email list in `isTeam()` (and the facilitator email in `isScrumMaster()` to hand over facilitation) in
Firebase console > Firestore > Rules and publish. Nothing in the app needs to change; the new facilitator just
signs in again.

## Run locally

Any static server works, e.g. `python -m http.server 8000` inside this folder, then open
<http://localhost:8000>. `localhost` is an authorized domain in Firebase by default.

## Data model (Firestore)

| Path | Contents | Who can read |
|---|---|---|
| `rooms/{room}` | `story`, `round`, `revealed` | team |
| `rooms/{room}/participants/{uid}` | name, photo, `votedRound`, `lastSeen` | team |
| `rooms/{room}/votes/{uid}` | `value`, `round` | owner only, everyone after reveal |
| `rooms/{room}/history/{id}` | story, final estimate, average, votes | team |
