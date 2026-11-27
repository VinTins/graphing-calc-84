# Graphing Calc 84

Graphing Calc 84 is an offline calculator PWA for phones. M1 includes the touch keypad, Classic home editor, basic arithmetic, variable storage, entry recall, and MEM backup and restore.

## Run locally

Use Node.js 24 and npm.

    npm ci
    npm test
    npm run dev

For a production preview with the service worker, run:

    npm run build
    npm run preview

Open the project URL printed by Vite. Let the browser install the service worker on the first online visit. Disable networking, reopen the page, and check that the keypad works and the prior entry returns. The service worker caches the entire app. When an update is ready, the app offers a tap-to-reload banner and saves your work before reloading.

To run the browser tests, install Chromium once and run the browser suite:

    npx playwright install chromium
    npm run test:browser

## Deploy to GitHub Pages

1. Push this project to the main branch of your public GitHub repository. The deployment uses the repository name for the Vite base path.
2. In the repository, open **Settings → Pages** and choose **GitHub Actions** as the source.
3. In **Actions**, run **Deploy GitHub Pages** or push to main. The workflow installs dependencies, tests, builds, and publishes dist. The deployment job shows the live Pages URL.

## Install on your phone

- **iPhone.** Open the Pages URL in Safari. Tap **Share → Add to Home Screen → Add**, then open the new icon.
- **Android.** Open the Pages URL in Chrome. Tap **⋮ → Install app** and follow the prompt.

Open the app once online before using it in airplane mode. To move your data to another phone, press **2nd → + (MEM) → Backup**, save the JSON file, then choose **Restore** on the new phone. Restore validates the whole backup and upgrades supported older formats. If the file is invalid or unsupported, the app shows an error and keeps your current data. **RAM reset** asks you to confirm before clearing calculator state.
