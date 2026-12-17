---
title: Research Data & Tooling — HDF5, Formats, git, Jupyter
part: Part V · Scientific Python in Practice
focus: ★★ Important
time: 7 h
summary: Choosing a file format (text, JSON, npy/npz, HDF5, Parquet, Zarr, NetCDF); HDF5 with h5py — groups, datasets, attributes, chunking, compression, partial I/O; storing metadata and provenance; git for researchers (the mental model, everyday commands, branches, what not to commit, large files); Jupyter done well and turning notebooks into reproducible pipelines.
---

Results outlive the code that produced them. This module is about storing data so that you — or a referee in three years — can read it, trust it and reproduce it.

## 27.1 Choosing a format

| Format | Good for | Avoid when |
|---|---|---|
| CSV / text | small tables, human-readable exchange | large numeric arrays (slow, loses precision unless careful) |
| JSON / TOML / YAML | configuration, metadata, small nested records | big arrays |
| `.npy` / `.npz` | NumPy arrays, quick and exact | sharing with non-Python tools; partial reads of `.npz` |
| **HDF5** (`h5py`) | large hierarchical numeric data, partial I/O, metadata, compression | many concurrent writers |
| **Parquet** (`pyarrow`) | large tables, typed columns, fast analytics | multidimensional arrays |
| **Zarr** | chunked arrays in cloud/object storage, parallel writes | tiny files |
| **NetCDF4** (`xarray`) | labelled gridded data (climate, spectroscopy), built on HDF5 | non-gridded data |
| pickle | short-lived caches between your own scripts | archives, anything untrusted (unpickling runs code!) |

```python
import io, json
import numpy as np

a = np.linspace(0, 1, 7) ** 3
buf = io.BytesIO()
np.savez_compressed(buf, energies=a, kpts=np.eye(3))      # several arrays in one exact binary file
buf.seek(0)
with np.load(buf) as z:
    print(z.files, np.array_equal(z["energies"], a))

print(repr(float(f"{a[1]:.6g}")), "vs exact", repr(float(a[1])))       # text rounding loses information
print(json.dumps({"material": "Fe", "E_eV": a.tolist()[:2], "converged": True}))
```

:::warn Never unpickle untrusted data
`pickle.load` can execute arbitrary code embedded in the file. Use pickle only for your own temporary caches. For archives use HDF5, npz, JSON or Parquet. Load `.npy` with the default `allow_pickle=False`.
:::

:::quiz multi
Which formats preserve float64 values exactly?
- [x] `.npy` / `.npz`
- [x] HDF5 datasets with dtype float64
- [ ] CSV written with `"%.6g"`
- [x] Parquet float64 columns
> Text is exact only with enough digits: `%.17g` always round-trips, and `repr` gives the *shortest* string (≤ 17 digits) that does — still slow and large.
:::

## 27.2 HDF5 with h5py: groups, datasets, attributes

An HDF5 file is a **filesystem in a file**: groups (folders) contain datasets (n-D typed arrays) and both carry attributes (small metadata).

```python
import io
import numpy as np
import h5py

buf = io.BytesIO()                                   # in-memory file; normally h5py.File("results.h5", "w")
with h5py.File(buf, "w") as f:
    f.attrs["code"] = "my_dft_postproc 1.4.0"
    f.attrs["created"] = "2026-12-17T10:00:00Z"
    for mat, E in [("Fe", -8.31), ("Ni", -5.57)]:
        g = f.create_group(f"materials/{mat}")
        g.attrs["E_total_eV"] = E
        bands = g.create_dataset("bands", data=np.random.default_rng(0).normal(size=(200, 18)),
                                 chunks=(50, 18), compression="gzip", compression_opts=4)
        bands.attrs["units"] = "eV"
        bands.attrs["dims"] = ["kpoint", "band"]

with h5py.File(buf, "r") as f:
    f.visit(print)                                    # walk the hierarchy
    ds = f["materials/Fe/bands"]
    print(ds.shape, ds.dtype, ds.chunks, ds.compression, dict(ds.attrs))
    print(ds[10:12, :3].round(3))                    # partial read: only the needed chunks are loaded
    print(f["materials/Ni"].attrs["E_total_eV"], f.attrs["code"])
```

- **Chunking** stores the dataset in tiles; reads and writes touch only the needed tiles, and compression works per chunk. Choose chunks that match your access pattern (e.g. one k-point's bands per row block).
- Datasets can be **resizable** (`maxshape=(None, 18)`) for appending results as a simulation runs.
- Slicing a dataset (`ds[...]`) returns a NumPy array; the dataset object itself stays on disk.

:::quiz single
You store a (10⁶, 64) dataset and almost always read single **rows**. Which chunk shape fits best?
- [ ] `(10**6, 1)` — one column per chunk
- [x] Something like `(1024, 64)` — blocks of whole rows
- [ ] No chunking ever helps
- [ ] `(1, 1)`
> Reading one row from column-shaped chunks would touch 64 chunks; row-block chunks touch one. Also avoid tiny chunks — per-chunk overhead dominates.
:::

## 27.3 Metadata and provenance

A number without its context is useless. Store alongside the data:

- **Units** and dimension names for every array.
- **Parameters** that produced it (the full config, e.g. as a JSON string attribute).
- **Code version**: package version and `git rev-parse HEAD` (plus a dirty flag).
- **Environment**: Python/NumPy versions, host, date (UTC, ISO 8601).
- **Inputs**: checksums of input files (Module 23's `hashlib`).

```python
import json, platform, sys, hashlib, datetime as dt
import numpy as np

def provenance(config: dict, inputs: dict[str, bytes]) -> dict:
    return {
        "created_utc": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "python": sys.version.split()[0],
        "numpy": np.__version__,
        "platform": platform.platform(terse=True),
        "config": json.dumps(config, sort_keys=True),
        "inputs_sha256": {name: hashlib.sha256(data).hexdigest()[:16] for name, data in inputs.items()},
    }

meta = provenance({"ecut": 500, "kgrid": [12, 12, 1]}, {"POSCAR": b"Fe\n1.0\n2.87 0 0\n"})
print(json.dumps(meta, indent=1)[:400])
```

:::quiz multi
Which provenance items let someone reproduce a result years later?
- [x] The exact configuration/parameters
- [x] The code version (git commit hash) and whether the working tree had uncommitted changes
- [x] Checksums of the input files
- [ ] The colour of the plot
> A commit hash with uncommitted changes is not reproducible — record the dirty flag too.
:::

## 27.4 git for researchers

git records **snapshots** (commits) of your project. Each commit has a hash, a parent, an author and a message. Branches are just movable names pointing at commits.

```text
working tree  --git add-->  staging area (index)  --git commit-->  repository (history)
                                                         |
                                       git push / git pull <-> remote (GitHub, GitLab)
```

```bash
git init                         # or: git clone https://github.com/you/project.git
git status                       # what changed?
git diff                         # line-by-line changes not yet staged
git add src/analysis.py          # stage specific files (avoid blind "git add .")
git commit -m "Fit Tc with bounded curve_fit; add chi2 report"
git log --oneline --graph -10    # recent history
git switch -c try-new-mixing     # a branch for an experiment
git switch main && git merge try-new-mixing
git restore file.py              # discard unstaged changes to a file
git revert <hash>                # undo a commit safely by adding a new one
git tag -a paper-v1 -m "Code used for PRB submission"
git push origin main --tags
```

**What to commit:** source code, small configs, scripts that make figures, the environment file (`pyproject.toml`, `environment.yml`), tests, documentation.
**What not to commit:** large data (use HDF5 on a data store + checksums, or git-LFS / DVC), generated outputs, secrets (API keys, passwords), virtual environments, `__pycache__`. List them in `.gitignore`.

```text
# .gitignore
__pycache__/
*.pyc
.venv/
*.h5
results/
.ipynb_checkpoints/
.env
```

:::warn Secrets live forever in history
Deleting a committed API key in a later commit leaves it in the history and on every clone. Rotate (revoke) the key immediately; then rewrite history if needed.
:::

:::quiz single
You want to mark the exact code used for a paper so you can reproduce Figure 3 later. Best practice?
- [ ] Copy the folder to `project_final_v2_REALLY_final`
- [x] Commit everything and create an annotated tag (e.g. `git tag -a paper-v1`), and record the commit hash in the figure metadata
- [ ] Email the code to yourself
- [ ] Rely on memory
> Tags are stable, human-readable names for commits; archive the tagged release on Zenodo to get a DOI.
:::

:::quiz multi
Which belong in `.gitignore` for a typical research repo?
- [x] `.venv/`
- [x] `__pycache__/`
- [ ] `pyproject.toml`
- [x] large generated `*.h5` results
> The environment *specification* is committed; the environment itself is not.
:::

## 27.5 Jupyter done well

Notebooks are excellent for exploration, teaching and presenting. They become dangerous when they are the only home of research logic: hidden state from out-of-order execution, huge diffs, untestable code.

**Habits that keep notebooks honest:**

1. **Restart & Run All** before trusting or sharing a notebook. If it fails, the results were never reproducible.
2. Keep real logic in an importable package (`src/mypkg/…`, Modules 16 and 22); the notebook only calls it. Use `%load_ext autoreload` and `%autoreload 2` while developing.
3. Put parameters in one cell at the top (tools like `papermill` can then run the notebook with different parameters).
4. Strip outputs before committing (`nbstripout`), or pair notebooks with plain scripts (`jupytext`), so diffs stay readable.
5. Useful magics: `%timeit`, `%prun`, `%%time`, `%debug` (post-mortem), `%matplotlib inline`.

```python
import ast

notebook_cells = [
    "x = 2",
    "y = x * 10",
    "x = 5",          # re-run later, out of order
    "print(y)",       # shows 20, though re-running top to bottom would also give 20 ... until you edit cell 2
]
state = {}
for order in ([0, 1, 2, 3], [0, 2, 1, 3]):          # two execution orders of the same notebook
    ns = {}
    for i in order:
        exec(compile(ast.parse(notebook_cells[i]), "<cell>", "exec"), ns)
    state[tuple(order)] = ns["y"]
print(state, "<- same cells, different results: hidden state")
```

:::quiz single
A colleague's notebook produces a key figure, but "Restart & Run All" raises `NameError` in cell 14. What does that tell you?
- [ ] Jupyter is broken
- [x] The figure depended on state created by cells that were deleted, edited or run out of order — the result is not reproducible as the notebook stands
- [ ] Cell 14 should be run first
- [ ] Nothing important
> Treat "runs top to bottom on a fresh kernel" as the minimum bar for any notebook whose output you use.
:::

## 27.6 From notebook to pipeline

A reproducible project layout:

```text
project/
├── pyproject.toml            # package + dependencies (Module 16)
├── src/project/              # importable, tested code
├── scripts/run_scan.py       # CLI entry points (argparse/typer)
├── scripts/make_figures.py   # reads results, writes figures (Module 25)
├── configs/scan_fe.toml      # parameters, versioned
├── tests/                    # pytest (Module 15)
├── notebooks/explore.ipynb   # exploration only; imports src/
└── data/ (ignored)           # raw/ and processed/, with checksums recorded
```

Each stage reads inputs, writes outputs with provenance, and can be re-run independently. Workflow tools (`make`, `snakemake`, `nextflow`, `AiiDA` for materials science) add dependency tracking and caching.

:::quiz single
Why put the figure-making code in a separate script that reads saved results?
- [ ] Matplotlib requires it
- [x] Restyling a figure should not require re-running an expensive calculation, and the figure becomes reproducible from archived data
- [ ] Scripts are faster than notebooks
- [ ] It is required by git
> Separate *compute* from *present*.
:::

## Practice exercises (auto-graded)

Write code in the editor and press **▶ Run tests** — tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

:::exercise Round-trip arrays with metadata (npz + JSON)
Write `save_result(arrays, meta)` that returns `bytes` of an `.npz` containing every array in the dict `arrays` **plus** an entry `"__meta__"` holding `json.dumps(meta)`; and `load_result(blob)` that returns `(arrays_dict, meta_dict)` exactly. Do not use pickle (`allow_pickle` must stay False).
```python starter
import io, json
import numpy as np

def save_result(arrays, meta):
    return b""

def load_result(blob):
    return {}, {}
```
```python solution
import io, json
import numpy as np

def save_result(arrays, meta):
    buf = io.BytesIO()
    np.savez_compressed(buf, __meta__=np.array(json.dumps(meta)), **arrays)
    return buf.getvalue()

def load_result(blob):
    with np.load(io.BytesIO(blob), allow_pickle=False) as z:
        meta = json.loads(str(z["__meta__"]))
        arrays = {k: z[k] for k in z.files if k != "__meta__"}
    return arrays, meta
```
```python tests
import numpy as np
arr = {"E": np.linspace(-1, 1, 7), "k": np.arange(6).reshape(2, 3)}
meta = {"material": "Fe", "ecut": 500, "kgrid": [12, 12, 1]}
blob = save_result(arr, meta)
assert isinstance(blob, bytes) and len(blob) > 0
a2, m2 = load_result(blob)
assert m2 == meta
assert set(a2) == {"E", "k"} and all(np.array_equal(a2[k], arr[k]) for k in arr)
assert "pickle" not in __SOURCE__.replace("allow_pickle=False", "")
```
:::

:::exercise Summarise an HDF5 tree
Write `h5_summary(f)` that takes an open `h5py.File` and returns a sorted list of strings, one per **dataset**, formatted `"path shape dtype"` — e.g. `"materials/Fe/bands (200, 18) float64"`. Use `visititems`.
```python starter
def h5_summary(f):
    return []
```
```python solution
import h5py

def h5_summary(f):
    out = []
    def visit(name, obj):
        if isinstance(obj, h5py.Dataset):
            out.append(f"{name} {obj.shape} {obj.dtype}")
    f.visititems(visit)
    return sorted(out)
```
```python tests
import io, h5py, numpy as np
buf = io.BytesIO()
with h5py.File(buf, "w") as f:
    f.create_dataset("a/x", data=np.zeros((3, 2)))
    f.create_dataset("a/b/y", data=np.arange(4, dtype=np.int32))
    f.create_group("empty")
    f.attrs["note"] = "attrs are not datasets"
    res = h5_summary(f)
assert res == ["a/b/y (4,) int32", "a/x (3, 2) float64"], res
```
:::

## Module project: an archival results store

**Goal.** Write a small `ResultsStore` class over HDF5 that (1) creates one group per run with a resizable, chunked, compressed dataset for a growing time series; (2) appends blocks of data as a simulation progresses; (3) stores the config and provenance as attributes; (4) lists runs with their parameters; and (5) verifies integrity by storing and re-checking a SHA-256 of each dataset's bytes.

:::answer Full solution with explanation
```python
import io, json, hashlib, datetime as dt
import numpy as np
import h5py

class ResultsStore:
    def __init__(self, fileobj, mode="a"):
        self.f = h5py.File(fileobj, mode)

    def new_run(self, name, config, n_obs):
        g = self.f.create_group(f"runs/{name}")
        g.attrs["config"] = json.dumps(config, sort_keys=True)
        g.attrs["created_utc"] = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
        g.create_dataset("series", shape=(0, n_obs), maxshape=(None, n_obs), dtype="f8",
                         chunks=(256, n_obs), compression="gzip", compression_opts=4)
        return g

    def append(self, name, block):
        ds = self.f[f"runs/{name}/series"]
        n0 = ds.shape[0]
        ds.resize(n0 + len(block), axis=0)
        ds[n0:] = block

    def seal(self, name):
        ds = self.f[f"runs/{name}/series"]
        ds.attrs["sha256"] = hashlib.sha256(np.ascontiguousarray(ds[...]).tobytes()).hexdigest()

    def verify(self, name):
        ds = self.f[f"runs/{name}/series"]
        return hashlib.sha256(np.ascontiguousarray(ds[...]).tobytes()).hexdigest() == ds.attrs["sha256"]

    def runs(self):
        return {n: json.loads(g.attrs["config"]) for n, g in self.f["runs"].items()}

    def close(self):
        self.f.close()

buf = io.BytesIO()
store = ResultsStore(buf, "w")
rng = np.random.default_rng(0)
for T in (300, 600):
    name = f"md_T{T}"
    store.new_run(name, {"T_K": T, "dt_fs": 1.0, "steps": 1000}, n_obs=3)
    for _ in range(4):
        store.append(name, rng.normal(T, 5, size=(250, 3)))
    store.seal(name)
print(store.runs())
print(store.f["runs/md_T600/series"].shape, store.verify("md_T600"))
store.f["runs/md_T600/series"][5, 0] += 1e-9
print("after tampering:", store.verify("md_T600"))
store.close()
```

- **L5–L7** The store wraps an `h5py.File`; any path or file-like object works (here an in-memory buffer so it runs in the browser).
- **L9–L15** `new_run` creates `runs/<name>`, stores the config as **canonical JSON** (`sort_keys=True` so the same config always gives the same string), a UTC timestamp, and an empty dataset with `maxshape=(None, n_obs)` — unlimited rows. Resizable datasets must be chunked; 256-row chunks with gzip suit appending and row-block reads.
- **L17–L21** `append` grows the dataset along axis 0 and writes the new block into the tail — a simulation can call this every N steps without holding the history in memory.
- **L23–L25** `seal` computes a SHA-256 of the dataset contents (contiguous bytes, so the hash is defined independently of chunk layout) and stores it as an attribute.
- **L27–L29** `verify` recomputes and compares — detects bit-rot or accidental edits.
- **L31–L32** `runs` returns `{name: config}` by decoding each group's JSON attribute.
- **L37–L45** Two runs, each receiving four 250-row blocks (1000 rows total), then sealed.
- **L46–L47** The listing shows both configs; the shape is `(1000, 3)` and verification passes.
- **L48–L49** Changing a single value by 10⁻⁹ makes verification fail — integrity checks catch changes far below what you would notice by eye.
:::

## Challenge problems

**Challenge 1 — Precision loss in text.** Show that writing float64 values to CSV with `"%.6g"` and reading them back loses information, then show the minimal format that guarantees an exact round trip.

:::answer Solution
```python
import io
import numpy as np

x = np.random.default_rng(1).random(10_000)
for fmt in ("%.6g", "%.15g", "%.17g"):
    buf = io.StringIO()
    np.savetxt(buf, x, fmt=fmt)
    y = np.loadtxt(io.StringIO(buf.getvalue()))
    print(f"{fmt:6}  exact={np.array_equal(x, y)!s:5}  max rel err={np.max(np.abs(y - x) / x):.1e}  size={len(buf.getvalue())/1e3:.0f} kB")
```
- **L4** 10 000 random doubles.
- **L5–L8** Write and re-read with three precisions.
- **L9** `%.6g` loses ~10 digits (relative error ~10⁻⁶); `%.15g` is still not always exact; **17 significant digits** (`%.17g`) always round-trip an IEEE double; `repr` produces the *shortest* string (≤ 17 digits) that round-trips. Binary formats are exact *and* smaller.
:::

**Challenge 2 — Read a slab of a huge dataset without loading it.** Create a chunked HDF5 dataset of shape (4000, 4000) and compute the mean of rows 1000–1099 while reading only those rows; confirm via the dataset's chunk info how many chunks were touched.

:::answer Solution
```python
import io
import numpy as np
import h5py

buf = io.BytesIO()
with h5py.File(buf, "w") as f:
    ds = f.create_dataset("big", shape=(4000, 4000), dtype="f4", chunks=(100, 4000), compression="lzf")
    for i in range(0, 4000, 100):
        ds[i:i + 100] = np.full((100, 4000), i / 100, dtype="f4")
    slab = ds[1000:1100]
    print(slab.shape, float(slab.mean()))
    touched = {ds.id.get_chunk_info_by_coord((r, 0)).byte_offset for r in range(1000, 1100)}
    print("chunks touched:", len(touched), "of", ds.id.get_num_chunks())
```
- **L6** 64 MB of float32 if dense; chunks of 100 full rows, compressed with fast LZF.
- **L7–L8** Fill it chunk by chunk (each block constant = its chunk index), never holding the full array.
- **L9–L10** Slicing reads only the requested rows → 100 × 4000 floats; mean = 10.0 (chunk 10).
- **L11–L12** Ask HDF5 where each requested row is stored on disk: all 100 rows live in the same chunk (one distinct byte offset), so exactly **1 of 40** chunks was needed. A chunk layout aligned with the access pattern is the key to fast HDF5 I/O.
:::

**Challenge 3 — Is my working tree clean?** Write `git_state(repo)` that returns `(commit_hash, dirty)` by calling `git rev-parse HEAD` and `git status --porcelain` via `subprocess` (Module 23), returning `("unknown", True)` if git is unavailable or the directory is not a repository.

:::answer Solution
```python norun
import subprocess
from pathlib import Path

def git_state(repo: str | Path = ".") -> tuple[str, bool]:
    def run(*args):
        return subprocess.run(["git", *args], cwd=repo, capture_output=True, text=True, timeout=10, check=True).stdout.strip()
    try:
        head = run("rev-parse", "HEAD")
        dirty = bool(run("status", "--porcelain"))
    except (FileNotFoundError, subprocess.CalledProcessError, subprocess.TimeoutExpired):
        return "unknown", True
    return head, dirty

print(git_state("."))
```
- **L4** Accepts a path; returns the commit hash and a dirty flag.
- **L5–L6** A helper running git **with an argument list** (no shell), capturing text output, with a timeout and `check=True` so failures raise.
- **L8** `rev-parse HEAD` prints the full hash of the current commit.
- **L9** `status --porcelain` prints one line per modified/untracked file and nothing when clean — so any output means dirty.
- **L10–L11** git not installed (`FileNotFoundError`), not a repository (`CalledProcessError`) or hung (`TimeoutExpired`): report unknown and conservatively dirty.
- **L14** Store this pair in every results file's provenance (§27.3). (Marked not-runnable here because the browser has no git.)
:::
