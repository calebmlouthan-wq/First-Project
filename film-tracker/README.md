# Film Tracker

A web app anyone can install (Android, iPhone, computer). Each person signs in with Google, connects their Gmail, and sees every AMC movie they've seen: posters, theatre, auditorium, seat, showtime, rating, and how much A-List saved them. Each person's data is private to them.

- `public/`: the app (plain HTML/JS, no build step)
  - `app.js`: screens, stats, filters
  - `backend.js`: Google sign-in, database, Gmail, posters
  - `parse.js`: reads AMC emails (same file as `../amc-log/parse.js`)
- `firestore.rules`: each person can reach only `users/<their id>/`.
- `test/e2e.js`: full test with a fake backend.

## One-time setup (about 30 minutes)

You need a Google account and a free TMDB account. Everything below is free at this size.

### 1. Firebase project (hosting, sign-in, database)
1. Go to https://console.firebase.google.com → **Add project** → name it `film-tracker`. Turn off Google Analytics if asked.
2. **Build → Authentication → Get started → Google → Enable**, then pick your support email and **Save**.
3. **Build → Firestore Database → Create database** → production mode → pick a location near you.
4. **Project settings (gear) → Your apps → Web (`</>`)**. Name it `Film Tracker` and tick **Firebase Hosting**. Copy the `firebaseConfig` values (`apiKey`, `authDomain`, `projectId`, `appId`) into `public/config.js`.

### 2. Gmail access (Google Cloud console, same project)
1. Open https://console.cloud.google.com and pick the `film-tracker` project.
2. **APIs & Services → Library → Gmail API → Enable**.
3. **APIs & Services → OAuth consent screen** (may be called **Google Auth Platform**):
   - User type **External**, app name **Film Tracker**, your email.
   - **Data access / Scopes → Add** `https://www.googleapis.com/auth/gmail.readonly`.
   - **Audience → Test users → Add users**: the Gmail address of each person who will use it, up to 100.
4. **APIs & Services → Credentials →** open **Web client (auto created by Google Service)**.
   - Copy its **Client ID** into `googleClientId` in `public/config.js`.
   - Under **Authorized JavaScript origins**, make sure `https://<project-id>.web.app` and `https://<project-id>.firebaseapp.com` are listed. Add `http://localhost:5000` if you want to test on your own computer.

### 3. Posters (TMDB)
1. Sign up at https://www.themoviedb.org/signup, then go to **Settings → API → Request an API key** (pick personal use).
2. Copy the **API Read Access Token** (the long one) into `tmdbToken` in `public/config.js`.

### 4. Put it online
On a computer with Node.js:
```bash
npm install -g firebase-tools
```
```bash
firebase login
```
```bash
cd film-tracker && firebase use --add
```
(pick your project)
```bash
firebase deploy
```
It prints your app's address, e.g. `https://film-tracker-xxxx.web.app`. Send that link to people.

## Using it
- **Android:** open the link in Chrome, then tap **Install app** (on the page or in Chrome's ⋮ menu). Film Tracker appears on the home screen with its ticket icon.
- **iPhone:** in Safari, tap **Share → Add to Home Screen**.
- First time: **Sign in with Google**, then **Connect Gmail**. After that, press **Refresh** after each movie to pull in new emails. Movies, stars, notes and settings sync to every device.
- No Gmail, or a different email? **Add a movie** lets you paste an AMC email or type it in.

## Limits to know
- **Up to 100 Gmail users** while the app is in Google's *testing* mode, and each one must be added as a test user. Going public needs Google's verification for Gmail access, including a paid yearly security assessment.
- **Gmail sign-in expires:** in testing mode Google asks people to approve Gmail again about once a week.
- **Refresh only on demand:** new movies show up when the person presses Refresh. Gmail is never read in the background.
- **TMDB token is public:** it's visible in the page. If it's ever abused, create a new one, or move TMDB calls behind a Firebase Function.

## Updates
Every push that changes `film-tracker/` on the `claude/dazzling-ramanujan-rd2zeg` branch deploys itself (`.github/workflows/film-tracker-deploy.yml`). No commands needed.

## Test
```bash
cd film-tracker/public && python3 -m http.server 8766
```
In another terminal:
```bash
cd film-tracker && node test/e2e.js
```
