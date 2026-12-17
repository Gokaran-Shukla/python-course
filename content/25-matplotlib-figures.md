---
title: Publication-Quality Figures with Matplotlib
part: Part V · Scientific Python in Practice
focus: ★★★ Core focus
time: 8 h
summary: The Figure/Axes object model and why to prefer the object-oriented API; line, scatter, error-bar and histogram plots; multi-panel layouts with shared axes; journal-ready styling (sizes in inches, fonts, LaTeX-style math, units); colour maps done right; images, contours and heat maps; annotations, insets, twin and log axes; exporting vector figures; and a reproducible figure workflow.
---

A figure is often the only part of a paper that people read closely. Matplotlib gives you control over every pixel. This module shows how to use that control to make figures that are **clear, honest and reproducible**. Every example renders in your browser: press **▶ Run**.

## 25.1 The object model: Figure, Axes, Artists

- A **Figure** is the whole canvas.
- An **Axes** is one plot area with its own x and y axes. A figure can hold many.
- Everything drawn (lines, text, ticks, patches) is an **Artist** owned by an Axes or the Figure.

Use the **object-oriented API**: `fig, ax = plt.subplots()`, then call methods on `ax`. The `plt.plot` state machine is fine for quick looks, but becomes confusing with several panels.

```python
import numpy as np
import matplotlib.pyplot as plt

x = np.linspace(0, 4 * np.pi, 400)
fig, ax = plt.subplots(figsize=(5, 3))
ax.plot(x, np.sin(x), label=r"$\sin x$")
ax.plot(x, np.exp(-x / 6) * np.cos(x), "--", label=r"$e^{-x/6}\cos x$")
ax.set(xlabel=r"$x$ (rad)", ylabel="amplitude", title="Damped oscillation", xlim=(0, 4 * np.pi))
ax.axhline(0, color="0.6", lw=0.8)
ax.legend(frameon=False)
fig.tight_layout()
print(type(fig).__name__, type(ax).__name__, len(ax.lines), "lines")
```

:::quiz single
Why prefer `fig, ax = plt.subplots()` with `ax.plot(...)` over plain `plt.plot(...)`?
- [ ] `ax.plot` draws faster
- [x] You hold explicit references to each figure and axes, so multi-panel figures and functions that draw into a given axes stay unambiguous
- [ ] `plt.plot` cannot draw lines
- [ ] Only `ax.plot` supports labels
> The pyplot state machine always draws into the "current" axes, which is easy to lose track of in larger scripts.
:::

## 25.2 The essential plot types

```python
import numpy as np
import matplotlib.pyplot as plt

rng = np.random.default_rng(0)
T = np.linspace(50, 500, 10)
M = 1 / (1 + np.exp((T - 300) / 40)) + rng.normal(0, 0.02, T.size)
err = 0.03 + 0.02 * rng.random(T.size)
samples = rng.normal(2.1, 0.3, 500)

fig, axs = plt.subplots(1, 3, figsize=(10, 3), constrained_layout=True)
axs[0].errorbar(T, M, yerr=err, fmt="o", capsize=3, ms=4, label="measured")
axs[0].plot(T, 1 / (1 + np.exp((T - 300) / 40)), "-", label="model")
axs[0].set(xlabel="Temperature (K)", ylabel="M / M$_0$", title="(a) Magnetisation")
axs[0].legend(frameon=False)
axs[1].scatter(rng.random(80), rng.random(80), c=rng.random(80), s=40 * rng.random(80) + 5, cmap="viridis")
axs[1].set(title="(b) Scatter: colour + size encode data")
axs[2].hist(samples, bins=30, density=True, alpha=0.7)
axs[2].axvline(samples.mean(), color="k", ls="--")
axs[2].set(xlabel="Band gap (eV)", ylabel="density", title="(c) Distribution")
print([ax.get_title() for ax in axs])
```

| Plot | Method | When |
|---|---|---|
| line | `ax.plot` | continuous functions, time series |
| scatter | `ax.scatter` | point clouds, with colour/size as extra dimensions |
| error bars | `ax.errorbar` / `ax.fill_between` | measurements with uncertainty |
| histogram | `ax.hist` | distributions |
| bar | `ax.bar` / `ax.barh` | categories |
| image | `ax.imshow` / `ax.pcolormesh` | 2-D fields, matrices |
| contour | `ax.contour` / `ax.contourf` | level sets of 2-D functions |

:::quiz multi
Which choices make an error-bar plot honest and readable?
- [x] Stating in the caption what the bars represent (SD, SEM, or a 95% CI)
- [x] Showing the model as a line and the data as markers
- [ ] Removing the axis labels to save space
- [x] Including the units in the axis labels
> Readers can't interpret error bars without knowing what they represent.
:::

## 25.3 Layouts: subplots, shared axes, mosaics

```python
import numpy as np
import matplotlib.pyplot as plt

k = np.linspace(-np.pi, np.pi, 300)
bands = [-2 * np.cos(k) - 1, -2 * np.cos(k) + 1.5, 0.5 * np.cos(2 * k) + 4]
E = np.linspace(-4, 6, 400)
dos = sum(np.exp(-((E[:, None] - b[None, :]) ** 2) / 0.02).sum(1) for b in bands)

fig, (ax_b, ax_d) = plt.subplots(1, 2, sharey=True, figsize=(6, 3.5),
                                 gridspec_kw={"width_ratios": [3, 1]}, constrained_layout=True)
for b in bands:
    ax_b.plot(k, b, color="C0")
ax_b.axhline(0, color="0.5", ls=":", lw=1)
ax_b.set_xticks([-np.pi, 0, np.pi], [r"$-\pi/a$", r"$\Gamma$", r"$\pi/a$"])
ax_b.set(xlim=(-np.pi, np.pi), ylabel=r"$E - E_\mathrm{F}$ (eV)", title="Band structure")
ax_d.fill_betweenx(E, dos / dos.max(), color="C1", alpha=0.6)
ax_d.set(xlabel="DOS (arb.)", title="DOS", xticks=[])

fig2, axd = plt.subplot_mosaic("AAB;CCB", figsize=(6, 3), constrained_layout=True)
for name, ax in axd.items():
    ax.text(0.5, 0.5, name, ha="center", va="center", fontsize=20, transform=ax.transAxes)
print(sorted(axd))
```

- `sharex`/`sharey` link the axis limits and remove duplicated tick labels.
- `constrained_layout=True` (or `fig.tight_layout()`) prevents overlapping labels.
- `subplot_mosaic` describes complex layouts with a string "picture".

:::quiz single
In the band-structure plus DOS figure, why use `sharey=True`?
- [x] Both panels show the same energy axis, so sharing guarantees identical limits and makes horizontal reading across the panels meaningful
- [ ] It makes the figure render faster
- [ ] It is required for `fill_betweenx`
- [ ] It removes the legend
> Shared axes are a promise to the reader that the panels are directly comparable.
:::

## 25.4 Styling for journals

Journals specify figure **widths in physical units**: about 3.4 in (86 mm) for a single column and about 7 in (178 mm) for a double column. Design at the final size, so that fonts come out at 7–9 pt in print, and never rescale a figure afterwards.

```python
import numpy as np
import matplotlib as mpl
import matplotlib.pyplot as plt

paper = {
    "figure.figsize": (3.4, 2.4), "figure.dpi": 150,
    "font.size": 8, "axes.labelsize": 8, "legend.fontsize": 7, "xtick.labelsize": 7, "ytick.labelsize": 7,
    "axes.linewidth": 0.6, "lines.linewidth": 1.2, "lines.markersize": 3.5,
    "xtick.direction": "in", "ytick.direction": "in", "xtick.top": True, "ytick.right": True,
    "axes.spines.top": True, "savefig.bbox": "tight", "savefig.pad_inches": 0.02,
    "mathtext.fontset": "stix", "font.family": "STIXGeneral",
}
x = np.linspace(0.8, 3, 200)
with mpl.rc_context(paper):                      # the style applies only inside this block
    fig, ax = plt.subplots()
    for eps, ls in [(1.0, "-"), (0.5, "--")]:
        ax.plot(x, 4 * eps * (x ** -12 - x ** -6), ls, label=rf"$\varepsilon = {eps}$")
    ax.set(xlabel=r"$r/\sigma$", ylabel=r"$V(r)/\varepsilon_0$", ylim=(-1.2, 1))
    ax.legend(frameon=False)
    print(fig.get_size_inches(), mpl.rcParams["font.size"])
print("outside the context:", mpl.rcParams["font.size"])
```

**Rules for good scientific figures:**

1. Label every axis **with units**.
2. Use direct labels or a short legend.
3. Never use colour alone: vary the line style or marker too, for colour-blind readers and grayscale printing.
4. Start bar charts at zero. Don't truncate axes misleadingly.
5. Keep the data-to-ink ratio high: no 3-D effects or heavy grids.
6. Use the same style across all the figures of a paper (one `rc_context` or a `.mplstyle` file).

:::tip Real LaTeX labels
`plt.rcParams["text.usetex"] = True` typesets every label with your system's LaTeX, matching the paper's fonts exactly (it is slower and needs a TeX installation). The built-in **mathtext** (`r"$\alpha_{xy}$"`) needs nothing extra and covers most notation.
:::

:::quiz single
Why design a figure at its final printed size, instead of making it large and scaling it down?
- [ ] Larger figures cannot be saved
- [x] Scaling shrinks the fonts and line widths unpredictably; designing at the final size guarantees legible 7–9 pt text and consistent line weights
- [ ] Journals reject vector graphics
- [ ] It changes the data
> Set `figsize` to the column width in inches, and font sizes in points, so that what you see is what gets printed.
:::

## 25.5 Colour maps, images and contours

- **Sequential** data (magnitudes: density, temperature): `viridis`, `cividis`, `magma`. These are perceptually uniform and colour-blind safe.
- **Diverging** data around a meaningful centre (a difference, a spin polarisation): `RdBu_r`, `coolwarm`, **centred** on that value: `vmin = −vmax` (equal scale on both sides, preferred) or `TwoSlopeNorm(0)` (each side stretched independently — say so in the caption).
- **Cyclic** data (phases, angles): `twilight`, `hsv`.
- **Avoid `jet`/rainbow.** Its brightness is non-monotonic, so it creates false features.

```python
import numpy as np
import matplotlib.pyplot as plt
from matplotlib.colors import TwoSlopeNorm

kx, ky = np.meshgrid(np.linspace(-np.pi, np.pi, 200), np.linspace(-np.pi, np.pi, 200))
energy = -2 * (np.cos(kx) + np.cos(ky))                       # square-lattice tight-binding band
berry = np.sin(kx) * np.sin(ky) * np.exp(-(kx ** 2 + ky ** 2) / 4)   # a signed toy field

fig, (a, b) = plt.subplots(1, 2, figsize=(8, 3.4), constrained_layout=True)
im = a.pcolormesh(kx, ky, energy, cmap="viridis", shading="auto")
cs = a.contour(kx, ky, energy, levels=[0], colors="w", linewidths=1.5)    # the Fermi surface at E = 0
a.set(aspect="equal", xlabel=r"$k_x$", ylabel=r"$k_y$", title="Band energy (sequential)")
fig.colorbar(im, ax=a, label="E (t)")
im2 = b.pcolormesh(kx, ky, berry, cmap="RdBu_r", norm=TwoSlopeNorm(0), shading="auto")
b.set(aspect="equal", xlabel=r"$k_x$", title="Signed field (diverging, centred)")
fig.colorbar(im2, ax=b, label=r"$\Omega$ (arb.)")
print(im.get_cmap().name, im2.get_cmap().name)
```

:::quiz single
Which colour map suits a spin-polarisation map whose values range from −0.4 to +0.9?
- [ ] `jet` with automatic limits
- [ ] `viridis`
- [x] A diverging map such as `RdBu_r`, centred on 0 with `TwoSlopeNorm`
- [ ] `twilight`
> Zero is physically meaningful, so it must map to the neutral colour. Without centring, white would sit at about 0.25.
:::

## 25.6 Annotations, insets, twin and log axes

```python
import numpy as np
import matplotlib.pyplot as plt

E = np.logspace(-3, 1, 200)
sigma = E ** -0.5 * np.exp(-0.2 / E)
fig, ax = plt.subplots(figsize=(5, 3.4), constrained_layout=True)
ax.loglog(E, sigma, label="cross-section")
ax.set(xlabel="Energy (eV)", ylabel=r"$\sigma$ (arb.)")
peak = E[np.argmax(sigma)]
ax.annotate(f"maximum at {peak:.2f} eV", xy=(peak, sigma.max()), xytext=(0.004, 2),
            arrowprops=dict(arrowstyle="->", lw=0.8))
ax2 = ax.twinx()                                         # a second y axis sharing x
ax2.semilogx(E, np.cumsum(sigma) / sigma.sum(), color="C3", ls="--")
ax2.set_ylabel("cumulative fraction", color="C3")
ins = ax.inset_axes([0.62, 0.12, 0.33, 0.33])            # an inset in axes coordinates
ins.plot(E, sigma); ins.set_xlim(0.05, 0.5); ins.set_ylim(0, sigma.max() * 1.1)
ins.tick_params(labelsize=6)
ax.indicate_inset_zoom(ins, edgecolor="0.4")
print(f"{peak:.3f}", ax.get_xscale(), ax2.get_ylabel())
```

:::quiz multi
Which statements are correct?
- [x] `ax.twinx()` creates a second y axis that shares the x axis
- [x] Coordinates such as `[0.62, 0.12, 0.33, 0.33]` in `inset_axes` are fractions of the parent axes
- [ ] A log axis can display zero
- [x] `ax.annotate` can draw an arrow from the text to a data point
> log(0) is undefined. Points at or below zero are dropped from a log axis, which is a common source of "missing" data.
:::

## 25.7 Exporting and the reproducible figure workflow

```python norun
fig.savefig("fig2_bands.pdf")                 # vector: scales perfectly; best for line art
fig.savefig("fig2_bands.svg")                 # vector, editable in Inkscape or Illustrator
fig.savefig("fig3_map.png", dpi=600)          # raster: for huge scatter plots or images (set the dpi!)
fig.savefig("fig.pdf", metadata={"Creator": "make_figures.py@<git hash>"})
```

**Workflow:** one script, `make_figures.py`, that **reads the saved data** (never re-runs the simulation), defines one style, and writes every figure. The figures are then reproducible from the raw data with one command, and a reviewer's "please change the font" takes two minutes. Keep the data and the scripts in git (Module 27). Use `rasterized=True` on a 10⁶-point scatter inside an otherwise vector PDF, to keep the file small.

:::quiz single
A scatter plot with 2 million points saved as PDF is 150 MB and slow to open. Best fix?
- [ ] Save as JPEG at 72 dpi
- [x] Pass `rasterized=True` to that scatter call: the points become an embedded image, while the axes and text stay vector
- [ ] Delete half of the points at random without saying so
- [ ] Use a different colour map
> Mixed raster and vector output keeps crisp text and tiny files.
:::

## Practice exercises (auto-graded)

Write the code in the editor and press **▶ Run tests**. The tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

:::exercise A labelled two-panel figure
Write `make_figure(x, y1, y2)`. It returns `fig` with **two side-by-side axes sharing the y axis**. The left axes plots `y1` and the right plots `y2`. Both have the x label `"Time (s)"`, the left axes has the y label `"Signal (V)"`, and the titles are `"(a)"` and `"(b)"`.
```python starter
import matplotlib.pyplot as plt

def make_figure(x, y1, y2):
    fig, ax = plt.subplots()
    ax.plot(x, y1)
    return fig
```
```python solution
import matplotlib.pyplot as plt

def make_figure(x, y1, y2):
    fig, (a, b) = plt.subplots(1, 2, sharey=True, figsize=(7, 3))
    a.plot(x, y1)
    b.plot(x, y2)
    a.set(xlabel="Time (s)", ylabel="Signal (V)", title="(a)")
    b.set(xlabel="Time (s)", title="(b)")
    return fig
```
```python tests
import numpy as np
x = np.linspace(0, 1, 50)
fig = make_figure(x, np.sin(x), np.cos(x))
axs = fig.axes
assert len(axs) == 2, f"expected 2 axes, got {len(axs)}"
assert [a.get_title() for a in axs] == ["(a)", "(b)"]
assert all(a.get_xlabel() == "Time (s)" for a in axs) and axs[0].get_ylabel() == "Signal (V)"
assert np.allclose(axs[1].lines[0].get_ydata(), np.cos(x))
assert axs[0].get_shared_y_axes().joined(axs[0], axs[1]), "the y axes must be shared"
```
:::

:::exercise A centred diverging heat map
Write `diverging_map(Z)`. It draws `Z` (a 2-D array) with `imshow` using the `"RdBu_r"` colour map, with **symmetric colour limits** (vmin = −vmax, where vmax is the largest absolute value in Z) and a colour bar. It returns `(fig, image)`.
```python starter
import matplotlib.pyplot as plt

def diverging_map(Z):
    fig, ax = plt.subplots()
    im = ax.imshow(Z)
    return fig, im
```
```python solution
import numpy as np
import matplotlib.pyplot as plt

def diverging_map(Z):
    fig, ax = plt.subplots()
    vmax = float(np.abs(Z).max())
    im = ax.imshow(Z, cmap="RdBu_r", vmin=-vmax, vmax=vmax)
    fig.colorbar(im, ax=ax)
    return fig, im
```
```python tests
import numpy as np
Z = np.array([[-0.4, 0.1], [0.9, 0.0]])
fig, im = diverging_map(Z)
assert im.get_cmap().name == "RdBu_r"
lo, hi = im.get_clim()
assert np.isclose(hi, 0.9) and np.isclose(lo, -0.9), f"limits must be symmetric, got {(lo, hi)}"
assert len(fig.axes) == 2, "add a colour bar (it creates a second axes)"
```
:::

## Module project: a complete figure for a paper

**Goal.** Produce Figure 1 of an imaginary paper on a 2-D magnet, at single-column width (3.4 in) with consistent styling. It has three panels: **(a)** magnetisation versus temperature, with error bars and a critical power-law fit (fit $M(T) = M_0(1 - T/T_c)^{\beta}$ with `scipy.optimize.curve_fit` in Module 26; here we use the known parameters); **(b)** a hysteresis loop with field sweeps up and down, with arrows showing the direction; **(c)** a real-space spin-texture map with a diverging colour map and a colour bar. Panel letters go in the corners, and the result is saved as a vector PDF.

:::answer Full solution with explanation
```python
import io
import numpy as np
import matplotlib as mpl
import matplotlib.pyplot as plt

STYLE = {"font.size": 7.5, "axes.labelsize": 7.5, "xtick.labelsize": 6.5, "ytick.labelsize": 6.5,
         "legend.fontsize": 6.5, "axes.linewidth": 0.6, "lines.linewidth": 1.0, "lines.markersize": 3,
         "xtick.direction": "in", "ytick.direction": "in", "mathtext.fontset": "stix"}
rng = np.random.default_rng(7)

T = np.linspace(10, 95, 14)
Tc, beta, M0 = 100.0, 0.23, 1.0
M_true = M0 * np.clip(1 - T / Tc, 0, None) ** beta
M_obs = M_true + rng.normal(0, 0.02, T.size)
M_err = np.full(T.size, 0.025)

H = np.linspace(-1, 1, 200)
up = np.tanh((H - 0.25) / 0.12)
down = np.tanh((H + 0.25) / 0.12)

x, y = np.meshgrid(np.linspace(-3, 3, 120), np.linspace(-3, 3, 120))
r = np.hypot(x, y)
mz = np.cos(np.pi * np.clip(r / 2.2, 0, 1))

with mpl.rc_context(STYLE):
    fig = plt.figure(figsize=(3.4, 3.6), constrained_layout=True)
    axd = fig.subplot_mosaic("AB;CC", height_ratios=[1, 1.15])
    a, b, c = axd["A"], axd["B"], axd["C"]

    a.errorbar(T, M_obs, yerr=M_err, fmt="o", mfc="white", capsize=1.5, label="data")
    Tf = np.linspace(0, Tc, 300)
    a.plot(Tf, M0 * (1 - Tf / Tc) ** beta, "-", color="C3", label=rf"fit, $\beta={beta}$")
    a.set(xlabel=r"$T$ (K)", ylabel=r"$M/M_0$", xlim=(0, 110), ylim=(0, 1.15))
    a.legend(frameon=False, loc="lower left")

    b.plot(H, up, color="C0", label=r"$H\uparrow$")
    b.plot(H, down, color="C1", ls="--", label=r"$H\downarrow$")
    for h, m, dy in [(0.25, 0.0, 0.5), (-0.25, 0.0, -0.5)]:
        b.annotate("", xy=(h, m + dy), xytext=(h, m), arrowprops=dict(arrowstyle="->", lw=0.6))
    b.set(xlabel=r"$\mu_0H$ (T)", ylabel=r"$M/M_s$", ylim=(-1.2, 1.2))
    b.axhline(0, color="0.7", lw=0.5); b.axvline(0, color="0.7", lw=0.5)
    b.legend(frameon=False, loc="upper left", handlelength=1.5)

    im = c.imshow(mz, extent=(-3, 3, -3, 3), origin="lower", cmap="RdBu_r", vmin=-1, vmax=1)
    c.set(xlabel=r"$x$ (nm)", ylabel=r"$y$ (nm)", aspect="equal")
    fig.colorbar(im, ax=c, label=r"$m_z$", shrink=0.9, ticks=[-1, 0, 1])

    for ax, letter in zip((a, b, c), "abc"):
        ax.text(-0.02, 1.02, f"({letter})", transform=ax.transAxes, ha="right", va="bottom", fontweight="bold")

    buf = io.BytesIO()
    fig.savefig(buf, format="pdf")
print(f"PDF size: {buf.getbuffer().nbytes / 1024:.0f} KiB, figure {fig.get_size_inches()} in, {len(fig.axes)} axes")
```

- **L6–L8** One style dictionary for the whole paper: point sizes chosen for a 3.4-inch column, ticks pointing inwards, STIX math fonts that match Times-like body text.
- **L9** A seeded generator, so the "measurement noise" is reproducible (Module 22).
- **L11–L15** Synthetic data for panel (a): a critical power law plus Gaussian noise, with uniform error bars. `np.clip(…, 0, None)` avoids raising a negative base to a fractional power.
- **L17–L19** Panel (b): the sweep-up and sweep-down branches of a loop with a coercive field of 0.25 T, modelled with shifted tanh curves.
- **L21–L23** Panel (c): a skyrmion-like texture. m_z goes from +1 at the core to −1 at a radius of 2.2 nm.
- **L25–L28** Everything is drawn inside `rc_context`, so the style can't leak into other figures. `subplot_mosaic("AB;CC")` puts two small panels on top and a wide one below, and the height ratios give the map a little more room.
- **L30–L34** Open markers with error bars for the data, a solid line for the fit, with the fitted exponent shown in the legend via mathtext.
- **L36–L42** The two branches use different colours **and** line styles, which survives grayscale printing. Short arrows mark the sweep direction at the coercive fields. Thin zero lines aid reading.
- **L44–L46** A diverging colour map with fixed symmetric limits (±1 is the physical range of m_z), `origin="lower"` so y increases upwards, an equal aspect ratio so circles stay circles, and a colour bar with three ticks.
- **L48–L49** Bold panel letters placed in **axes coordinates**, so they stay attached to their panels whatever the data ranges are.
- **L51–L53** Save to a PDF in memory. In a real project: `fig.savefig("fig1.pdf")`. The vector output is a few tens of KiB and scales perfectly. The runner also shows the figure below the output.
:::

## Challenge problems

**Challenge 1: A colour-blind-safe line style cycle.** Create a `cycler` that combines four colour-blind-safe colours with four line styles and four markers, apply it with `rc_context`, and plot six curves. Explain why combining colour with style matters.

:::answer Solution
```python
import numpy as np
import matplotlib as mpl
import matplotlib.pyplot as plt
from cycler import cycler

safe = ["#0072B2", "#D55E00", "#009E73", "#CC79A7"]
cyc = cycler(color=safe) + cycler(linestyle=["-", "--", ":", "-."]) + cycler(marker=["o", "s", "^", "D"])
x = np.linspace(0, 1, 12)
with mpl.rc_context({"axes.prop_cycle": cyc, "lines.markersize": 4}):
    fig, ax = plt.subplots(figsize=(4, 3))
    for n in range(1, 7):
        ax.plot(x, x ** n, label=f"$x^{n}$")
    ax.legend(frameon=False, ncol=2)
print([(l.get_color(), l.get_linestyle(), l.get_marker()) for l in ax.lines][:5])
```
- **L6** Colours from the Okabe–Ito palette, which stays distinguishable for the common forms of colour-vision deficiency.
- **L7** Adding cyclers zips them together element by element (multiplying them would form all combinations), so each curve differs in **three** visual channels at once.
- **L9** Set the cycle only within this block.
- **L11–L12** Each `plot` call takes the next (colour, style, marker) triple. After four curves the cycle repeats, so curve 5 matches curve 1. A well-designed figure keeps the curve count within the cycle length, or labels the curves directly.
- **Why:** about 8% of men have a colour-vision deficiency, and papers are often printed in grayscale. Redundant encoding with style and marker keeps every curve identifiable.
:::

**Challenge 2: Broken-axis plot.** Data with one huge outlier hides the structure in the rest. Make a figure with two vertically stacked axes sharing x: the top shows y ∈ [95, 105] and the bottom y ∈ [0, 10], with diagonal break marks, instead of a misleading log scale.

:::answer Solution
```python
import numpy as np
import matplotlib.pyplot as plt

x = np.arange(10)
y = np.array([2, 3, 2.5, 4, 3.8, 100, 3.2, 2.9, 4.1, 3.5])
fig, (top, bot) = plt.subplots(2, 1, sharex=True, figsize=(4, 3), gridspec_kw={"height_ratios": [1, 2], "hspace": 0.08})
for ax in (top, bot):
    ax.plot(x, y, "o-")
top.set_ylim(95, 105); bot.set_ylim(0, 10)
top.spines["bottom"].set_visible(False); bot.spines["top"].set_visible(False)
top.tick_params(bottom=False)
d = 0.015
kw = dict(transform=top.transAxes, color="k", clip_on=False, lw=0.8)
top.plot((-d, d), (-d * 2, d * 2), **kw); top.plot((1 - d, 1 + d), (-d * 2, d * 2), **kw)
kw.update(transform=bot.transAxes)
bot.plot((-d, d), (1 - d, 1 + d), **kw); bot.plot((1 - d, 1 + d), (1 - d, 1 + d), **kw)
bot.set_xlabel("sample"); bot.set_ylabel("value")
print(top.get_ylim(), bot.get_ylim())
```
- **L6** Two axes stacked vertically with a shared x and a small gap. The ratio gives the region with the most structure more height.
- **L7–L8** The same data is drawn in both. Each axes shows only its own y-window.
- **L9** Set the two windows.
- **L10–L11** Hide the facing spines and the top panel's x ticks, so the two look like one interrupted axis.
- **L12–L16** Draw small diagonal "break" marks in **axes coordinates** (`transAxes`) at the corners. `clip_on=False` lets them extend slightly outside. This is the conventional signal to the reader that the axis is discontinuous.
:::

**Challenge 3: Visualise a vector field.** Plot the in-plane spin texture (mx, my) of a vortex on a 15×15 grid with `quiver`, coloured by m_z, with an equal aspect ratio.

:::answer Solution
```python
import numpy as np
import matplotlib.pyplot as plt

x, y = np.meshgrid(np.linspace(-1, 1, 15), np.linspace(-1, 1, 15))
r = np.hypot(x, y) + 1e-12
mz = np.exp(-(r / 0.35) ** 2)
inplane = np.sqrt(1 - mz ** 2)
mx, my = -y / r * inplane, x / r * inplane
fig, ax = plt.subplots(figsize=(4, 3.6))
q = ax.quiver(x, y, mx, my, mz, cmap="viridis", pivot="mid", scale=18)
fig.colorbar(q, ax=ax, label="$m_z$")
ax.set(aspect="equal", xlabel="x", ylabel="y", title="Vortex texture")
print(np.allclose(mx ** 2 + my ** 2 + mz ** 2, 1))
```
- **L4–L5** Grid coordinates. A tiny offset avoids dividing by zero at the centre.
- **L6–L7** An out-of-plane core: m_z decays from 1 at the centre. The in-plane magnitude follows from |m| = 1.
- **L8** A tangential (curling) direction, (−y, x)/r, scaled by the in-plane magnitude. That is a vortex.
- **L10** `quiver(x, y, u, v, c)`: the fifth argument colours the arrows. `pivot="mid"` centres each arrow on its grid point.
- **L13** Verifies that the vectors are unit length, so it prints `True`.
:::
