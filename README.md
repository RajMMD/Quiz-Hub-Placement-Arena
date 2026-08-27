# Quiz Hub – Full React Frontend (Local JSON-style Storage)

## Run
```bash
npm install
npm run dev
```

## Included fixes
- 20-minute quiz timer for Aptitude / Logical / Verbal / AMCAT quiz batches.
- Automatic submission when quiz timer reaches 00:00.
- 30-minute coding practice timer.
- Each answered question is recorded locally with user, test, question number, answer, time and coding language/code.
- Completed test attempts are recorded locally.
- Progress and points persist after refresh.
- Login options: Email + Password, Google, Facebook, LinkedIn (frontend demo buttons).
- Coding language selector: Java, C, C++.
- Existing topic-wise quizzes, AMCAT, AI Quiz, Progress, Leaderboard, Profile and Admin remain included.
- Admin has **Export JSON** to download all locally stored Quiz Hub data as `quiz-hub-local-data.json`.

## Important local-storage limitation
This build intentionally has **no backend**. A browser React app cannot silently write/modify an arbitrary `.json` file inside the project folder. Therefore runtime data is stored in the browser's `localStorage` as JSON and can be exported to a real `.json` file from Admin → Export JSON.

If you later want the JSON file on disk to update automatically after every answer/test, we can add a tiny local Node/Express API (or another local service) without changing the UI.

## Real social login / real code execution
Google/Facebook/LinkedIn buttons are frontend demo login options until OAuth credentials and a server-side auth flow are configured. Real C/C++/Java compilation also requires a secure execution service; this frontend does not execute arbitrary code in the browser.
