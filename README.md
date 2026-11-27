# Graphing Calc 84

Graphing Calc 84 is an offline calculator PWA for phones. M3 adds function, parametric, polar, and sequence graphing to the Classic and MathPrint calculator, MODE settings, and MEM backup and restore.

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

## M2 keypad shortcuts

- **MODE → ↑** opens the Classic and MathPrint row. Choose a value with the arrows, press **ENTER** to apply it, and press **2nd → MODE** to return home.
- **ALPHA → Y=** opens FRAC. In a MathPrint fraction, use **↓** to move from the numerator to the denominator and **→** to leave the template.
- **2nd → MATH** opens TEST and LOGIC. Use **2nd → APPS** for scalar angle conversions.
- In MathPrint, pressing **^** within an exponent creates a nested exponent. Press **→** at the end of the exponent to return to the main expression.
- Deferred keys and menu items show **NOT YET AVAILABLE – coming in M#** with the planned milestone.
- MathPrint is the default on upgrade unless the saved data establishes that you chose Classic. Selecting Classic in MODE and pressing **ENTER** records that choice for future reloads, backups, and upgrades.

## Home history

Keep history after CLEAR is ON by default in MODE. Press CLEAR on a blank line to hide prior calculations. Press ↑ to browse the last 100 input/answer pairs and ENTER to paste a selection. The history is saved offline, included in backups, and cleared by RAM reset. OFF follows the device's history actions, including CLEAR deleting a highlighted pair and list answers staying in history. Empty-line CLEAR still hides the screen in both settings.

## M3 graphing shortcuts

- Use **Y=** to enter an equation and **GRAPH** to plot it. In the Y= editor, move left to the **=** column and press **ENTER** to toggle the curve. The first column opens the style and color settings.
- **WINDOW** edits the visible ranges and sampling step. **ZOOM** opens the presets. Press **→** there for the previous window, saved window, and zoom factors. **2nd → ZOOM** opens FORMAT for axes, grid, labels, and sequence axes.
- Press **TRACE** and use the arrows to follow a curve. You can also enter a coordinate and press **ENTER**. **2nd → TRACE** opens CALC for value, zero, minimum, maximum, intersection, derivative, or integral. Follow the prompts and confirm each point with **ENTER**.
- **2nd → WINDOW** opens TBLSET. Choose automatic values or Ask, then press **ENTER** to apply each choice. **2nd → GRAPH** opens the table.
- **MODE → Graph** switches to **FUNC**, **PAR**, **POL**, or **SEQ**. Each mode saves its own equations and window. Press **X,T,θ,n** for that mode's input variable.

The ZoomStat menu reports `ERR:INVALID DIM` until M4 supplies STAT PLOT data. Graph and table state are included when you export a backup.
