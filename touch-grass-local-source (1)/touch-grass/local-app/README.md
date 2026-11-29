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

The timer, recognition model, study history, and journal run on the device. The app asks you to confirm an uncertain photo category and marks species guesses as possible matches. The journal is private to this installation. Copy or back up the app’s data before clearing it if you want to keep your photos and study history.

## Source layout

- `local-app/ui` contains the study workflow, offline classifier, and journal.
- `local-app/desktop` is the Electron desktop launcher.
- `native` is the Android Studio project. Open that folder in Android Studio and build the `app` module with Android SDK 35 and JDK 17 or later. Keep the adjacent `local-app` folder because the Android build bundles its shared UI and model assets.

The classifier uses TinyCLIP and ONNX Runtime Web. Model, runtime, icon, and font notices are bundled with the app.
