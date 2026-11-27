# Open questions and calculator assumptions

The supplied key map and test expectations define the app. Use the [version 5.8.0 guide](https://education.ti.com/-/media/2E06C849CD564304AD353029EAFEEC92) to resolve cases the specification leaves open.

## M1

- **What is the initial entry style?** M1 uses Classic entry, which the device supports. M2 adds the MODE switch and MathPrint templates. In Classic, separate powers evaluate left to right.
- **When does Normal formatting use an exponent?** The version 5.8.0 guide specifies scientific notation below .001 for nonzero values as well as results that need more than ten integer digits (p. 23).
- **What does CLEAR do at the empty prompt?** It clears the displayed transcript. ENTRY still recalls past submissions. At a prompt with input, CLEAR clears the line first (pp. 10–14).
- **What happens when a variable is used before assignment?** The M1 default is zero for a real variable, pending a direct OS 5.8 check on a freshly reset device. Stored values and Ans keep their full decimal precision.
- **What happens when you turn OFF in a menu?** M1 resumes at the home screen on ON, with the unfinished entry and cursor preserved. Modifier state is transient, including after reload and backup restore.
- **Which shortcut menu keys work in M1?** The keypad includes F1–F5. Their menus arrive with the corresponding math, graph, matrix, and program features because the OS only enables some in specific contexts (pp. 13–14).

## M2

- **How does a second power enter in MathPrint?** Entering 2^3^2 straight through nests the second power and gives 512. Pressing right-arrow to leave the exponent before the second power gives 64. Keep the Classic test at 64.

## M4

- **Which precision reference should invNorm use?** The standard normal .975 quantile is about 1.95996398454 and displays as 1.959963985. The [published calculator example](https://education.ti.com/seniornspiredcurriculum/aus-nz/-/media/ti/files/aus-nz/downloads/pdf/tibookvol_3.pdf) shows 1.959963986, which is incorrect at the requested precision. Compare against high-precision reference values.
