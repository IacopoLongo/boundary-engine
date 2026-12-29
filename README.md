# Boundary Engine

Designed by Iacopo P. Longo and coded with Codex through OpenAI’s ChatGPT for Academic Researchers program.

## Launch

From the research workspace root, start the local server with Node.js 18 or later.

```sh
cd Nonautonomous_bounded_noise_2_0/boundary-engine
node server.js
```

Open [the local app](http://127.0.0.1:8780/) and keep the server running while using the library. Press Ctrl-C in the server terminal to stop it. If the port is occupied, run `node server.js 8781` and open the address it prints. On this Mac, the Node runtime in Visual Studio Code can launch the server when `node` is unavailable.

```sh
ELECTRON_RUN_AS_NODE=1 '/Applications/Visual Studio Code.app/Contents/MacOS/Code' server.js
```

You can open [index.html](index.html) directly for the preset plots. Use the served app to save and open custom systems. Run `node checks.js` from the engine directory for the numerical, formula and 3D checks. The Visual Studio Code runtime can run the same script.

```sh
ELECTRON_RUN_AS_NODE=1 '/Applications/Visual Studio Code.app/Contents/MacOS/Code' checks.js
```

Run `node browser-checks.js` for the end-to-end checks with headless Chrome. You can use the Visual Studio Code runtime with `browser-checks.js` in place of `checks.js`. Set `CHROME_BIN` if Chrome is installed at a different path. The browser check starts loopback servers with a temporary library and verifies live edits, keyboard slider control, rotation, 2D and 3D plotting, and saving and reopening across a server restart.

## Share the engine for debugging

GitHub Pages is a good fit for a public plot-debugging link. The browser runs the numerical solver, worker, 2D and 3D views, and display controls. For debugging **Add system**, a collaborator can download the repository, open a terminal in its root and run `node server.js` with Node.js 18 or later. Each collaborator’s server saves definitions on their own computer. [GitHub Pages overview](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)

1. On GitHub.com, create a **public** repository named `boundary-engine`. Public repositories support Pages on GitHub Free. [Creating a Pages site](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site)
2. Publish the contents of the local `boundary-engine` directory with `index.html` at the repository root. Include the top-level HTML, CSS, JS and JSON files, the README, the license, `.nojekyll` and `.github/`. In macOS Finder, **⌘⇧.** shows dotfiles. Keep the local `systems/` folder outside the commit. [Uploading files](https://docs.github.com/en/repositories/working-with-files/managing-files/adding-a-file-to-a-repository)
3. Open **Settings → Pages** in the repository. Under **Build and deployment**, choose **Deploy from a branch**, select `main` and `/(root)`, then **Save**. The included empty `.nojekyll` file lets Pages serve the assets directly. [Publishing source](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site), [static-file publishing](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site)
4. Once deployment finishes, use **Settings → Pages → Visit site**. Share that address with testers, usually `https://YOUR-USERNAME.github.io/boundary-engine/`. To reproduce a plotting issue, include the model, direction, noise, time or interval, history and display settings with the link. Later commits to the publishing branch update the same URL. [Viewing the published site](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site)

### Connect VS Code for subsequent updates

The website upload works without local Git. To push fixes from VS Code on a Mac, check `git --version` in Terminal. If Apple’s Git reports a pending Xcode license, open Xcode and review the license prompt, then retry. Once Git works, copy the HTTPS URL under **Code** in the GitHub repository. Press **⌘⇧P** in VS Code, choose **Git: Clone**, paste the URL, choose a local destination, and open the clone. Make subsequent shareable edits in that working copy. In **Source Control**, stage the changed engine files, enter a commit message, choose **Commit**, then **Sync Changes** or **Push**. On the first authenticated operation, follow VS Code’s GitHub sign-in prompt in the browser and return to the editor. VS Code includes the Git support needed for this workflow. [VS Code’s GitHub guide](https://code.visualstudio.com/docs/sourcecontrol/github)

## Live plots

Use **Equations** to show the drift in a translucent box on the 2D or 3D plot. The box starts in the upper-left corner when opened or when the model changes. Drag anywhere on the box to move it, or focus it and use the arrow keys. Select **×** to close the box and **Equations** to reopen it. The equations use prime notation in native MathML. On narrow screens the matrix entries appear on separate lines. The constant linear matrix updates as you edit its entries. Open **Graphics** to change the colors of the sets in the current view or turn the grid off. Inner and outer boundaries of the same set share a color. Each visible 3D surface has its own **Surface opacity** slider, including separate sliders for an annulus. Opacity starts at 33.5% and is remembered for that surface during the session. A value of 0% hides its fill. Contours separated by a gap in the 3D mesh receive separate sliders.

**Show deterministic sets** and **Show boundary lines** sit above the plot. The deterministic switch starts enabled and controls the dark equilibrium markers and reference curves. Graphics controls redraw the existing solution. The homogeneous linear models show the origin. The radial model shows the origin and positive-radius zeros of the noise-free radial drift, including equilibrium circles when ω = 0. For numerically initialized driven models, the displayed zero-noise reference is the deterministic ensemble at observation time after the stated finite history. Its convergence to an invariant family is a separate question.

The engine opens in **3D** with **Time-varying linear system**, the model from Example 4.13 of the paper. The preset starts with $\rho=1$ and a 10-unit history. Select **2D** to see a single section and use the A, B and C buttons to select the three published observation times. Parameter edits redraw the plot automatically. Linear solves use a short debounce. The noise slider uses a logarithmic scale. The adjacent number field accepts exact values and synchronizes with the slider. In the 2D radial view, **Pin current** keeps a dashed outline on the same spatial scale as the next parameter choice.

Open **Integration and diagnostics** in the System column to see the history, observation time or 3D interval and resolution, and solver diagnostics. In **3D**, drag the plot or focus it and use the arrow keys to rotate. Use **+**, **−** and **Reset zoom** beneath the plot to resize the existing view in either dimension. The manuscript interval defaults to $[-20,20]$. **Time resolution** selects an odd count from 9 to 101, with 59 by default, giving $\Delta t=40/58\approx0.69$ on that interval. Every count includes both endpoints and the midpoint. The displayed spacing $\Delta t=(t_{\rm end}-t_{\rm start})/(N-1)$ sets the observation-time mesh. Each section uses its own RK4 and quadrature time steps, reported separately in the diagnostics.

The linear mesh joins every third point from each 150-normal ring. For time-independent systems, two identical endpoint rings specify the constant geometry and the resolution slider is disabled. **Show boundary lines** adds section outlines and lines along the surface. It starts off. **Show deterministic sets** controls the zero-noise reference separately. The spatial axes use equal scales and the time axis is scaled to the display interval. On the served page, a resolution change cancels the previous worker calculation and starts the latest one after a short debounce. Direct HTML access checks for cancellation between sections. The initial and reset camera show time increasing from left to right with a slight rise. Dragging or using the arrow keys redraws the existing mesh. At 9, 59, and 101 sections, the two endpoints and the midpoint agreed with the corresponding 2D reference samples to within $10^{-13}$ in the numerical checks.

## Nonlinear model catalogue

The dropdown contains five autonomous and eight nonautonomous nonlinear models. **Dynamics to display** selects the forward inflation, the time-reversed inflation, or both. Dark marks show the corresponding zero-noise reference at the same physical time. The default catalogue noise is $\rho=0.1$. Observation time opens at zero for each driven model. Try the following sections.

| Model | Forward reference | Time-reversed reference or limitation |
|---|---|---|
| Van der Pol | Attracting limit cycle in Liénard coordinates | Repelling focus at the origin |
| Generalized Van der Pol with a tanh ramp | Large- and small-cycle fronts when both initial cycles are resolved | A front around the origin and a separate band around the intermediate repelling cycle when its seed is available |
| FitzHugh–Nagumo | Attracting limit cycle of the cubic voltage and linear recovery equations | Repelling focus at the origin |
| Duffing double well | Separate fronts from $(-1,0)$ and $(1,0)$, each with its own colour | The origin is a saddle |
| Lotka–Volterra competition with unit immigration | Stable positive coexistence equilibrium, with $x=y=(1+\sqrt{6.6})/2.8$ | No bounded reversed attracting target identified in the population domain |
| Stuart–Landau | Unit limit cycle | Repelling origin |
| Periodic Van der Pol, Duffing, FitzHugh–Nagumo | Cosine forcing in the displayed drift equations with amplitudes 0.5, 0.5 and 0.6 respectively | For the oscillators with a repelling focus, a deterministic backward response seeds a candidate whenever the integration resolves |
| Stuart–Landau with periodic or quasiperiodic growth | Radial response with $a(t)=1+0.5\cos t$ or $1+0.3\cos t+0.15\cos(\sqrt2\,t)$ | Repelling origin, with the reversed section computed from the future |
| Duffing with an isolated pulse | Both wells under the single drive $0.45\,\mathrm{sech}^2(t/3)$ | No identified bounded reversed target |
| Bautin normal form with a nonperiodic translation | Attracting outer cycle and coexisting attracting center | Repelling inner cycle with a certified reversed annulus whenever both strict barriers hold |

For a comparison with known radii, select **Stuart–Landau** and **Forward and time-reversed**. At $\rho=0.1$ the forward annulus lies between 0.94564927 and 1.04668053. The reversed disk around the origin has radius 0.10103126. These come from the large positive roots of $r(1-r^2)=+\rho,-\rho$ and the small positive root at $+\rho$. The strict threshold for the two positive roots at $+\rho$ is $2/(3\sqrt3)$. Above it, the forward inflation reaches the center and the reversed disk loses its outer barrier. The app marks floating-point comparisons close to tangency as unresolved.

For a nonperiodic example with a certificate, choose **Bautin normal form (nonperiodic translation)**. In the coordinates $z=x-c(t)$, the radial solver below applies with $\mu=0.3$ and $\omega=1$. At $\rho=0.1$, the moving reversed annulus has radii 0.55388431 and 0.76691910. The extra forward disk at the stable center uses the first decreasing-branch root of $g=-\rho$ when the negative minimum and the strict reversed barriers are resolved. At $t=-4$ and $t=4$ the centers differ horizontally by $2.4\tanh(1)$. Both views plot sections at the physical time shown on the axis.

### Finite-history boundary computation

The **Generalized Van der Pol (tanh ramp)** preset uses $x'=y$ and $y'=\mu(t)(1-x^2+0.114x^4-0.003x^6)y-x+0.1(y-x)$, with $\mu(t)=0.6-0.4(1+\tanh(0.01t))/2$. At preparation time $t-H-20$, a positive turning-point return ($x>0$, $y=0$, crossing downward) locates the attracting frozen cycles by a sign change from positive to negative return displacement. The large cycle uses a bracket $[5,6.6]$. The small cycle uses the bracket from $2.5$ to the computed displacement trough in $[2.5,4.6]$ when the trough lies below $-10^{-4}$. The integrator uses RK4 with steps at most 0.02 and resamples the cycles to 192 points. It evolves those seeds under the actual ramp for 20 time units before applying the noise history.

The reversed calculation keeps the origin front and uses a separate seed for the middle cycle. At physical time $t+H+20$ it freezes $\mu$ and looks for a sign change from negative to positive displacement, between the trough and $x=5$. The repelling frozen cycle found there is carried under the actual reversed drift for 20 time units. The inner and outer fronts then evolve with noise from physical time $t+H$ down to $t$. At $t=0$, $H=6$ and $\rho=0.1$, the positive $x$ extrema of the inner boundary, reference loop and outer boundary are approximately $3.85$, $4.22$ and $4.51$. The visualization estimates the finite-history inflation. An unavailable cycle seed leaves a gap in its surfaces and the origin calculation can still be displayed. In 3D, try an interval of $[-120,160]$ to see the range of the ramp.

For Van der Pol, Duffing, FitzHugh–Nagumo and Lotka–Volterra the display estimates the boundary of states reachable from the indicated seed under measurable controls $\|u\|_2\le\rho$ over $H$ time units (default 6). For a smooth front the Hamiltonian is $p\cdot f(t,x)+\rho\|p\|$. Its normal speed is $n\cdot f+\rho$ and its normalized characteristics satisfy the manuscript boundary system. The engine selects the forward and reversed deterministic seeds before propagating the noise. The seed counts appear in **Integration and diagnostics**. The resulting contours determine the displayed boundaries. Noise can change their number as a hole closes or fronts merge. Infinite-history convergence, minimality and invariance require additional evidence for these models. [Manuscript §3, eq:boundary-flow](../main2.1.tex), [project review](../Scientific_review.md), [level-set reachability background](https://its.berkeley.edu/publications/time-dependent-hamilton-jacobi-formulation-reachable-sets-continuous-dynamic-games)

Each step of length at most 0.2 transports the front by half a deterministic drift step, offsets it by a Euclidean disk of radius $\rho|\Delta t|$, then transports it for the remaining half. Drift transport uses RK4 with steps at most 0.04 and builds the time-dependent stage drift once for all vertices at that stage. A signed polygon-distance field on an adaptive grid of 112 cells across the padded front gives the offset contours by marching squares. For a curve seed the enclosed region dilates and its protected interior erodes at the noise substep. Their difference estimates the reachable band. Each Duffing well has an independent history and colour even if their reachable sets overlap. Grid spacing, polygon resampling and splitting affect the result. Small holes and narrow connections near a transition can be unresolved. Numerical oscillator cycle bands use $\rho\ge0.015$. The locally scaled reversed front can still be displayed by itself at smaller noise.

An unforced cycle is sampled at 192 phases after an 80-unit transient and a positive crossing of $y=0$. Driven oscillator loops and well seeds evolve for 20 deterministic time units before the noise history starts. The dark reference evolves with the same drift and zero noise to observation time $t$. For the reverse computation, drift transport runs from physical time $t+H$ down to $t$, and the noise offset still expands outward. The reverse oscillator seed starts at the origin another 24 time units into the future and evolves deterministically back to $t+H$. Escape from the numerical window $|x_i|<30$ gives an unresolved reversed front. A finite reversed response offers a candidate inflated repeller. It carries no general backward-invariance certificate.

The driven Stuart–Landau models use the scalar extrema $r'=(a(t)-r^2)r\pm\rho$, with a deterministic 24-unit warmup and RK4 steps at most 0.025. The lower front stops at zero if the hole closes. The reversed outer radius starts at zero and evolves with reversed drift and outward control.

The nonlinear 3D view forms a shaded surface by joining matched contours of successive sections. Each contour is resampled at 72 equally spaced arc lengths and oriented consistently. A cyclic shift minimizes the sum of squared distances between paired samples. The mesh matches contours within the same forward seed group or reversed front and at the same nesting depth. If several contours share a depth, a match requires unique overlap of their bounding boxes in both directions. Missing sections and unmatched contours leave gaps. These surfaces interpolate the computed sections. Near a merger or a closing hole, finer time sampling can improve the depiction.

At $\rho=0.1$ and $H=6$, refining the Van der Pol calculation to 192 cells and a maximum splitting step of 0.1 changed the outer and inner vertex sets by symmetric nearest-sample distances 0.01825 and 0.01568 in state coordinates. These are mesh comparisons. For Duffing at $\rho=0.001$, $H=4$, the maximum difference in 32 projected supports between the numerical right-well front and the independently integrated linearization was $0.00364\rho$. The checks also compare the quasiperiodic reverse radius with a separate 30,000-step future-to-present Euler integration. A remaining numerical question is how close the finite histories are to limiting sections near basin mergers. A next check is to repeat the two-well run with successively doubled histories at fixed spatial refinement.

### Background trapping estimates

The following inequalities hold for all measurable additive controls of Euclidean norm at most $\rho$. They apply uniformly in the initial time. Coercivity or componentwise comparison gives forward existence within the stated domains and entry into each bounding region in finite time, uniformly for bounded initial sets.

- **Van der Pol.** Set $z=y+\arctan x$, $V=(x^2+z^2)/2$, $W=A+\rho$, $B=5/2+W^2$, and $C=16+(9/2)\rho^2+W^2$. Young's inequality gives $V'\le C+Bx^2-x^4/9-z^2/[2(1+x^2)]$. Choose $X^2$ as the positive solution of $C+BX^2-X^4/9=-1$ and $Z^2=2(1+X^2)(C+9B^2/4+1)$. For $|x|\ge X$ the quartic part is at most $-1$. For $|x|\le X$ and $|z|\ge Z$ the last term gives $V'\le-1$. The bounding sublevel has $\sqrt{2V}\le\sqrt{X^2+Z^2}+1$. This bound is conservative.
- **Duffing.** Set $z=y+x/2$ and $V=z^2/2+(x^2-1)^2/4$. The control terms are bounded using $\rho|x|^3\le x^4/4+27\rho^4/4$ and $|z|(|x|/4+A+3\rho/2)\le z^2/4+x^2/8+2(A+3\rho/2)^2$. Completing the square in $x^2$ gives $V'+V/2\le K=27\rho^4/4+\rho^2/2+2(A+3\rho/2)^2+53/32$. The bounding level is $V=2K+1$.
- **FitzHugh–Nagumo.** With $r^2=x^2+y^2$, $\frac{d}{dt}(r^2/2)\le 27/16-r^2/2+(A+\rho)r$. The bounding radius exceeds the positive root of this quadratic bound by $0.1$.
- **Stuart–Landau.** Radial drift is bounded above by $(1+A-r^2)r+\rho$. At and above $R=\sqrt{2+A}+\sqrt[3]{\rho}$ this is strictly negative. In particular $R(R^2-1-A)>\rho$.
- **Lotka–Volterra.** For $\rho\le1$, coordinate drift is nonnegative on either zero population face. In the nonnegative quadrant each coordinate $u$ satisfies $u'\le1+\rho+u-u^2$. This is strictly negative for $u\ge M=1+\sqrt{1+\rho}$, giving the square $[0,M]^2$. For $\rho>1$ an allowed negative control can take a population below zero at a zero face, so the app reports the domain restriction.

These estimates serve as independent dissipativity checks. The browser plots the attractor-centered sections described above. The numerical checks retain the inward-margin tests and the Lotka–Volterra threshold. The served browser check covers all thirteen presets, the three display directions, time changes, noise edits, and 3D sections.

## Custom system library

Choose **Add system** and enter a name and a formula for each derivative. For example, enter `-2*x1 + x2/3` for the first derivative and `-x1 - 2*x2` for the second. Expressions support variables `x1`, `x2`, and `t`, constants `pi` and `e`, decimal or scientific-notation literals, parentheses, and the operators `+ - * / ^`. The MATLAB-style operators `.* ./ .^` have the same scalar meanings. Write multiplication explicitly and omit assignment statements. Supported one-argument function names are `sin`, `cos`, `tan`, `asin`, `acos`, `atan`, `sinh`, `cosh`, `tanh`, `exp`, `log`, `sqrt`, and `abs`. The parser treats these formulas as data.

**Save system** creates `systems/<id>/definition.json` under this directory. The generated ID is unique to the saved definition. Use **Open** on an entry to load it into the plot view. The library reads the files again after page reloads and server restarts. A formula pair recognized as homogeneous constant linear with rational coefficients uses exact trace and determinant signs and the existing boundary solver. The parser recognizes sums of state variables multiplied or divided by rational scalar expressions. Other valid formulas can be saved and reopened with certification unavailable. Formula validation covers the input grammar and static arithmetic checks. Global domain of definition and well-posedness remain separate mathematical questions for a general saved drift.

### Shared library

In the hosted app or the local server, choose **Check for sharing**. Eligible entries have drift $f(x)=Ax$ with a constant rational $2\times2$ matrix. The engine verifies $\operatorname{tr} A<0$ and $\det A>0$ with exact arithmetic, which implies exponential stability. For every fixed $\rho>0$, the bounded-noise inclusion has the compact attracting invariant set given by the integral in §4, Theorem 4.2 (label `thm:exist-attractor`). The shared catalogue compares the four exact rational entries of $A$ in the displayed coordinates. Renaming a system or rewriting an equivalent expression produces the same match. Arbitrary nonlinear or time-dependent custom systems require a separate dissipativity and invariance certificate.

If the check finds a new system, **Submit on GitHub (public issue)** opens a prefilled issue. Review the name and formulas before posting. The GitHub workflow repeats the certificate and duplicate checks on the issue data. For an eligible system, it opens a pull request changing only the shared catalogue. After a maintainer merges it, the GitHub Pages build publishes the updated catalogue. Readers can use **Open** under **Shared systems** to plot an accepted entry.

To enable the workflow, keep **Issues** and **Actions** on and select **Allow GitHub Actions to create and approve pull requests** under **Settings → Actions → General → Workflow permissions**. The workflow creates proposals for review. A maintainer merges them. If two catalogue changes conflict, resolve the catalogue by keeping both certified entries and refresh it before approving. [GitHub Actions settings](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository#preventing-github-actions-from-creating-or-approving-pull-requests)

## v0 · Linear inclusion

For $x'\in L(t)x+\rho\overline B_1(0)$ with $\rho>0$, write $P(u)=\Psi(t,t-u)$. The spatial part of the linear normal graph at a unit terminal normal $n$ is

$$
x_t(n)=\rho\int_0^\infty P(u)\,
\frac{P(u)^\top n}{\|P(u)^\top n\|_2}\,du .
$$

Indeed $P(u)^\top n$ is the terminal adjoint at time $t-u$. Maximizing the terminal linear functional over the pointwise control ball gives the displayed control. This yields a unique support point for each $n$. If two directions exposed the same point, a control attaining it would maximize both functionals almost everywhere. Invertibility of $P(u)$ would make the two normalized maximizers distinct. The compact body is full-dimensional, strictly convex and has a $C^1$ boundary in each fiber.

Splitting the infinite integral at any initial time gives set-valued invariance. If $\|\Psi(t,s)\|_2\le K e^{-\gamma(t-s)}$, the two-sided Hausdorff distance from the reachable image of a compact $K_0$ to $A_t$ is at most $K e^{-\gamma(t-s)}(\sup_{x\in K_0}\|x\|+\rho K/\gamma)$ by sharing the control on $[s,t]$. This gives forward and pullback attraction. For two uniformly bounded invariant families the same reasoning, or the contraction estimate on Hausdorff distance between their images, gives uniqueness within that class. In the lift, matching initial normals preserves the normal trajectory and makes the spatial separation evolve homogeneously. The scope is the canonical attracting normal graph described in §4 and Theorems 4.2, 4.10 and 4.12(iii), with the boundedness and uniqueness qualifications in the project notes. [Manuscript](../main2.1.tex), [project notes](../PROJECT.md), [scientific review](../Scientific_review.md)

### Stability and exclusion

- **Constant matrix.** Negative trace and positive determinant are necessary and sufficient for a real planar matrix to be Hurwitz. These signs use exact arithmetic on the entered decimals. With $m=\operatorname{tr}(L)/2$, $B=L-mI$, and $\gamma=-\max\operatorname{Re}\sigma(L)$, the identity $B^2=(m^2-\det L)I$ gives $\|e^{uL}\|_2\le(1+\|B\|_F u)e^{-\gamma u}$. The app integrates this bound over the omitted history.
- **Nonnegative real part.** If $w$ is a real left eigenvector with eigenvalue $\lambda\ge0$, the width generated by all controls in that direction is $2\rho\|w\|\int_0^H e^{\lambda u}du$. For a nonreal eigenvalue $a+ib$ with $a\ge0$, use $p=\operatorname{Re}w$ as the real projection. Its time-dependent functional is $\operatorname{Re}(e^{(a+ib)u}w)$ and has norm bounded below by a positive constant times $e^{au}$, since the real and imaginary parts of $w$ are independent. The full control disk realizes the extrema in each case. The width diverges over longer intervals from any single initial point. Fixing the start and sending the end forward excludes a compact forward-invariant set. Fixing the target time and sending the start to the past excludes an entire invariant family with nonempty compact fibers, even when its sizes may vary with time.
- **Example 4.13.** Uniformly in $t$, each off-diagonal entry has absolute value at most $1+\pi/2$. The diagonal entries have upper bounds $-20+5\pi$ and $-10$. Thus the infinity logarithmic norm is at most $-\gamma$ for $\gamma=19-11\pi/2\simeq1.72124$. The Euclidean transition bound is $\sqrt2 e^{-\gamma u}$. The estimate holds on all real times and for time translates of this coefficient. The UI accepts this single time-dependent matrix.

### Quadrature and checks

The app starts at $P(0)=I$, integrates $P'(u)=P(u)L(t-u)$ by RK4 and uses composite Simpson quadrature over $[0,H]$. It connects 150 equally spaced **terminal normals** in cyclic order. The canvas uses equal spatial scales. For exact arithmetic the finite-history body consists of responses initialized at zero at $t-H$, and the exact boundary is the infinite-history limit. The displayed omitted-tail bound applies in Euclidean distance both to the same-normal support point and to the Hausdorff distance of the two convex bodies before sampling. The step-halving difference measures integration and quadrature sensitivity at the sampled normals. The polyline adds angular sampling error.

The finer grid is accepted when the maximum Euclidean step-halving difference is at most $2\times10^{-6}$ of the largest sampled radius, with up to 32,768 time steps. This is a refinement criterion. History is capped at 1,000 and the observation time at $|t|\le10^6$. The integration and tail-bound evaluation use double precision. Very long histories and very large coefficient scales can exceed the work budget. A large omitted-tail bound indicates that the finite-history section may be a coarse approximation.

The check below reproduces the red boundary sections in Example 4.13, Figure 1 (label `fig:attractor`), from the published matrix at $\rho=1$, with $H=10$ and 150 normals. The reference refinement uses the same $H$ and normals throughout. The omitted-tail bound for all three is $2.7506\times10^{-8}$. The manuscript archive supplies rendered plots of the red sections and the separate 500-trajectory cloud. The pointwise comparison is between time grids for the recomputed red curves.

| Fig. 1 section | $t$ | Support point at $n=(1,0)$ | Max difference, $h=.005$ vs. $.0025$ | Max difference, UI $h=.00125$ vs. $.000625$ |
|---|---:|---:|---:|---:|
| A | −20 | $(0.03215981,-0.00245173)$ | $2.907\times10^{-7}$ | $1.062\times10^{-9}$ |
| B | 0 | $(0.05081148,0.02062547)$ | $7.882\times10^{-8}$ | $2.942\times10^{-10}$ |
| C | 20 | $(0.11220350,-0.00450434)$ | $7.198\times10^{-8}$ | $2.688\times10^{-10}$ |

Additional checks use the exact finite-history radius $\rho(1-e^{-aH})/a$ of $L=-aI$ ($a=1.7$, $\rho=.6$, $H=10$, maximum error $3.993\times10^{-9}$), the analytical vertical-normal support point of $L=[-1,3;0,-2]$ ($\rho=1$, $H=16$, finer-grid difference $1.477\times10^{-9}$), and unstable and marginal spectra, including imaginary eigenvalues. The test script also checks exact trace/determinant decisions near cancellation and the integration-budget status.

## v1 · Radial normal form

The drift is $f(x)=[\mu-(\|x\|^2-1)^2]x+\omega Jx$, with $J$ the counterclockwise quarter-turn. At $r>0$ the radial component of the control ranges over $[-\rho,\rho]$. Thus

$$
r'\in[g(r)-\rho,\,g(r)+\rho],\qquad
g(r)=r[\mu-(r^2-1)^2].
$$

**Outer disk.** The app chooses the largest root $R$ of $g(R)=-\rho$. This exists for every $\rho>0$, since $g(0)=0$ and $g(r)\to-\infty$. Even the full outward control gives $r'\le0$ at $R$. For $r>R$, $g(r)+\rho<0$, so scalar comparison gives uniform convergence in distance to the disk from every bounded set of starting points.

**Annulus.** A positive inner radius must satisfy $g(r)\ge\rho$ to oppose the full inward control. When the radial maximum reaches that threshold, the app uses the largest root $r_-$ of $g(r_-)=\rho$ and plots $[r_-,R]$ in radius. At both endpoints scalar comparison forbids outward crossing of the annulus. If the maximum strictly exceeds $\rho$, $g(r)-\rho>0$ just below $r_-$, so the annulus locally attracts in distance, uniformly on bounded compact subsets of a sufficiently small neighborhood. At a tangent inner root, a full inward control can take nearby points on the hole side farther inward. If the maximum is below $\rho$, there is no positive inner barrier for a concentric annulus and the outer disk still applies.

For set-valued **equality invariance** of each reported region, choose the radial feedback with scalar drift $q(r)=g(r)-\operatorname{clip}(g(r),-\rho,\rho)$, combined with the given angular drift. It uses admissible controls and has fixed radii at each barrier. This is a locally Lipschitz planar field, including at the origin where the selected radial velocity is zero nearby. Its solutions supply prehistories in the same compact region for every point and every finite elapsed time. The attraction claims use distance of trajectories to the region, a one-sided conclusion.

The circles also give explicit solutions of the normalized boundary system (manuscript §3, `eq:boundary-flow`). On the outer circle choose $n=e_r$ and on the inner circle $n=-e_r$. The control $\rho n$ cancels the radial drift. The radial part of $D f(x)^\top n$ is parallel to $n$ and disappears upon projection to the tangent of the unit circle, leaving $n'=\omega Jn$. The lifted circles therefore rotate with the spatial orbit. These facts follow from the explicit drift and scalar comparison. The proof of general backward invariance in Proposition 3.5 and Theorem 3.7(i) needs repair. The review gives a counterexample to forward invariance under the hypotheses of Proposition 3.6 and Theorem 3.7(ii). The plotted regions carry no general minimality claim. [Manuscript](../main2.1.tex), [scientific review](../Scientific_review.md)

For root selection, the stationary radii follow from $g'(r)=\mu-1+6r^2-5r^4$. The algorithm compares the local maximum to the two barrier levels using exact decimal sign tests. On the appropriate descending branch, bisection evaluates the polynomial with exact decimal signs and stops when the bracket is within $5\times10^{-14}$ relative width or has adjacent machine endpoints. At a tangency it uses the stationary radius directly. The radial UI supports $|\mu|,|\omega|\le10^6$ and $10^{-10}\le\rho\le10^6$. If a near-tangent extremum prevents reliable bracketing at plotting precision, the app reports insufficient evidence for the numerical radii.

| Radial check ($\omega=1$) | $\mu$ | $\rho$ | Outcome |
|---|---:|---:|---|
| Annulus | .6 | .2 | $r_-=1.291185840$, $R=1.365282544$ |
| Disk only | .1 | .2 | $\max g=0.100610087<\rho$, $R=1.229824903$ |

The checks evaluate the barrier equalities to $10^{-11}$ and test the adjacent comparison signs. They also cover exact inner and outer tangencies, near-threshold branch changes, nonpositive $\mu$, and independence from $\omega$.

### Deterministic repeller and reversed-time annulus

For $0<\mu<1$ and zero noise, the inner root is $r_u=\sqrt{1-\sqrt\mu}$. The radial linearization gives $g'(r_u)=4r_u^2\sqrt\mu>0$. With $\omega\ne0$ this is a radially repelling limit cycle. With $\omega=0$ it is a radially repelling circle of equilibria. This certificate depends on the deterministic drift, independently of the noise budget.

Time reversal about $t_*$ replaces the drift with $-f(t_*-s,x)$ at reversed time $s$. The additive ball is symmetric, so the control set is unchanged. For the autonomous preset this gives radial drift $-g$ and angular rate $-\omega$. When $0<\mu<1$, the local minimum and maximum occur at positive radii with squares $(3-\sqrt{4+5\mu})/5$ and $(3+\sqrt{4+5\mu})/5$, respectively. The app certifies the reversed annulus when the minimum of $g$ there is strictly below $-\rho$ and the maximum is strictly above $+\rho$. It uses exact decimal sign comparisons at the extrema and bisects the intervening increasing branch for $g(r_-)=-\rho$ and $g(r_+)=+\rho$, with the same bracket tolerance as the forward solver.

At the reversed inner radius, the minimum radial velocity is $-g(r_-)-\rho=0$. At the reversed outer radius, the maximum radial velocity is $-g(r_+)+\rho=0$. Just below and above the respective barriers those extremal velocities are strictly positive and strictly negative, so comparison gives local attraction in reversed time for all admissible controls. The clipped-drift feedback above, applied to $-g$, supplies prehistories in the same compact annulus and gives equality invariance. At exact tangencies the app reports a degenerate case and omits the strict attraction claim. With the original drift, the saturated outward-from-the-annulus radial velocities are $-2\rho$ at its inner radius and $+2\rho$ at its outer radius.

For the normalized boundary system of $-f$, let $e(\theta)=(\cos\theta,\sin\theta)$ and set

$$
x(s)=r_\pm e(\theta_0-\omega s),\qquad
n(s)=\pm e(\theta_0-\omega s),
$$

using the outward normal $-e$ at the inner circle and $+e$ at the outer circle. Then $\rho n$ cancels the reversed radial drift. Projection in the normal equation removes the radial Jacobian term and leaves $n'=-\omega Jn$. The full set of angles gives the same two radii at each time. **Show reversed boundary** displays both circles or their time extrusions on the same spatial scale as the forward geometry. The time axis uses $t$ for the forward surfaces and $s$ for the reversed surfaces. The curves are computed from this circular solution of manuscript §3, `eq:boundary-flow`. The certificates here use the explicit radial preset. [Manuscript](../main2.1.tex)

The **Reversed annulus preset** sets $(\mu,\rho,\omega)=(0.3,0.1,1)$, yielding $r_u=0.6725157563$, $g'(r_u)=0.9908902300$, and reversed radii $0.5538843074$ and $0.7669190961$. The numerical checks verify the two barrier equalities to $10^{-12}$, the adjacent radial comparison signs, and the spatial and normal equations at angular rate $-1$ using centered differences. At $\rho=0.3$ the same deterministic repeller persists and the noise exceeds the reversed barrier margin. At $(\mu,\rho)=(0.64453125,0.05859375)$ the lower barrier is exactly tangent at $r=0.25$ and the app reports the degenerate case.

Radial plots update directly as the noise slider moves. **Show reversed boundary** stays selected across noise or tangency thresholds. The explanation identifies the limiting barrier, and both blue boundaries return automatically as soon as the strict inequalities hold again. The served browser checks exercise the certified range and threshold crossings in both plot dimensions.

## Status messages

**Certified** gives the model-specific existence and invariance claims with the displayed numerical approximation. **No compact invariance** is the constant linear exclusion above. **Unsupported input**, **Numerical failure**, and **Insufficient evidence** distinguish the implemented domain, integration failures, and unresolved numerical certification. **Invalid input** identifies malformed parameters.
