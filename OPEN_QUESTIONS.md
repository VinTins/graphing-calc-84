# Open questions and calculator assumptions

The supplied key map and test expectations define the app. Use the [version 5.8.0 guide](https://education.ti.com/-/media/2E06C849CD564304AD353029EAFEEC92) to resolve cases the specification leaves open.

## M1

- **What is the initial entry style?** MathPrint is the device default (p. 10) and is the default for new installs and unconfigured older saves. Schema 3 records explicit choices from MODE. Schema 2 saved the entry value alone. A schema 2 Classic save with MathPrint templates in its input or history establishes a switch to Classic. An older Classic save without that evidence switches to MathPrint. In Classic, separate powers evaluate left to right.
- **When does Normal formatting use an exponent?** The version 5.8.0 guide specifies scientific notation below .001 for nonzero values as well as results that need more than ten integer digits (p. 23).
- **What does CLEAR do at the empty prompt?** It hides the transcript and leaves history available through ↑. At a prompt with input, CLEAR clears the line first. OFF follows the device’s rules for deleting highlighted entry/answer pairs and for pasting list answers. ON retains pairs through CLEAR and permits pasting list answers as expressions. The app keeps 100 calculation pairs and the separate 50-entry ENTRY history. [Device history guide](https://education.ti.com/html/eguides/graphing/84plusce/en/content/eg_gsguide/m_keyboard_basics/kb_scroll_history.HTML)
- **What happens when a variable is used before assignment?** The M1 default is zero for a real variable, pending a direct OS 5.8 check on a freshly reset device. Stored values and Ans keep their full decimal precision.
- **What happens when you turn OFF in a menu?** M1 resumes at the home screen on ON, with the unfinished entry and cursor preserved. Modifier state is transient, including after reload and backup restore.
- **Which shortcut menu keys work in M1?** The keypad includes F1–F5. M2 opens FRAC, FUNC, MTRX, and YVAR in their applicable home contexts. F5 becomes available in later graph and program contexts (pp. 13–14).

## M2

- **How does a second power enter in MathPrint?** Entering 2^3^2 straight through nests the second power and gives 512. Pressing right-arrow to leave the exponent before the second power gives 64. Keep the Classic test at 64.

- **Which errors apply to an imaginary result in Real mode?** A negative real square root reports ERR:NONREAL ANS. An explicit imaginary input can still produce complex output (p. 25). [Real-mode error example](https://education.ti.com/en/customer-support/knowledge-base/ti-83-84-plus-family/troubleshooting-messages-unexpected-results/36476)
- **Which localization options appear?** The device only lists installed language packs (p. 28). This clean-room build includes English.
- **Which random stream and numeric algorithms does OS 5.8 use?** The precise random sequence and solver internals are unverified. M2 uses an independent seedable generator and decimal numerical methods. Test the numerical commands against reference values and tolerances. Fixed results near discontinuities and the random sequence may differ from the device.
- **When do graph and statistics MODE options take effect?** Their selections persist now. Plot settings take effect in M3, and the full statistics settings take effect in M4. PROB uses the wizard setting in M2.
- **What can menu references evaluate yet?** MTRX and YVAR show their names and give a milestone notice when a deferred item is selected. Matrix objects arrive in M5, and Y equations arrive in M3. F5 starts with the graphing context in M3.
- **Which ANGLE operations are supported in M2?** Scalar DMS and angle and coordinate conversions are available. Stored list integration follows the milestones for lists and remaining ANGLE support.

- **When should keys without a named milestone get a notice?** Use M7 for the remaining standalone APPS, LINK, and RCL keys. This is an assignment for the app’s roadmap. Program DRAW follows the program milestone, and the home-screen DRAW menu follows M7.

## M3

- **Which pixel dimensions do ZDecimal, ZSquare, and ZInteger use?** Use the app's visible plot area, including split-screen layouts. ZDecimal uses a 0.1-unit step and ZInteger uses a 1-unit step. The resulting bounds depend on the display dimensions. [Graphing window and pixel reference](https://education.ti.com/en/activities/ti-codes/84/10-minutes)
- **What does ZoomStat do without active plot data?** It shows ERR:INVALID DIM. With data, M4 fits the bounds to all enabled STAT PLOTs.
- **How closely do graph calculations match the hardware?** Use the documented prompts and clean-room decimal numerical methods. The final digits and sampling near narrow peaks or discontinuities can differ from the hardware. Automated tests cover reference functions and the touch-key flows. Exact OS 5.8 behavior at numerical edge cases remains unverified. [CALC prompts](https://education.ti.com/en/customer-support/knowledge-base/ti-83-84-plus-family/product-usage/34516)
- **What happens when TRACE reaches the edge?** Function graphs pan horizontally, and ENTER without a typed value centers the window on the current point. Use half the visible X range for each automatic pan. [Trace and quick zoom](https://education.ti.com/en/us/-/media/Files/Download%20Center/Guidebooks/graphing/84c/Guidebook/TI-84Plus_C_Guidebook_EN.pdf)

## M4

- **Which precision reference should invNorm use?** The standard normal .975 quantile is about 1.95996398454 and displays as 1.959963985. The [published calculator example](https://education.ti.com/seniornspiredcurriculum/aus-nz/-/media/ti/files/aus-nz/downloads/pdf/tibookvol_3.pdf) shows 1.959963986, which is incorrect at the requested precision. Compare against high-precision reference values.
- **How should ZoomStat size mixed plots?** Fit the enabled data with 5% padding for scatter and normal probability. Keep the Y window for box plots alone. Histogram bin widths follow the documented Sturges rule, with the last bin including the maximum. Exact OS 5.8 padding and mixed-plot tuning remain unverified. [ZoomStat reference](https://education.ti.com/html/eguides/graphing/84PlusCE/EN/content/eg_84ref/m_appxa/aa_appxa_z.HTML) · [Histogram bin widths](https://education.ti.com/en/customer-support/knowledge-base/ti-83-84-plus-family/product-usage/12015)
- **How should normal probability plots place the ranks?** Use the sorted data and the Blom plotting positions `(i−.375)/(n+.25)`. Exact OS 5.8 plotting positions remain unverified.
- **How should the χ² independence test accept a table before M5?** M4 used a list of counts in row order with numeric row and column fields. M5 defaults to matrices and keeps the list option for saved or manually selected list inputs.
- **Which nonlinear fit and tail algorithms should the app use?** Use decimal least squares for regressions, an iterative fit for Logistic and SinReg, and guard digits for distribution tails and inverse functions. Round their outputs to calculator precision. Iterative results can differ in the final digits, especially for sparse data and unstable fits.
- **How are points fit on the phone layout?** Move the cursor with the arrows and press ENTER to place a point. Manual-Fit uses two points. QuickPlot starts with linear regression selected, CLEAR fits the chosen model, and the graph uses app styling.

## M5

- **What sizes and types should matrices accept?** MATRX EDIT accepts real matrices from 1 × 1 through 99 × 99. Quick MathPrint entry uses 1–6 rows and columns with a 2 × 2 default. A quick matrix is edited in a grid before insertion. [Matrix editor and shortcut](https://education.ti.com/en/us/-/media/Files/Download%20Center/Guidebooks/graphing/84c/Guidebook/TI-84Plus_C_Guidebook_EN.pdf)
- **How are list and matrix columns assigned?** List►Matr fills columns in order and pads shorter lists with zero. Matr►List accepts a series of destination lists or a one-based column number and one destination. Both commands display Done and retain Ans. [List and matrix conversions](https://education.ti.com/~/media/4E620E7E1565499CA7B59B7932E8A74E)
- **What if both χ² fields use the same matrix?** Show ERR:DUPLICATE to protect the observed counts. Use `[A]` and `[B]` as the defaults. Schema 7 also upgrades unfinished M4 list-based forms. [Observed and expected counts](https://education.ti.com/en/customer-support/knowledge-base/ti-83-84-plus-family/product-usage/34872)
- **Which root does Solver return?** Start with the stored value or the supplied guess and search inside the supplied bounds. The app uses local iteration and bracketed search with decimal arithmetic. The exact root chosen in ambiguous cases and the last digits may differ from OS 5.8. ALPHA → ENTER opens Solver from Home as an app shortcut and solves on the variable screen. [Numeric Solver workflow](https://education.ti.com/en/customer-support/knowledge-base/ti-83-84-plus-family/product-usage/34591)
