# Touch Grass

Touch Grass is a local study timer and nature journal for Android and computers. Set a duration between 1 and 300 minutes and optionally name your subject. When the session finishes, take a photo of the suggested nature subject. A matching photo completes your break, adds a biology card to the journal, and updates your study history.

## Android

Download and open `touch-grass-android.apk` from your phone. This prototype supports Android 9 and later with an up-to-date Android System WebView. Android may ask you to allow app installation from the browser or file manager that opened the APK. After installation, launch **Touch Grass** from your home screen.

Allow notifications if you want break reminders when the app is in the background. Android may delay background reminders under battery-saving settings. The app restores the correct timer or break when you return to it.

## Computer

1. Install [Node.js](https://nodejs.org/) 22 or later if needed.
2. Extract the ZIP and open the `touch-grass/local-app` folder.
3. Open `Start-Windows.cmd` on Windows, `Start-macOS.command` on macOS, or run `./Start-Linux.sh` on Linux. You can also open a terminal in the same folder and run the commands below.

```bash
npm ci
npm start
```

The first setup downloads Electron. After setup, open the launcher again or run `npm start` to use the app offline. Keep the app open or minimised to receive computer notifications. Use a webcam or choose a local photo file.

## Local data

The timer and recognition model always run on the device. Without signing in, study history and the journal stay on this installation. Signing in to the hosted service syncs them to your account. The app asks you to confirm an uncertain photo category and marks species guesses as possible matches. Copy or back up local app data before clearing it if you want to keep an offline copy.

## Hosted account, Gemini, and Tiger Data

The optional hosted service adds Auth0 sign-in, a Tiger Data (PostgreSQL) account backup, an opt-in Gemini photo check, and Sprig's ElevenLabs quest narration. The desktop and Android app continue to work offline; the connected experience is served by the API in a web browser. Users choose **Ask Gemini too** before taking or selecting a photo. That photo is sent to this API and Google Gemini; the local TinyCLIP check still runs as well.

1. Create a Tiger Data PostgreSQL service and copy its connection URL. The URL must use TLS (`sslmode=require`).
2. In Auth0, create a Single Page Application and an API. Set the API identifier to the value you use for `AUTH0_AUDIENCE`. Add `http://localhost:3000/` and your HTTPS production URL (including its path) to Allowed Callback and Logout URLs; add each origin without a trailing slash to Allowed Web Origins.
3. From `local-app`, create `api/.env` from the example only if it does not already exist. In PowerShell, run `if (-not (Test-Path .\api\.env)) { Copy-Item .\api\.env.example .\api\.env }`. Fill in `DATABASE_URL`, `AUTH0_DOMAIN` (the tenant host only), `AUTH0_AUDIENCE`, and `AUTH0_CLIENT_ID`. Set `GEMINI_API_KEY` from Google AI Studio to enable Gemini; leave it empty to disable Gemini. Add your real `ELEVENLABS_API_KEY` to enable Sprig's voice; leave it empty to disable voice.
4. After setting the credentials, install and start the API with Node.js 22 or later, from `local-app`:

```powershell
cd .\api
npm install
npm start
```

Open `http://localhost:3000` and sign in. When ElevenLabs is configured, **Hear Sprig** appears on the nature quest after a study session. Only the quest narration text is sent to ElevenLabs when you press the button; photos and account data are not included. On startup, the API creates its tables from `api/schema.sql`. Deploy the API and UI together behind HTTPS for production. API keys and the database URL stay in the API environment; never put them in the browser app. `.env.example` intentionally contains no working-looking fake API key.

Authenticated study history and journal entries are scoped to the Auth0 user ID. Journal photos are stored in the user's Tiger Data database record. Gemini is rate-limited and called only after the user opts in for that photo. As with any cloud setup, configure database backups and Google's data handling for your deployment.

## Source layout

- `local-app/ui` contains the study workflow, offline classifier, and journal.
- `local-app/desktop` is the Electron desktop launcher.
- `local-app/api` contains the authenticated API, Gemini integration, and PostgreSQL schema.
- `native` is the Android Studio project. Open that folder in Android Studio and build the `app` module with Android SDK 35 and JDK 17 or later. Keep the adjacent `local-app` folder because the Android build bundles its shared UI and model assets.

The classifier uses TinyCLIP and ONNX Runtime Web. Model, runtime, icon, and font notices are bundled with the app.
