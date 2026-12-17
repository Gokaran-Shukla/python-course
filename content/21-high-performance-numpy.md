---
title: High-Performance Scientific Python: NumPy Internals, Vectorisation, Numba
part: Part IV · Expert & Research Level
focus: ★★★ Core focus
time: 10 h
summary: The ndarray memory model (buffer, dtype, shape, strides), views vs copies, C/Fortran order and cache effects, broadcasting, ufuncs and avoiding temporaries, einsum, stride tricks, dtype and precision choices, numerical stability, the profiling-driven optimisation workflow, and compiling hot loops with Numba and Cython; scaling out with mpi4py.
---

Pure-Python loops run at about 10⁷ simple operations per second. Numerical research needs 10⁹–10¹². **NumPy** closes most of that gap by storing numbers in packed C arrays and running loops in compiled code. To use it at expert level, you need its memory model, exactly as you needed the list's in Module 7.

## 21.1 The ndarray: buffer + dtype + shape + strides

An `ndarray` is a **header** that describes how to interpret a contiguous **memory buffer**:

- `dtype`: the type and size of each element (`float64` is 8 bytes);
- `shape`: the length along each axis;
- `strides`: **how many bytes to jump** to move one step along each axis;
- `data`: a pointer to the first element, plus flags (C-contiguous, writeable, owns its data).

The address of element `[i, j]` is `data + i*strides[0] + j*strides[1]`.

```python
import numpy as np
a = np.arange(12, dtype=np.float64).reshape(3, 4)
print(a)
print("shape", a.shape, "strides", a.strides, "itemsize", a.itemsize, "nbytes", a.nbytes)
print("C-contiguous:", a.flags["C_CONTIGUOUS"], " owns data:", a.flags["OWNDATA"])
print("memory per element: 8 B  (vs ~32 B for a list of floats, Module 7)")
```

`a.strides == (32, 8)`: moving one row jumps 4 elements × 8 bytes, and moving one column jumps 8 bytes.

:::quiz single
For a C-ordered `float32` array of shape (10, 20), what are the strides?
- [ ] (20, 1)
- [x] (80, 4)
- [ ] (4, 80)
- [ ] (200, 10)
> One row is 20 elements × 4 bytes = 80 bytes, and one column step is 4 bytes.
:::

## 21.2 Views versus copies

Because an array is just a header over a buffer, many operations create a **view**: a new header over the **same memory**. That makes them O(1) and zero-copy, but it also creates **aliasing** (Module 5 again!).

| Creates a VIEW (shares memory) | Creates a COPY |
|---|---|
| basic slicing `a[1:, ::2]` | fancy (integer-array) indexing `a[[0, 2]]` |
| `reshape` (when possible), `ravel` (when possible) | boolean masks `a[a > 0]` |
| `.T`, `transpose`, `swapaxes` | `a.copy()`, `np.array(a)`, `flatten()` |
| `a.view(dtype)`, `np.newaxis`, `broadcast_to` | arithmetic results (`a + 1`) |

```python
import numpy as np
a = np.arange(10)
v = a[2:6]           # a view
c = a[[2, 3, 4, 5]]  # a copy (fancy indexing)
v[0] = 100
c[1] = -1
print(a)                                    # the view's write changed a; the copy's didn't
print(np.shares_memory(a, v), np.shares_memory(a, c), v.base is a)
t = a.reshape(2, 5).T                       # transpose: a view with swapped strides
print(t.strides, t.flags["C_CONTIGUOUS"], t.flags["F_CONTIGUOUS"])
```

:::warn The silent aliasing bug
`b = a[:100]; b -= b.mean()` modifies `a` too. If a function must not modify its input, take a `.copy()`. Conversely, views are how you process huge arrays without doubling memory.
:::

:::quiz multi
Which operations return a view that shares memory with `a` (a C-contiguous 2-D array)?
- [x] `a[::2, 1:]`
- [x] `a.T`
- [ ] `a[a > 0]`
- [ ] `a[[0, 1]]`
- [x] `a.reshape(-1)`
> Masks and integer-array indexing gather arbitrary elements, so the result must be a new buffer. Reshaping a contiguous array is always a view.
:::

## 21.3 Memory order, caches and why layout matters

CPUs fetch memory in **64-byte cache lines** (eight float64 values). Traversing memory **contiguously** uses every byte fetched. Striding across rows wastes most of each line. NumPy is C-ordered (row-major) by default; Fortran, MATLAB and Julia are column-major.

```python
import numpy as np, time
n = 2000
a = np.random.default_rng(0).random((n, n))

def bench(label, f, reps=3):
    best = min(timing(f) for _ in range(reps))
    print(f"{label:34} {best * 1e3:7.1f} ms")
def timing(f):
    t = time.perf_counter(); f(); return time.perf_counter() - t

bench("sum along rows (contiguous)", lambda: a.sum(axis=1))
bench("sum along cols (strided)", lambda: a.sum(axis=0))
bench("copy C-order", lambda: a.copy(order="C"))
bench("copy of transpose (gathers)", lambda: a.T.copy(order="C"))
```

(NumPy's reductions are smart enough to hide some of the difference. Explicit loops in C, Numba or Cython show it dramatically: often 5–20×.)

:::quiz single
For a C-ordered 2-D array, which loop order is cache-friendly in compiled code?
- [x] The outer loop over rows `i`, the inner loop over columns `j`
- [ ] The outer loop over columns, the inner loop over rows
- [ ] Both are identical
- [ ] Random order
> The innermost loop should walk the smallest stride, i.e. the last axis for C order.
:::

## 21.4 Vectorisation, ufuncs and broadcasting

**Vectorisation** means expressing whole-array operations, so that the loop runs in C. **ufuncs** (`np.add`, `np.exp`, `np.sqrt`…) apply element-wise and support `out=`, `where=` and `.reduce`/`.accumulate`/`.outer`.

```python
import numpy as np, time, math
x = np.linspace(0, 10, 1_000_000)

t = time.perf_counter(); y_py = [math.sin(v) * math.exp(-0.1 * v) for v in x]; t_py = time.perf_counter() - t
t = time.perf_counter(); y_np = np.sin(x) * np.exp(-0.1 * x); t_np = time.perf_counter() - t
print(f"python loop {t_py*1e3:.0f} ms, numpy {t_np*1e3:.1f} ms, speed-up {t_py/t_np:.0f}x, equal: {np.allclose(y_py, y_np)}")
```

**Broadcasting rules.** To combine arrays of different shapes, NumPy compares the shapes **from the right**. Two dimensions are compatible if they are equal or one of them is 1. Missing leading dimensions count as 1. The size-1 dimensions are virtually stretched, with **stride 0 and no copy**.

```python
import numpy as np
pos = np.array([[0.0, 0.0], [3.0, 4.0], [6.0, 8.0]])          # (N=3, 2)
diff = pos[:, None, :] - pos[None, :, :]                        # (3,1,2) - (1,3,2) -> (3,3,2)
dist = np.sqrt((diff ** 2).sum(axis=-1))                        # all pairwise distances
print(dist)
row = np.arange(3)[:, None]          # (3, 1)
col = np.arange(4)[None, :]          # (1, 4)
print(row * 10 + col)                # (3, 4) multiplication table, no loops
print(np.broadcast_to(np.arange(3), (1000, 3)).strides)   # stride 0: no memory used
```

:::quiz single
What is the shape of `np.ones((5, 1, 3)) + np.ones((4, 1))`?
- [ ] Error
- [x] (5, 4, 3)
- [ ] (5, 4, 1)
- [ ] (20, 3)
> Align from the right: (5,1,3) and (·,4,1), giving 3 vs 1 → 3, 1 vs 4 → 4, and 5 vs a missing dimension → 5.
:::

:::quiz multi
Which statements about vectorised NumPy code are true?
- [x] It moves the per-element loop from Python bytecode into compiled C
- [x] Broadcasting a size-1 axis uses stride 0 and allocates no extra memory for the input
- [ ] It always uses less memory than a Python loop
- [x] Intermediate results like `a * b` in `a * b + c` allocate temporary arrays
> Vectorised expressions can create large temporaries. §21.5 shows how to control them.
:::

## 21.5 Avoiding temporaries; in-place operations; einsum

`y = a * b + c` allocates a temporary for `a * b`, then another array for the result. For huge arrays, temporaries dominate the memory and the bandwidth. Options: in-place operators, `out=` arguments, `numexpr`, or a compiled loop (Numba).

```python
import numpy as np, tracemalloc
n = 2_000_000
rng = np.random.default_rng(1)
a, b, c = rng.random(n), rng.random(n), rng.random(n)

tracemalloc.start()
y = a * b + c                               # temporary + result
peak_naive = tracemalloc.get_traced_memory()[1]; tracemalloc.stop()

tracemalloc.start()
out = np.empty_like(a)
np.multiply(a, b, out=out)                   # write straight into out
out += c                                     # in place
peak_inplace = tracemalloc.get_traced_memory()[1]; tracemalloc.stop()
print(f"naive peak {peak_naive/1e6:.0f} MB, in-place peak {peak_inplace/1e6:.0f} MB, equal {np.allclose(y, out)}")
```

**`np.einsum`** expresses tensor contractions in index notation, which is exactly how physicists write them:

```python
import numpy as np
rng = np.random.default_rng(0)
A, B = rng.random((3, 4)), rng.random((4, 5))
v = rng.random(3)
T = rng.random((3, 3, 3))
print(np.allclose(np.einsum("ij,jk->ik", A, B), A @ B))          # matrix product
print(np.einsum("ii->", np.eye(3) * 2))                           # trace = 6
print(np.allclose(np.einsum("ijk,i,j->k", T, v, v), np.tensordot(np.tensordot(T, v, (0, 0)), v, (0, 0))))
M = rng.random((100, 3, 3)); x = rng.random((100, 3))
y = np.einsum("nij,nj->ni", M, x)                                 # 100 independent mat-vec products
print(y.shape, np.allclose(y[7], M[7] @ x[7]))
```

:::quiz single
How can you compute `out = a * b + c` without allocating a temporary for `a * b`?
- [ ] `out = (a * b) + c`
- [x] `np.multiply(a, b, out=out); out += c`
- [ ] `out = np.add(a * b, c)`
- [ ] It is impossible in NumPy
> `out=` writes the ufunc result into an existing array, and `+=` operates in place.
:::

## 21.6 Stride tricks: zero-copy windows

`numpy.lib.stride_tricks.sliding_window_view` creates overlapping windows **without copying** by reusing strides. That is useful for moving averages, convolutions and local features.

```python
import numpy as np
from numpy.lib.stride_tricks import sliding_window_view
signal = np.arange(10.0)
w = sliding_window_view(signal, 4)          # shape (7, 4), but it uses the same 80-byte buffer
print(w.shape, w.strides, np.shares_memory(w, signal))
print(w.mean(axis=1))                       # moving average, vectorised
img = np.arange(36.0).reshape(6, 6)
patches = sliding_window_view(img, (3, 3))  # (4, 4, 3, 3) patches for a 3x3 filter
print(patches.shape, patches.max(axis=(-2, -1))[0])   # max-filter, first row
```

:::warn Windows are read-only views
Writing to an overlapping view would modify several windows at once, so `sliding_window_view` returns read-only arrays. Use the raw `as_strided` only if you fully understand it: wrong strides read outside the buffer.
:::

## 21.7 dtypes, precision and numerical stability

```python
import numpy as np
for dt in (np.float16, np.float32, np.float64):
    info = np.finfo(dt)
    print(f"{dt.__name__:8} eps={info.eps:.1e}  max={info.max:.1e}  bytes={np.dtype(dt).itemsize}")
print(np.iinfo(np.int32).max, np.int32(2**31 - 1) + np.int32(1))   # fixed-width ints WRAP AROUND
x = np.full(10_000_000, 0.1, dtype=np.float32)
print("float32 naive cumulative sum:", np.cumsum(x)[-1], " pairwise sum:", x.sum(), " exact: 1000000")
```

- `np.sum` uses **pairwise summation** (error O(log n · ε)), but a running loop or `cumsum` accumulates O(n · ε).
- **float32** halves memory and is 2× faster on GPUs and in SIMD, but has only about 7 digits. Mixed precision (storing in float32, accumulating in float64) is a common compromise.
- Fixed-width **integers overflow silently** in NumPy, unlike Python ints. Choose `int64` for counters and indices.

:::quiz single
Why does `np.cumsum(float32_array)[-1]` differ much more from the exact sum than `float32_array.sum()`?
- [ ] cumsum has a bug
- [x] cumsum must add sequentially (error grows ~n·ε), while sum uses pairwise summation (error ~log n·ε)
- [ ] sum converts to float64 internally in all cases
- [ ] cumsum uses float16
> Summation order matters (Module 2). Pairwise and Kahan summation reduce accumulated rounding error.
:::

## 21.8 The optimisation workflow, Numba and Cython

**Workflow:** (1) make it correct, with tests; (2) **profile** to find the hot spot (cProfile, `line_profiler`, `py-spy`); (3) improve the **algorithm** first (O(n²) → O(n log n) beats any micro-optimisation); (4) vectorise with NumPy; (5) compile the remaining hot loops (Numba or Cython); (6) parallelise; (7) re-test and re-measure.

**Numba** JIT-compiles a subset of Python plus NumPy to machine code with LLVM. You get loop code at C speed with no build step:

```python norun
import numpy as np
from numba import njit, prange

@njit(cache=True, fastmath=True)
def lj_energy(pos, eps=1.0, sigma=1.0):
    n = pos.shape[0]
    e = 0.0
    for i in range(n):
        for j in range(i + 1, n):
            r2 = 0.0
            for k in range(3):
                d = pos[i, k] - pos[j, k]
                r2 += d * d
            s6 = (sigma * sigma / r2) ** 3
            e += 4 * eps * (s6 * s6 - s6)
    return e

@njit(parallel=True)
def row_norms(a):
    out = np.empty(a.shape[0])
    for i in prange(a.shape[0]):          # parallel loop over cores; releases the GIL
        out[i] = np.sqrt((a[i] ** 2).sum())
    return out
```

**Cython** compiles Python-like code with C type declarations into a C extension. It is ideal for wrapping C libraries and for code that must ship as compiled wheels:

```text
# energy.pyx    (build with: cythonize -i energy.pyx)
# cython: boundscheck=False, wraparound=False
def lj_energy(double[:, ::1] pos, double eps=1.0, double sigma=1.0):
    cdef Py_ssize_t i, j, k, n = pos.shape[0]
    cdef double e = 0.0, r2, d, s6
    for i in range(n):
        for j in range(i + 1, n):
            r2 = 0.0
            for k in range(3):
                d = pos[i, k] - pos[j, k]
                r2 += d * d
            s6 = (sigma * sigma / r2) ** 3
            e += 4 * eps * (s6 * s6 - s6)
    return e
```

**Scaling out** across nodes with MPI (`mpi4py`). Each rank computes its share, then the ranks reduce:

```python norun
# run: mpirun -n 4 python pi_mpi.py
from mpi4py import MPI
import numpy as np
comm = MPI.COMM_WORLD
rank, size = comm.Get_rank(), comm.Get_size()
N = 10_000_000
x = (np.arange(rank, N, size) + 0.5) / N          # a strided share of the midpoint samples
local = np.sum(4.0 / (1.0 + x * x)) / N
pi = comm.allreduce(local, op=MPI.SUM)
if rank == 0:
    print(f"pi ≈ {pi:.12f} with {size} ranks")
```

:::quiz multi
Which are sound performance-engineering practices?
- [x] Profile before optimising, so you optimise the actual hot spot
- [x] Prefer a better algorithm over micro-optimisations
- [x] Keep a test suite to check that optimised code still gives the same results
- [ ] Rewrite everything in C first
> Premature optimisation wastes effort and introduces bugs. Measure, change one thing, and measure again.
:::

## Practice exercises (auto-graded)

Write the code in the editor and press **▶ Run tests**. The tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

:::exercise Vectorise a pairwise computation
Write `pair_energy(pos, eps=1.0, sigma=1.0)`. It returns the total Lennard-Jones energy Σ_{i<j} 4ε[(σ/r)¹² − (σ/r)⁶] for an (N, 3) NumPy array, **with no Python loops** (no `for` or `while`). Use broadcasting.
```python starter
import numpy as np

def pair_energy(pos, eps=1.0, sigma=1.0):
    e = 0.0
    for i in range(len(pos)):
        for j in range(i + 1, len(pos)):
            r = np.linalg.norm(pos[i] - pos[j])
            e += 4 * eps * ((sigma / r) ** 12 - (sigma / r) ** 6)
    return e
```
```python solution
import numpy as np

def pair_energy(pos, eps=1.0, sigma=1.0):
    d = pos[:, None, :] - pos[None, :, :]
    r2 = np.einsum("ijk,ijk->ij", d, d)
    iu = np.triu_indices(len(pos), k=1)
    s6 = (sigma * sigma / r2[iu]) ** 3
    return float(np.sum(4 * eps * (s6 * s6 - s6)))
```
```python tests
import numpy as np
two = np.array([[0.0, 0, 0], [2 ** (1 / 6), 0, 0]])
assert abs(pair_energy(two) + 1.0) < 1e-12, "the LJ minimum is -eps at r = 2^(1/6) sigma"
rng = np.random.default_rng(0)
p = rng.random((30, 3)) * 5
ref = sum(4 * ((1 / np.linalg.norm(p[i] - p[j])) ** 12 - (1 / np.linalg.norm(p[i] - p[j])) ** 6)
          for i in range(30) for j in range(i + 1, 30))
assert abs(pair_energy(p) - ref) < 1e-9 * max(1, abs(ref))
assert "for " not in __SOURCE__ and "while" not in __SOURCE__, "no Python loops allowed"
```
:::

:::exercise Views, not copies
Write `every_other_row_view(a)`. It returns a **view** of every other row of a 2-D array (rows 0, 2, 4…), so that writing to the result changes `a`. Then write `standardise_inplace(a)`, which subtracts each column's mean and divides by its standard deviation **in place** (it returns None and allocates no new array of a's size for the result).
```python starter
import numpy as np

def every_other_row_view(a):
    return a[[i for i in range(0, len(a), 2)]]

def standardise_inplace(a):
    return (a - a.mean(0)) / a.std(0)
```
```python solution
import numpy as np

def every_other_row_view(a):
    return a[::2]

def standardise_inplace(a):
    a -= a.mean(axis=0)
    a /= a.std(axis=0)
```
```python tests
import numpy as np
a = np.arange(12.0).reshape(6, 2)
v = every_other_row_view(a)
assert np.shares_memory(a, v) and v.shape == (3, 2)
v[0, 0] = -1
assert a[0, 0] == -1
b = np.random.default_rng(1).normal(5, 3, (100, 4))
ident = id(b)
assert standardise_inplace(b) is None and id(b) == ident
assert np.allclose(b.mean(0), 0) and np.allclose(b.std(0), 1)
```
:::

## Module project: Lennard-Jones forces at three levels of performance

**Goal.** For N atoms in a periodic cubic box, compute the total Lennard-Jones energy and the forces (with the minimum-image convention and a cutoff) in three ways: (1) pure Python loops, (2) fully vectorised NumPy with broadcasting, (3) vectorised NumPy processed in **chunks** to bound memory. Verify that all three agree, check that the forces equal −∇E by finite differences, and time each version.

:::answer Full solution with explanation
```python
import numpy as np, time

def lj_python(pos, L, rc=2.5):
    n = len(pos)
    E, F = 0.0, [[0.0, 0.0, 0.0] for _ in range(n)]
    for i in range(n):
        for j in range(i + 1, n):
            d = [pos[i][k] - pos[j][k] for k in range(3)]
            d = [dk - L * round(dk / L) for dk in d]
            r2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2
            if r2 < rc * rc:
                s6 = (1.0 / r2) ** 3
                E += 4 * (s6 * s6 - s6)
                f = 24 * (2 * s6 * s6 - s6) / r2
                for k in range(3):
                    F[i][k] += f * d[k]
                    F[j][k] -= f * d[k]
    return E, np.array(F)

def lj_numpy(pos, L, rc=2.5):
    d = pos[:, None, :] - pos[None, :, :]
    d -= L * np.round(d / L)
    r2 = np.einsum("ijk,ijk->ij", d, d)
    np.fill_diagonal(r2, np.inf)
    mask = r2 < rc * rc
    s6 = np.where(mask, r2 ** -3.0, 0.0)
    E = 0.5 * np.sum(4 * (s6 * s6 - s6))
    f = np.where(mask, 24 * (2 * s6 * s6 - s6) / r2, 0.0)
    F = np.einsum("ij,ijk->ik", f, d)
    return E, F

def lj_chunked(pos, L, rc=2.5, chunk=64):
    n = len(pos)
    E, F = 0.0, np.zeros_like(pos)
    for start in range(0, n, chunk):
        block = pos[start:start + chunk]
        d = block[:, None, :] - pos[None, :, :]
        d -= L * np.round(d / L)
        r2 = np.einsum("ijk,ijk->ij", d, d)
        idx = np.arange(start, start + len(block))
        r2[idx - start, idx] = np.inf
        mask = r2 < rc * rc
        s6 = np.where(mask, r2 ** -3.0, 0.0)
        E += 0.5 * np.sum(4 * (s6 * s6 - s6))
        f = np.where(mask, 24 * (2 * s6 * s6 - s6) / r2, 0.0)
        F[start:start + len(block)] = np.einsum("ij,ijk->ik", f, d)
    return E, F

rng = np.random.default_rng(42)
n_side, a = 6, 1.6
grid = np.array([(i, j, k) for i in range(n_side) for j in range(n_side) for k in range(n_side)], float) * a
pos = grid + rng.normal(0, 0.05, grid.shape)
L = n_side * a

results = {}
for name, fn, arg in [("python", lj_python, pos.tolist()), ("numpy", lj_numpy, pos), ("chunked", lj_chunked, pos)]:
    t = time.perf_counter()
    results[name] = fn(arg, L)
    print(f"{name:8} N={len(pos)}  E={results[name][0]:.6f}  time {1e3 * (time.perf_counter() - t):8.1f} ms")
E0, F0 = results["numpy"]
print("all agree:", all(np.isclose(r[0], E0) and np.allclose(r[1], F0) for r in results.values()))

h, i, k = 1e-6, 5, 1
p_plus, p_minus = pos.copy(), pos.copy()
p_plus[i, k] += h; p_minus[i, k] -= h
numeric = -(lj_numpy(p_plus, L)[0] - lj_numpy(p_minus, L)[0]) / (2 * h)
print(f"force check: analytic {F0[i, k]:.6f}  finite-difference {numeric:.6f}")
print(f"net force ≈ 0 (Newton's 3rd law): {np.abs(F0.sum(axis=0)).max():.2e}")
```

- **L3–L18** The reference implementation, written for clarity. It is a double loop over pairs, O(N²) Python operations, which is slow but easy to verify.
- **L9** The **minimum-image convention**: wrap each separation component into [−L/2, L/2], so every atom interacts with the nearest periodic image of each other atom.
- **L12–L13** Lennard-Jones in reduced units (ε = σ = 1): E = 4(r⁻¹² − r⁻⁶). Using s6 = r⁻⁶ avoids square roots entirely.
- **L14–L17** The force on i is f·d with f = 24(2r⁻¹² − r⁻⁶)/r². Newton's third law gives j the opposite force.
- **L20–L30** Fully vectorised. Broadcasting builds the (N, N, 3) separation tensor (L21).
- **L23** `einsum("ijk,ijk->ij")` computes the squared norms without a (N, N, 3) temporary for `d**2`.
- **L24** Infinity on the diagonal removes self-interaction. `r2**-3` then gives 0 there.
- **L25–L26** The cutoff mask. `np.where` zeroes the pairs beyond rc.
- **L27** Every pair appears twice in the full matrix (i,j and j,i), hence the factor ½.
- **L28–L29** Contract the pair forces with the separation vectors in one call: Fᵢ = Σⱼ fᵢⱼ dᵢⱼ.
- **L32–L47** The chunked version computes the same thing a block of rows at a time. The memory goes from O(N²) to O(chunk·N), which is essential for large N (at N = 50 000, the full tensor would need 60 GB).
- **L40–L41** Remove the self-pairs: in the block, row `r` corresponds to atom `start + r`.
- **L49–L53** The test system: a slightly perturbed simple-cubic lattice of 216 atoms in a periodic box. A fixed seed makes it reproducible.
- **L55–L59** Run all three versions and time them. At N = 216, NumPy is already several times faster than pure Python, and the gap grows with N (100× or more for thousands of atoms, as the Python loop's per-pair overhead dominates). The chunked version is as fast or faster, because its smaller blocks fit in cache, and it uses bounded memory.
- **L60–L61** Differential testing: all three agree to floating-point tolerance.
- **L63–L67** A **gradient check**: the analytic force must equal −∂E/∂x by central differences. This is the standard validation for any force field or ML potential.
- **L68** Newton's third law: the total force on a periodic system must vanish, giving about 1e-13.
:::

## Challenge problems

**Challenge 1: The strides puzzle.** For `a = np.arange(24, dtype=np.int16).reshape(2, 3, 4)`, predict `a.strides`, `a[:, ::2, 1:].strides`, `a.transpose(2, 0, 1).strides` and whether each is contiguous. Then verify, and explain why `a.transpose(2, 0, 1).reshape(-1)` must copy.

:::answer Solution
```python
import numpy as np
a = np.arange(24, dtype=np.int16).reshape(2, 3, 4)
for name, x in [("a", a), ("a[:, ::2, 1:]", a[:, ::2, 1:]), ("a.transpose(2,0,1)", a.transpose(2, 0, 1))]:
    print(f"{name:20} shape={x.shape} strides={x.strides} C-contig={x.flags['C_CONTIGUOUS']}")
r = a.transpose(2, 0, 1).reshape(-1)
print("reshape of transpose shares memory?", np.shares_memory(r, a))
```
- **L2** int16 is 2 bytes. For shape (2, 3, 4), the strides are (3·4·2, 4·2, 2) = **(24, 8, 2)**. The array is C-contiguous.
- **L3–L4** The slice `[:, ::2, 1:]` keeps the axis-0 stride (24), **doubles** the axis-1 stride (16, because it takes every other row) and keeps the last stride (2), offsetting the start by one element. The strides are (24, 16, 2) and it is not contiguous. A transpose only permutes the strides, giving (2, 24, 8): no copy, and also not contiguous.
- **L5** Flattening requires elements that are evenly spaced in memory in the **new** logical order. After the transpose, consecutive logical elements jump by 24 bytes, then 8, irregularly. No single stride can describe the flat sequence, so NumPy **must copy**. `shares_memory` prints False.
:::

**Challenge 2: Pairwise distances without memory blow-up.** Computing all N×N distances for N = 20 000 with broadcasting would need 20 000² × 3 × 8 B ≈ 9.6 GB. Compute the **nearest-neighbour distance** of every point in chunks using the identity |x−y|² = |x|² + |y|² − 2x·y (a matrix product), and compare it with brute force for a small N.

:::answer Solution
```python
import numpy as np

def nearest_neighbour(X, chunk=1024):
    sq = np.einsum("ij,ij->i", X, X)
    out = np.empty(len(X))
    for s in range(0, len(X), chunk):
        B = X[s:s + chunk]
        d2 = sq[s:s + chunk, None] + sq[None, :] - 2.0 * (B @ X.T)
        np.maximum(d2, 0, out=d2)
        rows = np.arange(len(B))
        d2[rows, s + rows] = np.inf
        out[s:s + chunk] = np.sqrt(d2.min(axis=1))
    return out

rng = np.random.default_rng(0)
X = rng.random((3000, 3))
fast = nearest_neighbour(X, chunk=500)
brute = np.sqrt(((X[:, None] - X[None]) ** 2).sum(-1) + np.diag(np.full(len(X), np.inf))).min(1)
print(np.allclose(fast, brute), fast[:3])
```
- **L4** Precompute the squared norms |xᵢ|² once, in O(N).
- **L7–L8** For a block of rows, the distance matrix (chunk × N) comes from one **matrix multiplication** `B @ X.T`, which runs through BLAS at near-peak FLOPs. That is far faster than broadcasting the differences.
- **L9** Rounding can make tiny distances slightly negative. Clamp them at 0, in place, to avoid NaN from sqrt.
- **L10–L11** Exclude each point's distance to itself.
- **L12** Keep only the minimum per row. The memory is O(chunk · N) instead of O(N²).
- **L17–L18** It agrees with the brute-force broadcast for N = 3000. For millions of points, use a k-d tree (`scipy.spatial.cKDTree`), which takes O(N log N).
:::

**Challenge 3: Kahan summation vs float32.** Implement compensated (Kahan) summation and show that it recovers the float32 sum of 10⁶ copies of 0.1 far more accurately than naive sequential accumulation.

:::answer Solution
```python
import numpy as np

def naive_sum(xs):
    s = np.float32(0)
    for x in xs:
        s = np.float32(s + x)
    return s

def kahan_sum(xs):
    s = np.float32(0)
    c = np.float32(0)
    for x in xs:
        y = np.float32(x - c)
        t = np.float32(s + y)
        c = np.float32((t - s) - y)
        s = t
    return s

xs = np.full(200_000, 0.1, dtype=np.float32)
exact = 200_000 * float(np.float32(0.1))
for name, f in [("naive", naive_sum), ("kahan", kahan_sum), ("np.sum (pairwise)", np.sum)]:
    v = float(f(xs))
    print(f"{name:18} {v:14.4f}  rel. error {abs(v - exact) / exact:.1e}")
```
- **L3–L7** Naive accumulation in float32. Once `s` is large, adding 0.1 loses most of its bits, and the error grows linearly with n.
- **L11** `c` holds the **running compensation**: the low-order bits lost in previous additions.
- **L13** Subtract the previously lost part from the next term.
- **L14** Add. The large `s` absorbs `y`, rounding off its low bits.
- **L15** `(t - s) - y` recovers exactly the part of `y` that didn't make it into `t`, negated. Algebraically this is 0; in floating point it captures the rounding error.
- **L16** Carry the sum forward. The compensation is applied in the next iteration.
- **L19–L23** Kahan's relative error is close to float32's ε (about 1e-7) regardless of n, while the naive error is orders of magnitude larger. NumPy's pairwise summation sits in between, at O(log n · ε). We use 200 000 elements to keep the pure-Python loops fast.
:::
