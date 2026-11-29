# Graphing Calc 84

Graphing Calc 84 is an offline calculator PWA for phones. It supports Classic and MathPrint, four graphing modes, lists and statistics, matrices, Numeric Solver, and MEM backup and restore.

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

## Screen theme

**MODE → Screen theme** offers **MODERN** and **CLASSIC LCD**. Choose a theme with the arrows and press **ENTER** to apply it. The setting is saved offline and included in MEM backups. Older saves start with Modern. The app bundles Inter under the [SIL Open Font License](public/fonts/Inter-OFL.txt).

## M12 faster input

- Tap the active Home input line to open the phone keyboard. Type or paste expressions such as `x^2-5x+6`, `sqrt(16)`, or `2pi`. Use the keyboard or keypad **ENTER** to calculate. On a syntax error, choose **2:Goto** to return to the bad spot.
- Hold a key with a blue 2nd label for half a second to use that function. **MODE → Long-press for 2nd** is on by default. It is saved offline and included in backups.

## M13 touch graphing

- On a 2D graph, pinch to zoom and drag with two fingers to pan. Double-tap to restore the previous window. Tap near a curve to show the closest point and its coordinates.
- In **FUNC** mode, graphing an equation with an unstored coefficient, such as **AX²**, shows a slider below the graph. Choose a coefficient in the dropdown and tap **Range** to edit its minimum, maximum, step, or value. Moving a slider stores the coefficient in calculator memory.
- To graph an implicit equation or inequality, include **Y** in the relation in **Y=**. For example, enter **X²+Y²=25** or **Y>2X+1**. The TEST menu at **2nd → MATH** contains the comparison operators. Dashed boundaries indicate strict inequalities.

## M3 graphing shortcuts

- Use **Y=** to enter an equation and **GRAPH** to plot it. In the Y= editor, move left to the **=** column and press **ENTER** to toggle the curve. The first column opens the style and color settings.
- **WINDOW** edits the visible ranges and sampling step. **ZOOM** opens the presets. Press **→** there for the previous window, saved window, and zoom factors. **2nd → ZOOM** opens FORMAT for axes, grid, labels, and sequence axes.
- Press **TRACE** and use the arrows to follow a curve. You can also enter a coordinate and press **ENTER**. **2nd → TRACE** opens CALC for value, zero, minimum, maximum, intersection, derivative, or integral. Follow the prompts and confirm each point with **ENTER**.
- **2nd → WINDOW** opens TBLSET. Choose automatic values or Ask, then press **ENTER** to apply each choice. **2nd → GRAPH** opens the table.
- **MODE → Graph** switches to **FUNC**, **PAR**, **POL**, or **SEQ**. Each mode saves its own equations and window. Press **X,T,θ,n** for that mode's input variable.

Graph and table state are included when you export a backup.

## M4 statistics shortcuts

- **STAT → 1** edits lists. Type values and press **ENTER** after each one. Move right to the next list. To create a named list, move to the empty column at the right and type its name.
- **2nd → Y= → 1** opens Plot1. Press **ENTER** on the On/Off row to turn it on. Choose the plot type and lists, then press **ZOOM → 9 (ZoomStat)** to fit the data. Press **TRACE** and use the arrows to inspect points or bins.
- **STAT → →** opens CALC for summaries and regressions. For a linear regression, choose **4:LinReg(ax+b)**, verify the lists, and select **Calculate**. Choose a Y variable in **Store RegEQ** to graph the line. Residuals appear in **2nd → STAT → NAMES** as `∟RESID`.
- Press **STAT** and move right twice for **TESTS**. Use **Data** for stored lists or **Stats** for sample summaries where offered.
- **2nd → STAT** opens LIST NAMES, OPS, and MATH. **2nd → VARS** opens distribution commands and the DRAW tab for shaded probabilities.

Backups and RAM reset cover lists, STAT PLOT settings, and saved statistics screens.

## M5 matrices and Solver

- Press **2nd → x⁻¹ (MATRIX)**. **NAMES** inserts `[A]`–`[J]`. Move right to **MATH** for determinant, transpose, row operations, REF, and RREF. In **EDIT**, choose a matrix, enter its row and column counts, then use the arrows or **ENTER** to move between cells.
- Press **ALPHA → ZOOM (F3)** in MathPrint for quick matrix entry. Set the dimensions, press **ENTER**, and enter the cells. Press **→** from the last cell to finish inserting the matrix into the expression.
- Use **List►Matr(L1,L2,[A])** to store lists as columns. Use **Matr►List([A],L3,L4)** to extract the columns into lists or **Matr►List([A],2,L3)** to extract only column 2. Both conversions appear in **MATRX → MATH** and **LIST → OPS**.
- Put the observed counts in `[A]` for the χ² test of independence. Open **STAT → TESTS → C:χ²-Test** and choose **Calculate**. The expected counts go into `[B]` by default. You can select other names from **MATRX → NAMES**. Saved χ² forms can still use the list workflow.
- Open **MATH → Numeric Solver** or press **ALPHA → ENTER** from Home. Enter `E1` and `E2` in MathPrint, or an expression equal to zero in Classic. Highlight the variable to solve, optionally adjust its guess and bounds, then press **ALPHA → ENTER**. The solution is stored in that variable and the residual is shown.

Schema 7 preserves matrix contents, the active editor, and Solver entries and results in backups and offline restarts.

## M6 programs and CATALOG

- Press **PRGM**, select **NEW**, and enter a name. **ENTER** starts a new program line. Press **PRGM** while editing for control, I/O, and color commands. Press **2nd → PRGM** for program drawing commands or **ALPHA → GRAPH** for editor tools.
- To run a program, leave the editor with **2nd → MODE**, choose its name in **PRGM → EXEC**, then press **ENTER**. If a program pauses, press **ENTER** to continue. Press **ON** to interrupt. On a program error, **2:Goto** opens the source at the error.
- Press **2nd → 0** for CATALOG. Press a letter key to jump to its section or **θ** to jump to symbols. Use the arrows to browse and **ENTER** to insert the selection. Commands scheduled for M7 show the milestone notice.

Schema 8 includes programs, strings, the program editor, and suspended execution in backups and offline restarts.

## M7 program files

Open **2nd → + (MEM) → Import .8xp** to pick a program from Files or Downloads. Open **MEM → Export .8xp**, select a saved program, and press **ENTER** to download it. Both work offline. The app checks the file before importing and lists the source lines of unsupported tokens. Use **PRGM → EDIT** to rename an existing program before importing another under the same name.

## M7 menus and graphing

- **VARS** opens window, zoom, graph database, picture, statistics, table, and string variables. Move right for **Y-VARS** and **COLOR**. **APPS** opens finance calculations and TVM variables.
- **2nd → PRGM** opens **DRAW**, **POINTS**, and **STO**. Select a drawing command, enter its arguments, and execute it. In **Pen**, press **ENTER** to toggle drawing, move with the arrows, and press **CLEAR** to leave.
- **2nd → APPS** opens **ANGLE**. Enter seconds with **ALPHA → +**, the quotation-mark key. **►DMS** displays a decimal degree value as degrees, minutes, and seconds.
- In **CATALOG**, press **+** to view arguments and **ENTER** to paste. **Archive** keeps the chosen variables through a RAM reset. Device-link, external-library, and flash compaction commands remain unavailable in the web app.

Plots draw a first pass before filling in the full sample grid. Keyboard and touch users can continue navigating during that refinement.

## M8 symbolic calculations

- In **MODE**, set **CAS** to **ON**, press **ENTER**, then press **2nd → MODE** to return home. Wait for **Loading CAS…** to disappear. Undefined variables stay symbolic and stored values are substituted. The default **OFF** keeps the original TI-84 calculation behavior.
- With CAS on, **APPS** opens **ALGEBRA**, **CALC**, and **OTHER**. The same commands are available in **2nd → 0 (CATALOG)**. For example, select **solve(** and enter `X²−5X+6=0,X)` to get `x=2 or x=3`.
- **MODE → Exact/Approx** controls the result. **AUTO** keeps exact inputs exact and follows decimal inputs with an approximation. **EXACT** preserves fractions and radicals. **APPROX** gives a decimal when possible. Append **►Approx** or use **exact(** to override the mode for one expression.
- Press **ON** to cancel a calculation. Unfinished calculations stop after ten seconds. Mode settings, symbolic definitions, and home history are included in **MEM → Backup** and cleared by **RAM reset**.

The service worker caches Giac WebAssembly during the first online load. The app runs Giac in a separate worker when you turn CAS on. **MEM → About** shows credits. The [Giac source and packaging notes](public/cas/SOURCES.txt) identify the release and checksums, and [LICENSE](LICENSE) contains GPL-3.0.

## M9 calculus

Turn **CAS** on and open **APPS → CALC**. You can also insert these commands from **CATALOG**.

- Use `d(X³,X)` for a derivative, `∫(2X,X)` for an antiderivative, or `∫(X²,X,0,3)` for a definite integral. **MODE → Show +C** controls the default constant on new antiderivatives. An explicit third argument supplies the constant, as in `∫(2X,X,5)`.
- In `limit(1/X,X,0,1)`, a positive fourth argument approaches from the right and a negative one approaches from the left. Omit it for a two-sided limit. **CALC → 0** inserts `∞`.
- Use `taylor(e^X,X,3)` for the cubic Taylor polynomial centered at zero. Add a fourth argument for a different center. Use `Σ(X²,X,1,3)` to sum the first three squares.
- For `deSolve(Y′=Y,X,Y)`, insert each prime with **CALC → 9**. Insert `and` from **2nd → MATH → LOGIC** to join an initial condition such as `Y(0)=2`. A second-order equation can include `Y(0)` and `Y′(0)` conditions.

## M10 engineering tools

Turn **CAS** on and press **APPS**. The engineering commands are also in **CATALOG**.

- **BASE** inserts `0h`, `0b`, `►Hex`, `►Bin`, `►Dec`, and the bitwise operators. Use the ALPHA keys for hex digits A–F. **MODE → Word size** selects 8, 16, 32, or 64 bits. The default is 32 bits. A negative shift or rotation count moves right. Omit the count to move right once.
- **ENG → ►Polar** converts a result to magnitude and phase, such as `5∠53.13010235°` in Degree mode. **ENG → par(** combines two or more parallel resistances.
- **UNITS** inserts prefixed units and `►`. For `5_ft►_m`, type `5`, choose `_ft`, choose `►Unit`, then choose `_m` and press **ENTER**. Compound targets use arithmetic keys, as in `_m/_s²`. For temperatures, use **ENG → tmpCnv(** for a value or **ΔtmpCnv(** for a difference.
- **CONST** inserts the eight physical constants with their SI units. For example, `_c` is the speed of light and `_q` is the elementary charge. The vacuum permittivity and permeability entries use the 2022 CODATA values. [BIPM SI definitions](https://www.bipm.org/en/measurement-units/) · [NIST CODATA table](https://physics.nist.gov/cuu/pdf/all.pdf)

## M11 3D graphing and landscape

- Choose **MODE → Graph → 3D**. Open **Y=** to enter `z1`–`z9` as functions of `X` and `Y`. Use **X,T,θ,n** for `X` and **ALPHA → 1** for `Y`.
- **WINDOW** sets the x, y, and z bounds and the grid. The default is 20 × 20 cells. Open **GRAPH**, then drag or use the arrows to rotate and pinch or press **+** and **−** to zoom.
- **ZOOM → ZoomFit** fits the displayed surface heights to the Z window. The X/Y bounds and camera stay in place.
- **2nd → ZOOM (FORMAT)** switches between shaded and wireframe surfaces. Press **TRACE** to start in the middle of the grid and use the arrows to move one cell at a time. Press **TRACE** again to select the next enabled surface.
- In landscape, the screen moves to the left and all keys fit into two groups on the right. Rotating preserves the open menu, current input, and graph. The 3D equations, window, camera, and trace are included in backups and restored offline.

## M14 circuit and engineering tools

Press **APPS**, then tap **ENGINEERING**. Choose a numbered tool with the keypad. Tap any field to type or paste, then tap **Calculate** or press **ENTER**. Engineering works with CAS off and after an offline reopen. Drafts and results are included in MEM backups.

- **Ohm’s law & power** solves from any two of voltage, current, resistance, and power. **Voltage divider** uses the top and bottom resistors. **RC / RL time constants** gives τ and 5τ in seconds. Enter values in the units shown by the fields.
- **Resistor color codes** converts between resistance with tolerance and four- or five-band colors.
- **Laplace / Fourier** runs forward and inverse symbolic transforms in Giac. Open **Giac conventions** for the one-sided Laplace definition and the angular-frequency Fourier normalization. [Giac Fourier convention](https://www-fourier.univ-grenoble-alpes.fr/~parisse/giac/doc/en/cascmd_en/cascmd_en715.html)
- **Boolean logic** simplifies expressions of up to six variables and shows every truth-table row. Use `not`, `and`, `xor`, and `or`.
- **IEEE 754 viewer** shows the sign, exponent, and mantissa bits and the hex encoding of a decimal in single or double precision.

## M15 Python

Press **APPS → PYTHON**, choose **New**, and name the script. Type or paste Python into the editor, then press **Run**. Try `print(2**10)` or import `math` and try `print(math.sqrt(16))`. The **Output** screen shows printed text and errors with line numbers. Press **Stop** to end a running script.

When a script calls `input()`, type in **Reply** on the output screen and press **Send** or **Enter**. You can also expand **Input for input()** before running and enter replies one per line. Use pre-entered replies in browsers without WebAssembly JavaScript Promise Integration. Scripts, pre-entered replies, and the last output per script are stored locally and included in MEM backups.

Pyodide runs in a separate worker when you open Python or run a script. The first online app load caches the Python runtime for offline use. The bundled standard library includes `math` and `random`. [Pyodide source and licenses](public/python/SOURCES.txt)

## M16 formulas and saved sessions

- Press **APPS → FORMULAS** and select a category and formula. Fill in the known values, choose units, leave the unknown blank, and press **Solve**. For final velocity, enter 0 m/s, 9.8 m/s², and 2 s to get 19.6 m/s.
- Press **2nd → + (MEM) → Sessions** and choose **Save current history**. Select a saved session to reopen it on Home, rename it, or delete it. Reopening restores the history, current entry, cursor, and Ans from that session. The rest of calculator memory stays as it was.
- The active formula draft and named sessions are available offline and included in MEM backups.

## M17 sharing and Modern Light

- In **MODE → Screen theme**, choose **MODERN LIGHT** for a light display and matching keypad. **MODERN** and **CLASSIC LCD** remain available. The theme is saved locally and in MEM backups.
- Press **2nd → + (MEM) → Share**, or hold the calculator display, to preview a PNG. Choose **Screen**, **Calculation**, or **Graph**, then tap **Share PNG**. If the browser cannot share PNG files, tap **Download PNG**. Image generation and downloads work offline.
