---
title: Scientific Computing with SciPy
part: Part V · Scientific Python in Practice
focus: ★★★ Core focus
time: 10 h
summary: The SciPy map; dense linear algebra and eigenproblems; sparse matrices for large Hamiltonians and PDEs; root finding and minimisation; least-squares curve fitting with honest uncertainties; numerical integration and ODE initial-value problems (stiff and non-stiff); interpolation and splines; FFT and spectral methods; statistics and hypothesis tests — each with the numerical pitfalls that bite researchers.
---

SciPy is a library of battle-tested numerical algorithms, mostly wrappers around Fortran/C libraries (LAPACK, ARPACK, QUADPACK, MINPACK, FFTPACK/pocketfft, SuperLU) built on NumPy arrays. Rule one of numerical research code: **do not reimplement these** — use them, and understand their assumptions.

| Subpackage | For |
|---|---|
| `scipy.linalg` | dense linear algebra, eigenproblems, matrix functions (`expm`) |
| `scipy.sparse`, `scipy.sparse.linalg` | sparse matrices, iterative solvers, a few eigenvalues of huge matrices |
| `scipy.optimize` | roots, minimisation, curve fitting, linear programming |
| `scipy.integrate` | quadrature, ODE solvers |
| `scipy.interpolate` | splines, gridded and scattered interpolation |
| `scipy.fft`, `scipy.signal` | Fourier transforms, filtering, peak finding |
| `scipy.stats` | distributions, tests, random variates |
| `scipy.special`, `scipy.constants` | special functions; CODATA constants |

## 26.1 Dense linear algebra and eigenproblems

```python
import numpy as np
from scipy import linalg

rng = np.random.default_rng(0)
A = rng.normal(size=(4, 4)); b = rng.normal(size=4)
x = linalg.solve(A, b)                       # never inv(A) @ b: slower and less accurate
print(np.allclose(A @ x, b))

lu, piv = linalg.lu_factor(A)                # factor once, solve many right-hand sides
print(np.allclose(linalg.lu_solve((lu, piv), b), x))

H = rng.normal(size=(5, 5)); H = (H + H.T) / 2            # a real symmetric "Hamiltonian"
w, v = linalg.eigh(H)                        # eigh for symmetric/Hermitian: real sorted eigenvalues, orthonormal vectors
print(np.round(w, 4), np.allclose(v.T @ v, np.eye(5)), np.allclose(H @ v, v * w))

U = linalg.expm(-1j * H * 0.1)               # time-evolution operator exp(-iHt)
print("unitary:", np.allclose(U.conj().T @ U, np.eye(5)))
print("cond(A) =", f"{np.linalg.cond(A):.1f}")
```

- `eigh` (Hermitian) is faster and more accurate than `eig`, and guarantees real eigenvalues — always use it when the matrix is Hermitian.
- The **condition number** κ(A) bounds error amplification: you lose about log₁₀ κ digits. κ ≈ 10¹² in double precision means ~4 trustworthy digits.
- `scipy.linalg.eigh(H, S)` solves the generalized problem Hc = εSc (non-orthogonal basis sets, e.g. LCAO).

:::quiz single
Why should you write `linalg.solve(A, b)` instead of `linalg.inv(A) @ b`?
- [ ] `inv` does not exist in SciPy
- [x] Solving via a factorization is ~2–3× cheaper and numerically more accurate than forming the inverse explicitly
- [ ] `solve` works only for symmetric matrices
- [ ] They give different answers for well-conditioned matrices
> Forming A⁻¹ costs more and accumulates more rounding error. If you need many solves, factor once (`lu_factor`/`cho_factor`).
:::

:::quiz multi
For a Hermitian matrix H, `scipy.linalg.eigh(H)` guarantees…
- [x] real eigenvalues returned in ascending order
- [x] orthonormal eigenvectors (as columns of `v`)
- [ ] that `H` is positive definite
- [ ] eigenvectors as rows of `v`
> Columns: `H @ v[:, i] == w[i] * v[:, i]`. Getting rows vs columns wrong is a classic bug.
:::

## 26.2 Sparse matrices: big Hamiltonians and PDEs

A 1-D tight-binding chain of N sites has only ~3N nonzeros out of N². Store only those: memory O(N), mat-vec O(N).

```python
import numpy as np
from scipy import sparse
from scipy.sparse.linalg import eigsh, spsolve

N, t = 20_000, 1.0
H = sparse.diags([-t * np.ones(N - 1), np.zeros(N), -t * np.ones(N - 1)], [-1, 0, 1], format="csr")
print(type(H).__name__, H.shape, "nonzeros:", H.nnz, f"dense would need {N*N*8/1e9:.1f} GB")

vals = eigsh(H, k=4, sigma=0.0, which="LM", return_eigenvectors=False)   # 4 eigenvalues nearest E = 0 (shift-invert)
print(np.sort(vals).round(6))
exact = -2 * t * np.cos(np.pi * np.arange(1, N + 1) / (N + 1))           # analytic open-chain spectrum
print(np.sort(exact[np.argsort(np.abs(exact))[:4]]).round(6))

# 1-D Poisson equation -u'' = 1 on (0,1), u(0)=u(1)=0, finite differences
n = 999; h = 1 / (n + 1)
L = sparse.diags([-np.ones(n - 1), 2 * np.ones(n), -np.ones(n - 1)], [-1, 0, 1], format="csc") / h**2
u = spsolve(L, np.ones(n))
xg = np.linspace(h, 1 - h, n)
print("max error vs x(1-x)/2:", f"{np.abs(u - xg * (1 - xg) / 2).max():.2e}")
```

| Format | Best for |
|---|---|
| COO / `lil` / `dok` | building incrementally |
| CSR | fast row slicing, mat-vec (`H @ x`) |
| CSC | column slicing, direct solvers (`spsolve`) |
| DIA | banded structure |

:::warn Never densify by accident
`H.toarray()`, `np.array(H)` or calling a dense NumPy function on a sparse matrix can silently allocate N² memory. For N = 10⁵ that is 80 GB.
:::

:::quiz single
You need the 6 lowest eigenvalues of a 10⁶ × 10⁶ sparse Hamiltonian. Use…
- [ ] `numpy.linalg.eigh(H.toarray())`
- [x] `scipy.sparse.linalg.eigsh(H, k=6, which="SA")` (Lanczos), or shift-invert around a target energy
- [ ] `scipy.linalg.eig`
- [ ] A loop over basis vectors
> Iterative Krylov methods need only mat-vecs, so memory stays O(nnz).
:::

## 26.3 Roots and minimisation

```python
import numpy as np
from scipy import optimize

f = lambda x: np.cos(x) - x
sol = optimize.root_scalar(f, bracket=[0, 1], method="brentq")      # bracketing: guaranteed convergence
print(f"{sol.root:.12f}", sol.iterations, "iterations")

def system(v):                                    # a nonlinear system
    x, y = v
    return [x**2 + y**2 - 4, np.exp(x) + y - 1]
r = optimize.root(system, x0=[1, -1])
print(r.success, np.round(r.x, 6), np.round(system(r.x), 12))

rosen = optimize.rosen
res = optimize.minimize(rosen, x0=[-1.2, 1.0], method="BFGS", jac=optimize.rosen_der)
print(res.success, np.round(res.x, 6), res.nit, "iterations")
bounded = optimize.minimize(rosen, x0=[-1.2, 1.0], method="L-BFGS-B", bounds=[(-2, 0.5), (-2, 2)])
print(np.round(bounded.x, 4), "(constrained optimum on the x=0.5 bound)")
```

- Supply the **analytic gradient** (`jac=`) when you can — fewer evaluations, better accuracy.
- Local optimizers find **a** local minimum. For rugged landscapes use multiple starts, `basinhopping`, or `differential_evolution`.
- Always check `res.success` and `res.message`.

:::quiz single
`optimize.brentq(f, a, b)` requires…
- [ ] the derivative of f
- [x] that f(a) and f(b) have opposite signs; then convergence to a root in [a, b] is guaranteed
- [ ] a starting guess only
- [ ] f to be a polynomial
> Bracketing methods trade speed for certainty — ideal inside automated pipelines.
:::

## 26.4 Curve fitting with honest uncertainties

```python
import numpy as np
from scipy.optimize import curve_fit

def model(T, M0, Tc, beta):
    return M0 * np.clip(1 - T / Tc, 0, None) ** beta

rng = np.random.default_rng(1)
T = np.linspace(20, 95, 16)
sigma = np.full(T.size, 0.02)
M = model(T, 1.0, 100.0, 0.25) + rng.normal(0, sigma)

p, cov = curve_fit(model, T, M, p0=[1, 105, 0.3], sigma=sigma, absolute_sigma=True,
                   bounds=([0, 96, 0.05], [2, 200, 1]))
err = np.sqrt(np.diag(cov))
for name, val, e in zip(["M0", "Tc", "beta"], p, err):
    print(f"{name:4} = {val:.4f} ± {e:.4f}")
chi2 = np.sum(((M - model(T, *p)) / sigma) ** 2)
print(f"reduced chi^2 = {chi2 / (T.size - 3):.2f}   (≈1 means the model and error bars are consistent)")
corr = cov / np.outer(err, err)
print("corr(Tc, beta) =", round(corr[1, 2], 2))
```

- `absolute_sigma=True`: your σ are real measurement errors, so the covariance is not rescaled. With `False` (the default) the covariance is scaled by the reduced χ², so the errors scale by √χ²ᵣ.
- Uncertainty = sqrt of the covariance **diagonal**. Strong off-diagonal correlation (e.g. Tc–β) means the parameters are not independently determined.
- The bound Tc > 96 keeps 1 − T/Tc positive for all data — otherwise the power law is undefined and the fit can wander.

:::quiz multi
After `p, cov = curve_fit(...)`, which statements are right?
- [x] `np.sqrt(np.diag(cov))` gives one-sigma parameter uncertainties (under the linearized Gaussian assumptions)
- [x] A reduced χ² ≫ 1 suggests the model is wrong or the error bars are underestimated
- [ ] A good fit proves the model is physically correct
- [x] A poor initial guess `p0` can trap the fit in a wrong local minimum
> Fitting finds the best parameters within a model; it cannot validate the model.
:::

## 26.5 Integration and ODEs

```python
import numpy as np
from scipy import integrate

val, err = integrate.quad(lambda x: np.exp(-x**2), -np.inf, np.inf)    # adaptive, handles infinite limits
print(f"{val:.12f} vs sqrt(pi) = {np.sqrt(np.pi):.12f}, est. error {err:.1e}")

x = np.linspace(0, np.pi, 101)
print("sampled data (Simpson):", round(integrate.simpson(np.sin(x), x=x), 8))

def pendulum(t, y, g=9.81, L=1.0):                 # y = [theta, omega]
    return [y[1], -g / L * np.sin(y[0])]
sol = integrate.solve_ivp(pendulum, (0, 10), [np.pi / 3, 0], method="DOP853",
                          rtol=1e-10, atol=1e-12, dense_output=True)
E = lambda y: 0.5 * y[1]**2 - 9.81 * np.cos(y[0])
print(sol.status, "energy drift:", f"{abs(E(sol.y[:, -1]) - E(sol.y[:, 0])):.1e}")
print("theta(2.5 s) =", round(float(sol.sol(2.5)[0]), 6))

def robertson(t, y):                               # a classic STIFF chemical kinetics system
    y1, y2, y3 = y
    return [-0.04 * y1 + 1e4 * y2 * y3, 0.04 * y1 - 1e4 * y2 * y3 - 3e7 * y2**2, 3e7 * y2**2]
stiff = integrate.solve_ivp(robertson, (0, 1e5), [1, 0, 0], method="Radau", rtol=1e-6, atol=1e-10)
print("Radau steps:", stiff.t.size, " mass conserved:", np.isclose(stiff.y[:, -1].sum(), 1.0))
```

- **Non-stiff** problems: `RK45` (default) or `DOP853` for high accuracy.
- **Stiff** problems (widely separated time scales — kinetics, circuits, some spin dynamics): `Radau`, `BDF` or `LSODA`. An explicit method on a stiff problem takes absurdly tiny steps (or appears to hang).
- Always set `rtol`/`atol` deliberately and check conserved quantities.

:::quiz single
`solve_ivp` with the default RK45 takes millions of tiny steps on a chemistry model with rate constants spanning 10⁻² to 10⁷. Most likely cause and fix?
- [ ] A bug in SciPy; reinstall
- [x] The system is stiff; switch to an implicit method such as `Radau` or `BDF`
- [ ] The tolerance is too large; set `rtol=1e-14`
- [ ] Use `quad` instead
> Explicit methods are stability-limited by the fastest time scale even when it is no longer active.
:::

## 26.6 Interpolation and splines

```python
import numpy as np
from scipy.interpolate import CubicSpline, make_interp_spline, RegularGridInterpolator, PchipInterpolator

x = np.array([0, 1, 2, 3, 4, 5.0])
y = np.array([0, 0, 0, 1, 1, 1.0])                  # a step: splines overshoot, PCHIP does not
xf = np.linspace(0, 5, 501)
cs, pc = CubicSpline(x, y), PchipInterpolator(x, y)
print(f"cubic spline range [{cs(xf).min():.3f}, {cs(xf).max():.3f}]  (overshoot)")
print(f"PCHIP range        [{pc(xf).min():.3f}, {pc(xf).max():.3f}]  (monotone, no overshoot)")

s = CubicSpline(np.linspace(0, np.pi, 9), np.sin(np.linspace(0, np.pi, 9)))
print("derivative at 0:", round(float(s(0, 1)), 4), " integral 0..pi:", round(float(s.integrate(0, np.pi)), 5))

gx, gy = np.linspace(0, 1, 11), np.linspace(0, 2, 21)
field = np.sin(gx[:, None] * 3) * np.cos(gy[None, :])
rgi = RegularGridInterpolator((gx, gy), field, method="cubic")
print(np.round(rgi([[0.55, 1.05]]), 5), np.round(np.sin(0.55 * 3) * np.cos(1.05), 5))
```

:::quiz single
You interpolate a measured monotonic (always increasing) curve and the cubic spline dips slightly between two points, producing an unphysical negative slope. Better choice?
- [ ] Higher-degree polynomial through all points
- [x] `PchipInterpolator` (shape-preserving, monotone)
- [ ] Linear extrapolation
- [ ] `np.polyfit` of degree n−1
> High-degree polynomial interpolation oscillates wildly (Runge's phenomenon).
:::

## 26.7 FFT and spectral analysis

```python
import numpy as np
from scipy import fft, signal

fs = 1000.0                                          # sampling rate (Hz)
t = np.arange(0, 2, 1 / fs)
rng = np.random.default_rng(4)
x = 1.0 * np.sin(2 * np.pi * 50 * t) + 0.5 * np.sin(2 * np.pi * 120 * t) + rng.normal(0, 0.8, t.size)

X = fft.rfft(x)                                      # real input -> one-sided spectrum
f = fft.rfftfreq(t.size, 1 / fs)
amp = 2 * np.abs(X) / t.size                         # amplitude spectrum
peaks, _ = signal.find_peaks(amp, height=0.25)
print("peaks at", f[peaks], "Hz with amplitudes", amp[peaks].round(2))

b, a = signal.butter(4, 80, btype="low", fs=fs)      # 4th-order low-pass at 80 Hz
xf = signal.filtfilt(b, a, x)                        # zero-phase filtering
Xf = 2 * np.abs(fft.rfft(xf)) / t.size
print("120 Hz amplitude before/after filter:", round(amp[f == 120][0], 2), round(Xf[f == 120][0], 3))

# spectral derivative of a periodic function
N, Lp = 64, 2 * np.pi
xs = np.arange(N) * Lp / N
k = fft.fftfreq(N, d=Lp / N) * 2 * np.pi
d = fft.ifft(1j * k * fft.fft(np.sin(3 * xs))).real
print("spectral derivative error:", f"{np.abs(d - 3 * np.cos(3 * xs)).max():.1e}")
```

- Frequency resolution Δf = 1/(total time); highest frequency = fs/2 (Nyquist). Signals above Nyquist **alias** to false lower frequencies.
- Windowing (`signal.windows.hann`) reduces leakage for non-periodic segments; `signal.welch` gives a low-variance power spectral density.

:::quiz single
You sample at 1 kHz for 0.5 s. What is the frequency resolution, and the highest representable frequency?
- [ ] 1 Hz and 1000 Hz
- [x] 2 Hz and 500 Hz
- [ ] 0.5 Hz and 500 Hz
- [ ] 2 Hz and 1000 Hz
> Δf = 1/T = 1/0.5 s = 2 Hz; Nyquist = fs/2 = 500 Hz.
:::

## 26.8 Statistics and hypothesis tests

```python
import numpy as np
from scipy import stats

rng = np.random.default_rng(11)
a = rng.normal(1.10, 0.05, 25)                 # band gaps from synthesis route A
b = rng.normal(1.14, 0.05, 25)                 # route B

print(stats.describe(a))
t_res = stats.ttest_ind(a, b, equal_var=False)                  # Welch's t-test
print(f"Welch t = {t_res.statistic:.2f}, p = {t_res.pvalue:.4f}")
print("Mann-Whitney p =", round(stats.mannwhitneyu(a, b).pvalue, 4))          # non-parametric
ci = stats.t.interval(0.95, df=a.size - 1, loc=a.mean(), scale=stats.sem(a))
print("95% CI for mean(a):", np.round(ci, 4))
boot = stats.bootstrap((a,), np.mean, n_resamples=2000, random_state=1)                 # no normality assumption
print("bootstrap 95% CI for mean(a):", np.round([boot.confidence_interval.low, boot.confidence_interval.high], 4))
x = np.linspace(0, 10, 30); y = 2.0 * x + 1 + rng.normal(0, 1, 30)
lr = stats.linregress(x, y)
print(f"slope = {lr.slope:.3f} ± {lr.stderr:.3f}, r^2 = {lr.rvalue**2:.3f}")
```

- A p-value is P(data at least this extreme | null hypothesis), **not** P(null is true).
- Report effect sizes and confidence intervals, not just p < 0.05. Correct for multiple comparisons (Bonferroni, Holm, `stats.false_discovery_control`).

:::quiz multi
Which statements about p-values are correct?
- [x] p = 0.03 means: if the null hypothesis were true, data this extreme would occur about 3% of the time
- [ ] p = 0.03 means a 97% probability that the effect is real
- [x] Testing 20 independent hypotheses at α = 0.05 yields about one false positive on average even when all nulls are true
- [ ] A non-significant result proves the null hypothesis
> Absence of evidence (low power) is not evidence of absence.
:::

## Practice exercises (auto-graded)

Write code in the editor and press **▶ Run tests** — tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

:::exercise Ground state of a particle in a box
Write `box_levels(n_grid, k)` returning the lowest `k` eigenvalues of −½ d²/dx² on (0, 1) with ψ(0)=ψ(1)=0, using a **sparse** second-difference matrix on `n_grid` interior points and `scipy.sparse.linalg.eigsh`. Return them sorted ascending as a NumPy array. (Exact: Eₙ = n²π²/2.)
```python starter
import numpy as np

def box_levels(n_grid, k):
    return np.zeros(k)
```
```python solution
import numpy as np
from scipy import sparse
from scipy.sparse.linalg import eigsh

def box_levels(n_grid, k):
    h = 1.0 / (n_grid + 1)
    main = np.full(n_grid, 1.0 / h**2)
    off = np.full(n_grid - 1, -0.5 / h**2)
    H = sparse.diags([off, main, off], [-1, 0, 1], format="csc")
    vals = eigsh(H, k=k, sigma=0, which="LM", return_eigenvectors=False)
    return np.sort(vals)
```
```python tests
import numpy as np
E = box_levels(2000, 3)
exact = np.array([1, 4, 9]) * np.pi**2 / 2
assert E.shape == (3,)
assert np.allclose(E, exact, rtol=1e-5), f"got {E}, expected {exact}"
assert "sparse" in __SOURCE__ and "eigsh" in __SOURCE__, "use scipy.sparse and eigsh"
```
:::

:::exercise Fit an exponential decay
Write `fit_decay(t, y)` that fits y = A·exp(−t/τ) + C with `scipy.optimize.curve_fit` and returns `(tau, tau_err)` where `tau_err` is the one-sigma uncertainty from the covariance. Choose a sensible initial guess from the data.
```python starter
def fit_decay(t, y):
    return 1.0, 0.0
```
```python solution
import numpy as np
from scipy.optimize import curve_fit

def fit_decay(t, y):
    model = lambda t, A, tau, C: A * np.exp(-t / tau) + C
    p0 = [y[0] - y[-1], (t[-1] - t[0]) / 3, y[-1]]
    p, cov = curve_fit(model, t, y, p0=p0)
    return p[1], float(np.sqrt(cov[1, 1]))
```
```python tests
import numpy as np
rng = np.random.default_rng(0)
t = np.linspace(0, 10, 80)
y = 3.0 * np.exp(-t / 2.5) + 0.4 + rng.normal(0, 0.02, t.size)
tau, err = fit_decay(t, y)
assert abs(tau - 2.5) < 0.05, f"tau = {tau}"
assert 0 < err < 0.05, f"uncertainty looks wrong: {err}"
```
:::

## Module project: transport through a 1-D quantum wire

**Goal.** Build the sparse tight-binding Hamiltonian of a 1-D wire (hopping t = 1, N = 400 sites) with a Gaussian barrier potential in the middle. (1) Find the 10 lowest eigenstates with `eigsh`; check the low-energy spectrum against the clean-chain analytic result when the barrier is switched off. (2) Compute the density of states by Lorentzian broadening. (3) Evolve a Gaussian wave packet in time with the sparse `expm_multiply` and measure the transmitted probability for two barrier heights. (4) Fit the transmission versus barrier height to an exponential and report the decay constant with uncertainty.

:::answer Full solution with explanation
```python
import numpy as np
from scipy import sparse
from scipy.sparse.linalg import eigsh, expm_multiply
from scipy.optimize import curve_fit

N, t = 400, 1.0
sites = np.arange(N)

def hamiltonian(V0, width=6.0):
    V = V0 * np.exp(-((sites - N / 2) ** 2) / (2 * width ** 2))
    off = -t * np.ones(N - 1)
    return sparse.diags([off, V, off], [-1, 0, 1], format="csr")

H0 = hamiltonian(0.0)
E0 = np.sort(eigsh(H0, k=10, which="SA", return_eigenvectors=False))
exact = -2 * t * np.cos(np.pi * np.arange(1, 11) / (N + 1))
print("clean chain matches analytic:", np.allclose(E0, exact))

Hb = hamiltonian(0.8)
Eb = np.sort(eigsh(Hb, k=10, which="SA", return_eigenvectors=False))
print("lowest levels with barrier:", Eb[:4].round(5))

E_all = np.linalg.eigvalsh(Hb.toarray())
grid = np.linspace(-2.5, 3.0, 400)
eta = 0.05
dos = (eta / np.pi / ((grid[:, None] - E_all[None, :]) ** 2 + eta ** 2)).sum(1) / N
print("DOS integrates to", round(np.trapezoid(dos, grid), 3))

def transmitted(V0, k0=np.pi / 2, x0=100.0, sigma=15.0, T_end=120.0):
    psi = np.exp(-((sites - x0) ** 2) / (4 * sigma ** 2) + 1j * k0 * sites)
    psi /= np.linalg.norm(psi)
    H = hamiltonian(V0).astype(complex)
    psi_T = expm_multiply(-1j * H * T_end, psi)
    return float(np.sum(np.abs(psi_T[N // 2 + 20:]) ** 2))

heights = np.array([2.2, 2.3, 2.4, 2.5, 2.6])
T_prob = np.array([transmitted(v) for v in heights])
print("transmission:", T_prob.round(5))

def model(V, A, kappa):
    return A * np.exp(-kappa * V)
p, cov = curve_fit(model, heights, T_prob, p0=[T_prob[0] * np.exp(16 * heights[0]), 16.0])
print(f"decay constant kappa = {p[1]:.3f} ± {np.sqrt(cov[1, 1]):.3f} per unit barrier height")
```

- **L6–L7** System size and hopping; `sites` indexes positions.
- **L9–L12** The Hamiltonian is a tridiagonal sparse matrix: hopping −t on the off-diagonals and an on-site Gaussian barrier V(x) centred in the wire. CSR format gives fast mat-vecs.
- **L14–L17** Validation first: with no barrier the 10 lowest eigenvalues (Lanczos, `which="SA"` = smallest algebraic) must equal the analytic open-chain spectrum −2t·cos(nπ/(N+1)). Prints `True`.
- **L19–L21** With the barrier, the low-lying states are pushed up slightly (they must avoid the barrier region).
- **L23–L27** For the DOS we need all eigenvalues; N = 400 is small enough to go dense (`eigvalsh`). Each level is broadened into a normalized Lorentzian of width η; dividing by N normalizes the DOS so it integrates to ~1 (slightly less, because Lorentzian tails extend beyond the grid).
- **L29–L34** A wave packet centred at x₀ = 100 with mean momentum k₀ = π/2 (group velocity 2t·sin k₀ = 2 sites per unit time) and width σ. We evolve ψ(T) = exp(−iHT)ψ(0) **without forming the exponential**: `expm_multiply` uses only sparse mat-vecs. The packet reaches the barrier at x = 200 around t ≈ 50, and the transmitted part has moved well beyond it by T = 120 but not yet reflected off the far end. Probability to the right of the barrier (beyond 220) is the transmission.
- **L36–L38** The packet's energy is E = −2t·cos k₀ = 0. Inside the barrier the local band is [V₀ − 2t, V₀ + 2t], so for V₀ < 2t the packet simply propagates over it (T ≈ 1 — try it). Only for V₀ > 2t is E = 0 outside the local band and the packet must **tunnel**; we choose heights 2.2–2.6 in that regime, where T drops by about three orders of magnitude.
- **L40–L43** Fit T(V) = A·exp(−κV) (initial guess from the first point and a rough slope, since κ is large here) and report κ with its covariance-based uncertainty. For a smooth barrier this is only approximately exponential — the reported uncertainty reflects the scatter around the model, a reminder that the fit summarises but does not prove the functional form.
:::

## Challenge problems

**Challenge 1 — Generalised eigenproblem.** In a non-orthogonal two-orbital basis with overlap S = [[1, s], [s, 1]] and H = [[ε, β], [β, ε]], solve Hc = ESc with `scipy.linalg.eigh(H, S)` and verify against the analytic bonding/antibonding energies (ε ± β)/(1 ± s).

:::answer Solution
```python
import numpy as np
from scipy import linalg

eps, beta, s = -1.0, -0.5, 0.2
H = np.array([[eps, beta], [beta, eps]])
S = np.array([[1, s], [s, 1]])
E, C = linalg.eigh(H, S)
analytic = np.sort([(eps + beta) / (1 + s), (eps - beta) / (1 - s)])
print(np.round(E, 6), np.round(analytic, 6), np.allclose(E, analytic))
print("S-orthonormal:", np.allclose(C.T @ S @ C, np.eye(2)))
```
- **L4–L6** On-site energy, hopping and overlap: an H₂-like dimer in a minimal non-orthogonal basis.
- **L7** `eigh(H, S)` solves the generalised symmetric-definite problem (requires S positive definite).
- **L8–L9** Bonding (ε+β)/(1+s) = −1.25 and antibonding (ε−β)/(1−s) = −0.625 — matches.
- **L10** Eigenvectors are orthonormal **with respect to S**: CᵀSC = I, not CᵀC = I.
:::

**Challenge 2 — Global vs local minimisation.** Minimise the 2-D Rastrigin function from a poor start with BFGS, then with `differential_evolution` on [−5.12, 5.12]², and compare.

:::answer Solution
```python
import numpy as np
from scipy import optimize

def rastrigin(x):
    x = np.asarray(x)
    return 10 * x.size + np.sum(x**2 - 10 * np.cos(2 * np.pi * x))

local = optimize.minimize(rastrigin, x0=[3.3, -2.2], method="BFGS")
glob = optimize.differential_evolution(rastrigin, [(-5.12, 5.12)] * 2, seed=0, tol=1e-10)
print("BFGS:", np.round(local.x, 3), round(local.fun, 3))
print("DE  :", np.round(glob.x, 6), round(glob.fun, 8))
```
- **L4–L6** Rastrigin: a bowl covered with a lattice of local minima; global minimum 0 at the origin.
- **L8** A gradient method slides into the nearest basin (~(2.98, −1.99), value ≈ 13) — locally optimal, globally wrong.
- **L9** Differential evolution is a population-based stochastic global search; seeded for reproducibility.
- **L10–L11** DE finds ≈ (0, 0) with f ≈ 0. Lesson: for rugged landscapes (structure search, fitting many parameters) use global methods or many restarts.
:::

**Challenge 3 — Is the drift real?** A 200-point time series shows a slight upward trend. Use `stats.linregress` to test the slope, then a permutation test (`stats.permutation_test`) that does not assume Gaussian residuals.

:::answer Solution
```python
import numpy as np
from scipy import stats

rng = np.random.default_rng(5)
t = np.arange(200)
y = 0.002 * t + rng.standard_t(df=3, size=200) * 0.3
lr = stats.linregress(t, y)
print(f"slope = {lr.slope:.4f} ± {lr.stderr:.4f}, p = {lr.pvalue:.4f}")
stat = lambda yy: stats.linregress(t, yy).slope
perm = stats.permutation_test((y,), stat, permutation_type="pairings", n_resamples=2000, random_state=0)
print(f"permutation p = {perm.pvalue:.4f}")
```
- **L4–L6** A small true slope plus heavy-tailed (Student-t, df = 3) noise — the kind of outliers real instruments produce.
- **L7–L8** Ordinary regression gives a slope, its standard error, and a p-value that assumes Gaussian residuals.
- **L9** The statistic is the fitted slope.
- **L10** `permutation_type="pairings"` shuffles y relative to t, destroying any real trend; the p-value is the fraction of shuffles with a slope at least as extreme. No distributional assumption needed.
- **L11** If both p-values agree, the conclusion is robust to the noise model; if they disagree, trust the permutation test.
:::
