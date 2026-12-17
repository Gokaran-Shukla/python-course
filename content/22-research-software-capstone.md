---
title: Research Software Engineering and Capstone
part: Part IV · Expert & Research Level
focus: ★★★ Capstone
time: 8 h
summary: Turning scripts into trustworthy research software. Project structure, reproducibility (seeds, pinned environments, provenance), testing numerical code (tolerances, convergence-order tests, golden files), documentation, continuous integration, data formats, citation and FAIR principles. The capstone is a complete, tested mini molecular-dynamics engine that uses every skill from the course.
---

Research code has two extra requirements beyond ordinary software: **results must be reproducible**, and **correctness must be demonstrated** (a wrong figure in a paper is worse than a crash). This module distils good practice, then you build a capstone project that draws on all 21 previous modules.

## 22.1 From notebook to package

Notebooks are excellent for exploration and for presenting results, but poor for logic that must be tested, reused and reviewed: hidden state, cells run out of order, no imports, git-unfriendly JSON. The professional pattern:

```text
my-project/
├── pyproject.toml          # metadata, dependencies, entry points (Module 16)
├── src/mdlite/             # importable, tested library code
│   ├── __init__.py
│   ├── potentials.py
│   ├── integrators.py
│   └── cli.py
├── tests/                  # pytest suite (Module 15)
├── notebooks/              # analysis and figures that IMPORT the package
├── data/README.md          # where the raw data lives (not in git if large), with checksums
├── CITATION.cff            # how to cite the software
├── LICENSE                 # MIT/BSD/GPL; no license means nobody may legally reuse the code
└── .github/workflows/ci.yml
```

:::quiz single
Where should the core numerical logic of a research project live?
- [ ] In the first cells of a Jupyter notebook
- [x] In an importable, tested package (e.g. `src/mypkg/`); notebooks import it for analysis and figures
- [ ] In a single giant script with global variables
- [ ] In the README
> Separating library code from exploration makes it testable, reusable and reviewable.
:::

:::quiz multi
Why prefer a `src/` layout with `pip install -e .` over importing scripts from the working directory?
- [x] Tests import the installed package, catching missing files or bad package configuration
- [x] Code is importable from anywhere (notebooks, scripts, other projects)
- [ ] It makes the code run faster
- [x] Dependencies are declared in `pyproject.toml` and installed with the package
> The src layout prevents accidentally importing the un-installed source tree.
:::

## 22.2 Reproducibility: seeds, environments, provenance

Three things must be pinned for someone (including future you) to reproduce a result: **code version**, **environment** and **inputs, including random seeds**.

```python
import hashlib, json, platform, sys, time, random
import numpy as np

def provenance(params: dict) -> dict:
    """Metadata to store next to every result file."""
    return {
        "timestamp_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "python": sys.version.split()[0],
        "numpy": np.__version__,
        "platform": platform.platform(),
        "params": params,
        "params_sha256": hashlib.sha256(json.dumps(params, sort_keys=True).encode()).hexdigest()[:16],
        # in a real project also: git commit hash (subprocess.run(["git", "rev-parse", "HEAD"]))
    }

params = {"seed": 1234, "temperature": 1.0, "steps": 1000}
rng = np.random.default_rng(params["seed"])        # pass Generator objects around; avoid global np.random state
child_rngs = rng.spawn(4)                           # independent, reproducible streams for parallel workers (NumPy ≥ 1.25)
print(json.dumps(provenance(params), indent=1)[:400])
print([round(float(r.random()), 6) for r in child_rngs])
```

:::tip Golden rules of reproducible computation
1. Seed every RNG explicitly, and record the seed.
2. Use `np.random.default_rng(seed)` Generators, not the legacy global `np.random.seed`.
3. Pin your environment (`requirements.txt` with versions, `uv.lock`, or `environment.yml`).
4. Save the provenance next to every output.
5. Never edit raw data by hand. Scripts transform raw → processed.
6. Expect floating-point results to differ at the last bits across machines and thread counts (Module 21), and compare with tolerances.
:::

:::quiz multi
Which practices improve reproducibility?
- [x] Recording the git commit, package versions and parameters with each result
- [x] Using explicit seeded `Generator` objects passed to functions
- [ ] Relying on the global random state set somewhere at import time
- [x] Spawning independent child generators for parallel workers
> Hidden global state is the enemy of reproducibility, especially with parallelism.
:::

:::quiz single
Which practice best makes a stochastic simulation reproducible?
- [ ] Calling `np.random.seed(42)` somewhere in a module
- [x] Creating one `np.random.default_rng(seed)` from a recorded seed and passing it (or spawned children) explicitly to every function that draws random numbers
- [ ] Using `time.time()` as the seed
- [ ] Avoiding random numbers
> Explicit generator objects make the random stream part of the function's inputs, and the seed is saved with the results.
:::

## 22.3 Testing numerical code

Numerical code needs special kinds of tests:

| Test type | What it checks | Example |
|---|---|---|
| analytic | matches a known closed form | harmonic oscillator x(t) = cos ωt |
| conservation | a physical invariant | energy drift in NVE MD < tolerance |
| symmetry | the expected invariance | forces sum to zero; rotation invariance of energies |
| **convergence order** | the error shrinks at the theoretical rate | halving dt reduces Verlet error ~4× (order 2) |
| gradient check | forces = −∇E | central finite differences (Module 21) |
| golden / regression | output unchanged versus a stored reference | compare with saved arrays, within a tolerance |
| differential | agrees with an independent implementation | pure-Python vs NumPy versions (Module 21) |

**Convergence-order test**, the most powerful verification tool for discretised methods:

```python
import math

def verlet_oscillator(dt, t_end=10.0, omega=1.0):
    x, v = 1.0, 0.0
    a = -omega ** 2 * x
    for _ in range(round(t_end / dt)):
        x += v * dt + 0.5 * a * dt * dt
        a_new = -omega ** 2 * x
        v += 0.5 * (a + a_new) * dt
        a = a_new
    return x

errors = []
dts = [0.1, 0.05, 0.025, 0.0125]
for dt in dts:
    errors.append(abs(verlet_oscillator(dt) - math.cos(10.0)))
orders = [math.log(errors[i] / errors[i + 1], 2) for i in range(len(errors) - 1)]
print("errors:", [f"{e:.2e}" for e in errors])
print("observed order:", [round(o, 3) for o in orders], "-> expected 2")
assert all(abs(o - 2) < 0.1 for o in orders)
```

If the observed order is 1 instead of 2, there is a bug, even when the plots "look fine". Reviewers trust convergence tests far more than eyeballed figures.

:::quiz single
Halving the time step reduces the error of a method by a factor of ~8. What is its order of accuracy?
- [ ] 2
- [x] 3
- [ ] 8
- [ ] 1/8
> error ∝ dtᵖ, so the ratio 2ᵖ = 8 gives p = 3.
:::

:::quiz multi
Good tests for numerical code include…
- [x] Comparisons against analytic results in limiting cases
- [x] Checks of conserved quantities and symmetries (energy, momentum, invariance)
- [x] Convergence-order tests (error shrinks as h^p when the step is refined)
- [ ] `assert result == 0.30000000000000004`
> Compare floats with tolerances (`np.allclose`, `pytest.approx`), never exact equality of computed values.
:::

## 22.4 Documentation, style and code review

- **Docstrings** (NumPy style) on every public function: a summary, the parameters with **units**, the return values, any exceptions raised, and a short example. Tools such as Sphinx and mkdocstrings turn them into websites.
- **Type hints** plus `mypy` (Module 15).
- **Formatting and linting**: `ruff format` and `ruff check`. They end style debates and catch bugs such as unused variables and shadowed builtins.
- **Code review**: every change is read by someone else. Small pull requests, clear descriptions.

```python
def kinetic_energy(masses, velocities):
    """Total kinetic energy of a set of particles.

    Parameters
    ----------
    masses : array_like, shape (N,)
        Particle masses in amu.
    velocities : array_like, shape (N, 3)
        Velocities in Å/fs.

    Returns
    -------
    float
        Kinetic energy in amu·Å²/fs² (multiply by 103.6427 for eV).

    Examples
    --------
    >>> kinetic_energy([1.0], [[1.0, 0.0, 0.0]])
    0.5
    """
    import numpy as np
    m, v = np.asarray(masses, float), np.asarray(velocities, float)
    return float(0.5 * np.sum(m[:, None] * v * v))

import doctest
print(doctest.testmod(verbose=False))      # the docstring example IS a test
```

:::quiz single
What does `doctest` do with the `>>>` lines in a docstring?
- [ ] Ignores them
- [x] Runs them and checks that the output matches the text below them
- [ ] Converts them to type hints
- [ ] Publishes them to PyPI
> Executable documentation stays correct, because it is tested.
:::

:::quiz single
In code review of research software, which comment is most valuable?
- [ ] "Rename `x` to `xx`."
- [x] "This loop mixes units: `E` is in eV here but Hartree in `relax()`; please convert at the boundary and add a test."
- [ ] "I would have used tabs."
- [ ] "Looks good."
> Prioritise correctness, units, numerical stability and tests over style — let formatters (ruff/black) handle style.
:::

## 22.5 Continuous integration and releases

A CI workflow runs the tests on every push and pull request, across Python versions and operating systems:

```yaml
# .github/workflows/ci.yml
name: CI
on: [push, pull_request]
jobs:
  test:
    runs-on: ${{ matrix.os }}
    strategy:
      matrix:
        os: [ubuntu-latest, macos-latest]
        python: ["3.10", "3.12", "3.13"]
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with: { python-version: "${{ matrix.python }}" }
      - run: python -m pip install -e ".[dev]"
      - run: ruff check . && mypy src
      - run: pytest -q --cov=mdlite
```

Releases: semantic versioning (MAJOR.MINOR.PATCH), a changelog, a git tag, a wheel built with `python -m build`, upload to PyPI, and an archived **Zenodo DOI** so the software is citable. Add a `CITATION.cff` file so GitHub shows a "Cite this repository" button.

**Data formats:** CSV/JSON for small tables, **HDF5** (`h5py`) or **Zarr** for large n-dimensional arrays with metadata and partial reads, and **Parquet** for big tables. Store units and provenance as attributes.

**FAIR principles:** research outputs should be **F**indable (a DOI, metadata), **A**ccessible (an open repository), **I**nteroperable (standard formats, documented units) and **R**eusable (a license, provenance, tests).

:::quiz multi
Which belong in a healthy research-software release process?
- [x] Tests running automatically in CI on several Python versions
- [x] Semantic versioning and a changelog
- [x] A citable archive (e.g. a Zenodo DOI) and a CITATION.cff
- [ ] Emailing zip files of the code to collaborators
> Automation and citability make your software trustworthy and creditable.
:::

:::quiz multi
What should a CI pipeline for a scientific package do on every push?
- [x] Run the test suite on several Python versions/operating systems
- [x] Run linters and type checks
- [x] Build the package (and docs) to catch packaging errors
- [ ] Run the full 3-day production simulation
> Keep CI fast; run expensive validation on a schedule or before releases.
:::

## Practice exercises (auto-graded)

Write the code in the editor and press **▶ Run tests**. The tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

:::exercise Observed convergence order
Write `observed_order(errors, hs)`. It estimates the convergence order p from pairs of consecutive (error, step size) values, using p = log(e₁/e₂)/log(h₁/h₂). It returns the list of estimates rounded to 2 decimals.
```python starter
def observed_order(errors, hs):
    return []
```
```python solution
import math

def observed_order(errors, hs):
    return [round(math.log(errors[i] / errors[i + 1]) / math.log(hs[i] / hs[i + 1]), 2)
            for i in range(len(errors) - 1)]
```
```python tests
hs = [0.1, 0.05, 0.025]
assert observed_order([h ** 2 for h in hs], hs) == [2.0, 2.0]
assert observed_order([3 * h ** 4 for h in hs], hs) == [4.0, 4.0]
assert observed_order([1e-3, 5e-4], [0.2, 0.1]) == [1.0]
```
:::

:::exercise Reproducible random streams
Write `make_streams(seed, n)`. It returns `n` independent NumPy `Generator` objects derived from one seed, using `np.random.SeedSequence(seed).spawn(n)`. Calling it again with the same seed must reproduce exactly the same streams, and different streams must differ.
```python starter
import numpy as np

def make_streams(seed, n):
    return [np.random.default_rng() for _ in range(n)]
```
```python solution
import numpy as np

def make_streams(seed, n):
    return [np.random.default_rng(s) for s in np.random.SeedSequence(seed).spawn(n)]
```
```python tests
import numpy as np
a = [g.random(3) for g in make_streams(42, 4)]
b = [g.random(3) for g in make_streams(42, 4)]
assert all(np.array_equal(x, y) for x, y in zip(a, b)), "same seed must reproduce the streams"
assert not np.array_equal(a[0], a[1]), "streams must differ from each other"
assert len(make_streams(1, 7)) == 7
```
:::

## Capstone project: `mdlite`, a tested molecular-dynamics engine

**Specification.** Build a compact but **research-grade** MD engine for Lennard-Jones particles in a periodic box, combining skills from the whole course:

| Requirement | Skills (module) |
|---|---|
| `SimConfig` frozen dataclass with validation | dataclasses, exceptions (13, 15) |
| Vectorised LJ forces with minimum image and cutoff | NumPy, broadcasting (21) |
| Velocity-Verlet integrator + velocity-rescaling thermostat | algorithms, numerics (11, 13) |
| Streaming observables (energy, temperature) with Welford statistics | generators, stability (2, 12) |
| Memory-bounded trajectory (ring buffer of frames) | deque, memory (9, 17) |
| Atomic checkpoint to JSON + resume | files, atomic writes (16) |
| Reproducible seeded initial velocities, provenance | §22.2 |
| Tests: energy conservation (NVE), zero net force, momentum conservation, thermostat reaches the target T, resume = continuous run | testing (15, §22.3) |

:::answer Full capstone solution with explanation
```python
import json, math, os, tempfile
from collections import deque
from dataclasses import dataclass, asdict
import numpy as np

@dataclass(frozen=True)
class SimConfig:
    n_side: int = 4
    density: float = 0.8
    temperature: float = 1.0
    dt: float = 0.004
    rc: float = 2.5
    thermostat: bool = False
    seed: int = 1
    def __post_init__(self):
        if self.n_side < 2 or self.density <= 0 or self.dt <= 0 or self.temperature < 0:
            raise ValueError(f"invalid config: {self}")

class System:
    def __init__(self, cfg: SimConfig):
        self.cfg = cfg
        n = cfg.n_side ** 3
        self.L = (n / cfg.density) ** (1 / 3)
        g = np.arange(cfg.n_side) * (self.L / cfg.n_side)
        self.x = np.array(np.meshgrid(g, g, g, indexing="ij")).reshape(3, -1).T.copy()
        rng = np.random.default_rng(cfg.seed)
        v = rng.normal(0.0, math.sqrt(cfg.temperature), (n, 3))
        v -= v.mean(axis=0)
        self.v = v * math.sqrt(cfg.temperature / self.temperature_of(v))
        self.f, self.pe = self.forces()
        self.step_count = 0

    @staticmethod
    def temperature_of(v):
        n = len(v)
        return float(np.sum(v * v) / (3 * n - 3))

    def forces(self):
        d = self.x[:, None, :] - self.x[None, :, :]
        d -= self.L * np.round(d / self.L)
        r2 = np.einsum("ijk,ijk->ij", d, d)
        np.fill_diagonal(r2, np.inf)
        mask = r2 < self.cfg.rc ** 2
        s6 = np.where(mask, r2 ** -3.0, 0.0)
        rc6 = self.cfg.rc ** -6
        shift = 4 * (rc6 * rc6 - rc6)
        pe = 0.5 * np.sum(np.where(mask, 4 * (s6 * s6 - s6) - shift, 0.0))
        fmag = np.where(mask, 24 * (2 * s6 * s6 - s6) / r2, 0.0)
        return np.einsum("ij,ijk->ik", fmag, d), float(pe)

    def step(self):
        dt = self.cfg.dt
        self.v += 0.5 * dt * self.f
        self.x = (self.x + dt * self.v) % self.L
        self.f, self.pe = self.forces()
        self.v += 0.5 * dt * self.f
        if self.cfg.thermostat:
            self.v *= math.sqrt(self.cfg.temperature / self.temperature_of(self.v))
        self.step_count += 1

    def observables(self):
        ke = 0.5 * float(np.sum(self.v * self.v))
        return {"step": self.step_count, "pe": self.pe, "ke": ke, "etot": self.pe + ke,
                "T": self.temperature_of(self.v)}

    def run(self, n_steps, every=10):
        for _ in range(n_steps):
            self.step()
            if self.step_count % every == 0:
                yield self.observables()

    def checkpoint(self, path):
        state = {"config": asdict(self.cfg), "step": self.step_count, "x": self.x.tolist(), "v": self.v.tolist()}
        fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path) or ".", suffix=".tmp")
        with os.fdopen(fd, "w") as fh:
            json.dump(state, fh)
        os.replace(tmp, path)

    @classmethod
    def restore(cls, path):
        with open(path) as fh:
            st = json.load(fh)
        sys_ = cls(SimConfig(**st["config"]))
        sys_.x, sys_.v = np.array(st["x"]), np.array(st["v"])
        sys_.step_count = st["step"]
        sys_.f, sys_.pe = sys_.forces()
        return sys_

class Welford:
    def __init__(self):
        self.n, self.mean, self.m2 = 0, 0.0, 0.0
    def add(self, x):
        self.n += 1
        d = x - self.mean
        self.mean += d / self.n
        self.m2 += d * (x - self.mean)
    @property
    def std(self):
        return math.sqrt(self.m2 / (self.n - 1)) if self.n > 1 else float("nan")

def test_nve_energy_conservation():
    s = System(SimConfig(temperature=0.8, dt=0.002))
    e0 = s.observables()["etot"]
    drift = max(abs(o["etot"] - e0) for o in s.run(500, every=10))
    assert drift / abs(e0) < 5e-3, drift
    return f"max |ΔE|/|E| = {drift / abs(e0):.1e}"

def test_newton_third_law_and_momentum():
    s = System(SimConfig())
    assert np.abs(s.f.sum(axis=0)).max() < 1e-10
    list(s.run(100))
    assert np.abs(s.v.sum(axis=0)).max() < 1e-10
    return "net force and total momentum ≈ 0"

def test_thermostat_reaches_target():
    s = System(SimConfig(temperature=2.0, thermostat=True))
    stats = Welford()
    for o in s.run(300, every=5):
        stats.add(o["T"])
    assert abs(stats.mean - 2.0) < 1e-9
    return f"<T> = {stats.mean:.4f}"

def test_checkpoint_resume_matches_continuous_run():
    a = System(SimConfig(seed=7))
    list(a.run(200))
    b = System(SimConfig(seed=7))
    list(b.run(100))
    path = os.path.join(tempfile.mkdtemp(), "ckpt.json")
    b.checkpoint(path)
    c = System.restore(path)
    list(c.run(100))
    assert np.allclose(a.x, c.x) and np.allclose(a.v, c.v)
    return "resume reproduces the continuous trajectory"

def test_bad_config():
    try:
        SimConfig(dt=-1)
    except ValueError:
        return "invalid config rejected"
    raise AssertionError("no error")

for t in [test_nve_energy_conservation, test_newton_third_law_and_momentum, test_thermostat_reaches_target,
          test_checkpoint_resume_matches_continuous_run, test_bad_config]:
    print(f"PASS {t.__name__:46} {t()}")

sim = System(SimConfig(n_side=4, temperature=1.2, dt=0.004))
window = deque(maxlen=5)
for obs in sim.run(400, every=40):
    window.append(obs)
    print(f"step {obs['step']:4}  E_tot {obs['etot']:9.4f}  T {obs['T']:.3f}")
print("frames kept in ring buffer:", len(window))
```

**Line by line:**

- **L6–L17** A **frozen dataclass** config (Module 13). Validation in `__post_init__` raises a clear `ValueError` (Module 15). Frozen means a running simulation's parameters can't change by accident, and it is hashable.
- **L19–L31** The system set-up. **L23** derives the box length from the number density ρ = N/L³. **L24–L25** place the atoms on a simple-cubic lattice with `meshgrid`, then reshape to (N, 3) (Module 21). `.copy()` guarantees an owned, contiguous array.
- **L26–L29** Reproducible Maxwell–Boltzmann velocities from a **seeded Generator** (§22.2). **L28** removes the centre-of-mass drift. **L29** rescales to exactly the target temperature.
- **L30** Compute the initial forces, which velocity Verlet needs before the first step.
- **L33–L36** The instantaneous temperature with 3N − 3 degrees of freedom (the momentum is fixed). In reduced units, k_B = m = 1.
- **L38–L49** Vectorised LJ forces, as in Module 21. **L45–L47** **shift** the potential so that it is zero at the cutoff, which removes the energy jump when pairs cross rc. Without it, NVE energy conservation is noticeably worse: a physics detail a good test would catch.
- **L51–L59** **Velocity Verlet** in kick–drift–kick form: a half kick, a drift with **periodic wrapping** (`% L`), new forces, another half kick. It is symplectic, so the energy has no secular drift (Module 13). **L57–L58** apply an optional simple velocity-rescaling thermostat. That is fine for equilibration; use Nosé–Hoover or Langevin for production sampling.
- **L61–L64** The observables as a dict: potential, kinetic and total energy, and temperature.
- **L66–L70** `run` is a **generator** (Module 12). The caller decides what to keep, so long runs don't accumulate memory.
- **L72–L77** An **atomic checkpoint** (Module 16): write to a temporary file in the same directory, then `os.replace`. Arrays become lists for JSON. For big systems, use HDF5.
- **L79–L87** `restore` is an alternative constructor (a classmethod). It rebuilds the config, overwrites the state, and **recomputes the forces** so the next step is consistent.
- **L89–L99** A streaming Welford accumulator (Module 2), with a property for the standard deviation.
- **L101–L106** **Conservation test**: in NVE, the total energy must stay constant to within a small relative drift.
- **L108–L113** **Symmetry tests**: Newton's third law means a zero net force, so the total momentum stays zero along the trajectory.
- **L115–L121** The thermostat test: with rescaling at every step, the mean T equals the target to machine precision.
- **L123–L133** **Checkpoint test**: 100 + 100 steps through a checkpoint must equal 200 continuous steps. JSON round-trips floats exactly (Python writes the shortest repr that reproduces the double).
- **L135–L140** Error-path test.
- **L142–L144** A mini test runner. In the real package these are pytest functions in `tests/`.
- **L146–L151** A demonstration run with a **bounded ring buffer** of recent frames (Module 9/17). The total energy is printed as a constant to about 3–4 digits, which is visible proof of correct integration.

**Turning it into a package:** move `SimConfig`, `System` and `Welford` into `src/mdlite/`, the tests into `tests/test_md.py`, and add a `cli.py` with argparse (`mdlite run --steps 10000 --temperature 1.2 --checkpoint ckpt.json`), the `pyproject.toml` from Module 16, the CI workflow from §22.5, and a `CITATION.cff`. You then have a publishable research-software project.
:::

## Challenge problems

**Challenge 1: A provenance decorator.** Write `@with_provenance(path)` that runs a function, then writes `{"result": ..., "provenance": {...}}` atomically to `path`, including the function name, its arguments, the Python and NumPy versions, the elapsed time and a hash of the function's source code (so that results computed with different code are distinguishable).

:::answer Solution
```python
import functools, hashlib, inspect, json, os, sys, tempfile, time
import numpy as np

def with_provenance(path):
    def deco(func):
        src_hash = hashlib.sha256(inspect.getsource(func).encode()).hexdigest()[:12]
        @functools.wraps(func)
        def wrapper(*args, **kwargs):
            t0 = time.perf_counter()
            result = func(*args, **kwargs)
            record = {"result": result, "provenance": {
                "function": func.__qualname__, "source_sha256": src_hash,
                "args": repr(args), "kwargs": repr(kwargs),
                "python": sys.version.split()[0], "numpy": np.__version__,
                "elapsed_s": round(time.perf_counter() - t0, 6)}}
            fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path))
            with os.fdopen(fd, "w") as f:
                json.dump(record, f, indent=1)
            os.replace(tmp, path)
            return result
        return wrapper
    return deco

out = os.path.join(tempfile.mkdtemp(), "pi.json")

@with_provenance(out)
def estimate_pi(n, seed=0):
    rng = np.random.default_rng(seed)
    p = rng.random((n, 2))
    return float(4 * np.mean((p ** 2).sum(1) < 1))

print(estimate_pi(100_000, seed=3))
print(open(out).read())
```
- **L6** Hash the function's **source code** at decoration time. If you edit the function, its results carry a different hash, so stale results can't be confused with new ones.
- **L7–L8** A standard decorator with `functools.wraps` (Module 14).
- **L9–L10** Time the call.
- **L11–L15** Build the provenance record. `repr` is used for the arguments so that any object can be recorded, even if it isn't JSON-serialisable.
- **L16–L19** An atomic write (Module 16).
- **L20** Return the result unchanged, so the decorator is transparent to callers.
- **L24–L28** Decorate a seeded Monte-Carlo π estimator. The printed JSON shows the result and its full provenance.
:::

**Challenge 2: Golden-file regression test.** Write `check_golden(name, array, rtol)` that saves the array to `golden/<name>.npy` on the first run, and on later runs compares with it, raising an informative `AssertionError` (with the maximum relative deviation and its index) on mismatch.

:::answer Solution
```python
import os, tempfile
import numpy as np

GOLDEN_DIR = tempfile.mkdtemp()

def check_golden(name, array, rtol=1e-10, atol=1e-12):
    path = os.path.join(GOLDEN_DIR, f"{name}.npy")
    array = np.asarray(array)
    if not os.path.exists(path):
        np.save(path, array)
        return "created"
    ref = np.load(path, allow_pickle=False)
    if ref.shape != array.shape:
        raise AssertionError(f"{name}: shape {array.shape} != golden {ref.shape}")
    if not np.allclose(array, ref, rtol=rtol, atol=atol):
        rel = np.abs(array - ref) / np.maximum(np.abs(ref), np.finfo(float).tiny)
        i = np.unravel_index(np.argmax(rel), rel.shape)
        raise AssertionError(f"{name}: max rel. deviation {rel[i]:.2e} at index {i} "
                             f"(got {array[i]!r}, golden {ref[i]!r})")
    return "matches"

x = np.linspace(0, 1, 50)
print(check_golden("spectrum", np.sin(x)))
print(check_golden("spectrum", np.sin(x) + 1e-14))
try:
    check_golden("spectrum", np.sin(x) * (1 + 1e-6 * (x > 0.5)))
except AssertionError as e:
    print("regression detected:", e)
```
- **L8–L11** On the first run, save the reference. In a real project the golden files are committed to git after a scientist has validated them.
- **L12** `allow_pickle=False` means loading can never execute code (Module 16's pickle warning).
- **L13–L14** A shape mismatch is a hard failure with a clear message.
- **L15–L19** Compare with a tolerance (never exact equality for floats, Module 2). On failure, report the **worst** relative deviation and its location, which is far more useful than "arrays differ". `np.maximum(…, tiny)` avoids division by zero.
- **L24–L25** Tiny rounding differences pass. A real change of 1e-6 in half the spectrum is caught and pinpointed.
:::

**Challenge 3: Verify a method's order automatically.** Write `observed_order(solver, exact, dts)` that returns the estimated convergence order from a sequence of halving step sizes, and use it to show that forward Euler is order 1 and RK4 is order 4 for dy/dt = −y.

:::answer Solution
```python
import math

def euler(f, y0, t_end, dt):
    y = y0
    for _ in range(round(t_end / dt)):
        y += dt * f(y)
    return y

def rk4(f, y0, t_end, dt):
    y = y0
    for _ in range(round(t_end / dt)):
        k1 = f(y); k2 = f(y + dt * k1 / 2); k3 = f(y + dt * k2 / 2); k4 = f(y + dt * k3)
        y += dt * (k1 + 2 * k2 + 2 * k3 + k4) / 6
    return y

def observed_order(solver, exact, dts):
    errs = [abs(solver(dt) - exact) for dt in dts]
    return [math.log(errs[i] / errs[i + 1]) / math.log(dts[i] / dts[i + 1]) for i in range(len(dts) - 1)]

f = lambda y: -y
dts = [0.2, 0.1, 0.05, 0.025]
for name, method in [("euler", euler), ("rk4", rk4)]:
    orders = observed_order(lambda dt: method(f, 1.0, 2.0, dt), math.exp(-2.0), dts)
    print(f"{name:5} observed orders {[round(p, 2) for p in orders]}")
```
- **L3–L7** Forward Euler: y ← y + dt·f(y). Its global error is O(dt).
- **L9–L14** Classical RK4: four slope evaluations, combined with weights 1-2-2-1. Its global error is O(dt⁴).
- **L16–L18** If err ≈ C·dtᵖ, then p = log(e₁/e₂) / log(dt₁/dt₂). This works for any refinement ratio, not just 2.
- **L20–L24** Integrate y′ = −y from y(0) = 1 to t = 2 (exact value e⁻²). The output shows about 1.0 for Euler and about 4.0 for RK4. Put this in CI: if someone breaks a coefficient in RK4, the order drops and the test fails, even though the results would still look plausible.
:::

## Where to go next

You now have the full toolkit, from first principles to research-grade engineering. **Part V** applies it to day-to-day science: the standard library (Module 23), pandas (24), Matplotlib figures (25), SciPy (26), research data, git and Jupyter (27), advanced typing and validation (28), and autodiff, GPUs and tensor frameworks (29). Beyond the course:

- **Read great code:** the CPython standard library (`collections`, `functools`, `heapq` are short and beautiful), NumPy, scikit-learn, ASE, pymatgen.
- **Contribute** to an open-source scientific package. Start with documentation or tests.
- **Specialise:** JAX or PyTorch for differentiable programming and ML potentials, Dask or Ray for distributed data, Rust (with PyO3) for safe native extensions, and GPU programming (CuPy, Numba CUDA).
- **Revisit** the Practice Arena regularly: spaced repetition of the quizzes cements the concepts.
