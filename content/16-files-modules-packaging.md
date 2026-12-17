---
title: Files, Modules, Packages and Environments
part: Part III · Pythonic Programming (Advanced)
focus: Professional practice
time: 5 h
summary: Text and binary file I/O, pathlib, CSV, JSON and pickle (with its security caveat), atomic writes; how import really works (sys.path, sys.modules, packages, relative imports, circular imports, __main__); virtual environments; pyproject.toml packaging; command-line interfaces with argparse.
---

Real programs read data, write results, and are split across modules and installed as packages. This module covers that infrastructure. Getting it right saves hours of "works on my machine" debugging.

## 16.1 Reading and writing files

```python
import os, tempfile
path = os.path.join(tempfile.mkdtemp(), "notes.txt")

with open(path, "w", encoding="utf-8") as f:        # 'w' truncates or creates; ALWAYS name the encoding
    f.write("line 1\n")
    print("line 2", file=f)                          # print can write to files
    f.writelines(["line 3\n", "line 4\n"])

with open(path, encoding="utf-8") as f:              # the default mode is 'r' (read text)
    for lineno, line in enumerate(f, 1):             # a file object is a lazy line iterator
        print(lineno, line.rstrip())

with open(path, "a", encoding="utf-8") as f:         # 'a' appends
    f.write("line 5\n")
with open(path, encoding="utf-8") as f:
    print(f.read().count("\n"), "lines;", os.path.getsize(path), "bytes")

with open(path, "rb") as f:                          # binary mode: bytes, no decoding
    head = f.read(6)
    f.seek(0, os.SEEK_END)
    print(head, f.tell())
```

| Mode | Meaning |
|---|---|
| `r` / `w` / `a` / `x` | read / write (truncate) / append / exclusive create (fails if the file exists) |
| `b` | binary (bytes) |
| `+` | read and write |
| `newline=""` | required for the `csv` module, which handles line endings itself |

:::warn Always use `with` and an explicit encoding
`with` guarantees the file is closed, even on errors (Module 14). The default encoding depends on the platform (cp1252 on some Windows systems), so `encoding="utf-8"` makes your code portable. Python 3.15 makes UTF-8 the default.
:::

:::quiz single
Which mode opens a file for writing but **fails** if it already exists, preventing accidental overwrites?
- [ ] `"w"`
- [ ] `"a"`
- [x] `"x"`
- [ ] `"r+"`
> Exclusive creation raises `FileExistsError` if the file exists. That makes it ideal for result files that must never be clobbered.
:::

## 16.2 pathlib: paths as objects

```python
from pathlib import Path
import tempfile

root = Path(tempfile.mkdtemp())
data = root / "runs" / "run_001"            # the / operator joins paths portably
data.mkdir(parents=True, exist_ok=True)
(data / "energy.dat").write_text("1 -10.5\n2 -10.7\n", encoding="utf-8")
(data / "log.txt").write_text("ok", encoding="utf-8")

p = data / "energy.dat"
print(p.name, p.stem, p.suffix, p.parent.name, p.exists(), p.is_file())
print(sorted(x.name for x in data.iterdir()))
print([str(x.relative_to(root)) for x in root.rglob("*.dat")])      # recursive glob
print(p.with_suffix(".csv").name, p.stat().st_size, "bytes")
print(p.read_text(encoding="utf-8").splitlines())
```

:::quiz multi
Which pathlib operations are correct?
- [x] `Path("a") / "b" / "c.txt"` builds a path
- [x] `p.suffix` of `data/run.tar.gz` is `".gz"`
- [x] `p.rglob("*.py")` finds files recursively
- [ ] `p.stem` of `data/run.tar.gz` is `"run"`
> `stem` strips only the last suffix, giving `"run.tar"`. Use `p.suffixes` to see all of them.
:::

## 16.3 CSV, JSON and pickle

```python
import csv, io, json

text = "element,Z,mass\nH,1,1.008\nC,6,12.011\nO,8,15.999\n"
rows = list(csv.DictReader(io.StringIO(text)))          # each row is a dict; values are STRINGS
print(rows[1], float(rows[1]["mass"]))

out = io.StringIO()
w = csv.DictWriter(out, fieldnames=["element", "Z"])
w.writeheader()
w.writerows({"element": r["element"], "Z": r["Z"]} for r in rows)
print(out.getvalue())

cfg = {"dt": 0.001, "steps": 10_000, "elements": ["Fe", "Ni"], "periodic": True, "note": None}
s = json.dumps(cfg, indent=2)
print(s)
print(json.loads(s) == cfg)
try:
    json.dumps({"t": (1, 2), "s": {1, 2}})
except TypeError as e:
    print("TypeError:", e)          # sets aren't JSON; tuples silently become lists
```

**JSON** is portable, human-readable and safe, but it only supports dicts, lists, strings, numbers, booleans and null. **pickle** serialises almost any Python object, but it is Python-only and **unsafe**:

:::warn Never unpickle untrusted data
Unpickling can execute **arbitrary code**: a crafted pickle can run `os.system(...)` when it is loaded. Only load pickles you created yourself. For data exchange, use JSON, CSV, Parquet, HDF5 (`h5py`) or NumPy's `.npy`/`.npz` (with `allow_pickle=False`).
:::

```python
import pickle
obj = {"array": [1.5, 2.5], "meta": ("run", 3), "set": {1, 2}}
blob = pickle.dumps(obj, protocol=pickle.HIGHEST_PROTOCOL)
print(len(blob), pickle.loads(blob) == obj)
```

:::quiz single
After `json.loads(json.dumps({"p": (1, 2)}))`, what is the value of `"p"`?
- [ ] `(1, 2)`
- [x] `[1, 2]`
- [ ] `"(1, 2)"`
- [ ] TypeError
> JSON has no tuple type. Tuples are written as arrays and read back as lists, so the round trip is lossy.
:::

## 16.4 Atomic writes and robust I/O

If a program crashes **while writing** a results file, you can be left with a truncated, corrupt file that silently poisons later analysis. The fix: write to a temporary file in the **same directory**, flush it to disk, then `os.replace()` it over the target. Replacement is atomic on POSIX and Windows.

```python
import json, os, tempfile
from pathlib import Path

def atomic_write_json(path, data):
    path = Path(path)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=path.name, suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=1)
            f.flush()
            os.fsync(f.fileno())          # force the bytes to disk before renaming
        os.replace(tmp, path)             # atomic: readers see the old file or the new one, never half of one
    except BaseException:
        os.unlink(tmp)
        raise

target = Path(tempfile.mkdtemp()) / "results.json"
atomic_write_json(target, {"energy": -153.219})
print(target.read_text())
```

:::quiz single
Why must the temporary file be created in the *same directory* as the target?
- [ ] For readability
- [x] `os.replace` is only atomic within one file system; across file systems it becomes a copy
- [ ] tempfile requires it
- [ ] To avoid permission errors
> A rename is atomic only when it stays on the same device. A cross-device move is a copy followed by a delete.
:::

## 16.5 How import works

`import mod` does the following:

1. Check **`sys.modules`**, the cache of already imported modules. If the module is there, bind the name and stop. This is why a module's top-level code runs **once**.
2. Otherwise, **find** it with the finders on `sys.meta_path`. They search the directories in **`sys.path`**: the script's directory, `PYTHONPATH`, the standard library, and `site-packages`.
3. **Load** it: create a module object, insert it into `sys.modules`, execute its code in the module's namespace, and bind the name.

```python
import sys, importlib, pathlib, tempfile

pkg_root = pathlib.Path(tempfile.mkdtemp())
(pkg_root / "geom").mkdir()
(pkg_root / "geom" / "__init__.py").write_text('from .vectors import norm\n__all__ = ["norm"]\nprint("geom initialised")\n')
(pkg_root / "geom" / "vectors.py").write_text("import math\ndef norm(v):\n    return math.sqrt(sum(x*x for x in v))\n")
sys.path.insert(0, str(pkg_root))

import geom                     # runs __init__.py, which runs a relative import of .vectors
import geom                     # cached in sys.modules: no second "initialised"
from geom.vectors import norm
print(geom.norm([3, 4]), norm is geom.norm, "geom.vectors" in sys.modules)
print(geom.__file__.endswith("__init__.py"), [p for p in sys.path[:1]] == [str(pkg_root)])
importlib.reload(geom)          # re-executes the module code (rarely needed outside the REPL)
```

**`if __name__ == "__main__":`** A module's `__name__` is `"__main__"` when it is run as a script, and its import name when it is imported. Guard the script-only code, so that importing the module (for tests, for instance) doesn't execute it:

```python norun
def main():
    ...
if __name__ == "__main__":
    main()
```

**Packages and relative imports.** A directory with `__init__.py` is a regular package. Inside it, `from .sibling import x` and `from ..parent import y` are relative imports, which only work inside packages. Run package code with `python -m package.module`, not `python package/module.py`.

:::warn Circular imports
If `a.py` imports `b` at the top and `b.py` imports `a` at the top, one of them sees a **partially initialised** module, and you get `ImportError` or `AttributeError`. Fixes: move the shared code into a third module, import inside the function that needs it, or import the module (`import a`) instead of names (`from a import f`).
:::

:::quiz single
A module's top-level `print` runs how many times if three different files `import` it?
- [x] Once
- [ ] Three times
- [ ] Zero times
- [ ] Once per function call
> After the first import, the module object is cached in `sys.modules`, and later imports just bind the cached object.
:::

:::quiz multi
Which statements about the import system are true?
- [x] `sys.path` lists the directories searched for modules
- [x] A file named `random.py` in your project directory can shadow the standard library's `random`
- [ ] Relative imports work in scripts run directly with `python file.py`
- [x] `__name__ == "__main__"` is True only for the module run as the program
> Shadowing is a classic beginner bug: never name your files after standard-library modules such as `random`, `math` or `test`. Relative imports require package context, e.g. `python -m pkg.mod`.
:::

## 16.6 Virtual environments and packaging

A **virtual environment** is an isolated directory with its own interpreter link and `site-packages`, so each project has its own dependency versions.

```bash norun
python3 -m venv .venv && source .venv/bin/activate     # create and activate
python -m pip install numpy==2.1.3 pytest               # pin versions for reproducibility
python -m pip freeze > requirements.txt                  # record the exact environment
# modern alternative: `uv venv && uv pip install -r requirements.txt` (much faster)
```

A modern package layout (the "src layout") with **`pyproject.toml`**:

```text
mytool/
├── pyproject.toml
├── README.md
├── src/mytool/__init__.py
├── src/mytool/core.py
├── src/mytool/cli.py
└── tests/test_core.py
```

```toml
[build-system]
requires = ["hatchling"]
build-backend = "hatchling.build"

[project]
name = "mytool"
version = "0.1.0"
requires-python = ">=3.10"
dependencies = ["numpy>=1.26"]

[project.optional-dependencies]
dev = ["pytest", "mypy"]

[project.scripts]
mytool = "mytool.cli:main"        # installs a `mytool` command on the PATH
```

`python -m pip install -e ".[dev]"` installs the package in **editable** mode: your source changes take effect immediately, and the `mytool` command works. `python -m build` creates the wheel and sdist for publishing to PyPI.

:::quiz single
What does `pip install -e .` do?
- [ ] Installs the package encrypted
- [x] Installs the project in editable/development mode, so imports point at your source tree and changes apply without reinstalling
- [ ] Installs only the executables
- [ ] Exports the environment
> Editable installs are the standard way to develop a package while using it.
:::

## 16.7 Command-line interfaces with argparse

```python
import argparse

def build_parser():
    p = argparse.ArgumentParser(prog="relax", description="Relax a structure.")
    p.add_argument("structure", help="input file (xyz)")
    p.add_argument("-n", "--steps", type=int, default=100, help="max steps (default: %(default)s)")
    p.add_argument("--fmax", type=float, default=0.05)
    p.add_argument("--method", choices=["bfgs", "fire"], default="bfgs")
    p.add_argument("-v", "--verbose", action="count", default=0)
    p.add_argument("--dry-run", action="store_true")
    return p

args = build_parser().parse_args(["water.xyz", "-n", "500", "--method", "fire", "-vv"])
print(args)
print(args.steps * 2, args.verbose, args.dry_run)
try:
    build_parser().parse_args(["x.xyz", "--method", "newton"])
except SystemExit:
    print("argparse rejected the invalid choice and exited (it printed a usage message to stderr)")
```

:::quiz single
What does `action="store_true"` do for an argparse option such as `--dry-run`?
- [x] The attribute is False by default and becomes True when the flag is present
- [ ] The option requires a value "true"
- [ ] It stores the string "--dry-run"
- [ ] It counts occurrences
> `action="count"` counts repeated flags, which is useful for `-v`/`-vv`/`-vvv` verbosity.
:::

## Practice exercises (auto-graded)

Write the code in the editor and press **▶ Run tests**. The tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

:::exercise Atomic JSON writer
Write `save_json(path, data)`. It writes JSON **atomically**: write to a temporary file in the same directory, then `os.replace` it over the target. If serialisation fails, the original file must be untouched and no temporary file may be left behind.
```python starter
import json

def save_json(path, data):
    with open(path, "w") as f:
        json.dump(data, f)
```
```python solution
import json, os, tempfile

def save_json(path, data):
    d = os.path.dirname(os.path.abspath(path))
    fd, tmp = tempfile.mkstemp(dir=d, suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f)
        os.replace(tmp, path)
    except BaseException:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise
```
```python tests
import os, json, tempfile
d = tempfile.mkdtemp(); p = os.path.join(d, "r.json")
save_json(p, {"a": 1})
assert json.load(open(p)) == {"a": 1}
try:
    save_json(p, {"bad": {1, 2}})
except TypeError:
    pass
assert json.load(open(p)) == {"a": 1}, "a failed save must not corrupt the existing file"
assert os.listdir(d) == ["r.json"], f"leftover files: {os.listdir(d)}"
```
:::

:::exercise Summarise a CSV with the csv module
Write `column_means(text)`. It takes CSV **text** with a header row, and returns a dict mapping each numeric column to its mean. A column counts as numeric if every non-empty value in it parses as a float. Ignore empty cells.
```python starter
def column_means(text):
    return {}
```
```python solution
import csv, io

def column_means(text):
    rows = list(csv.DictReader(io.StringIO(text)))
    out = {}
    for col in (rows[0].keys() if rows else []):
        vals = [r[col] for r in rows if r[col] not in ("", None)]
        try:
            nums = [float(v) for v in vals]
        except ValueError:
            continue
        if nums:
            out[col] = sum(nums) / len(nums)
    return out
```
```python tests
t = "name,T,E\na,300,-1.5\nb,310,\nc,320,-2.5\n"
assert column_means(t) == {"T": 310.0, "E": -2.0}
assert column_means("x,y\n") == {}
assert column_means('s,v\n"a,b",1\nc,3\n') == {"v": 2.0}, "quoted commas must be handled by csv"
```
:::

## Module project: `datasum`, a small, installable data-summary tool

**Goal.** Create a mini package in a temporary directory with this layout: `datasum/__init__.py`, `datasum/core.py` (`summarise(path)` returns the row count and the per-column mean, min and max for numeric CSV columns), and `datasum/cli.py` (argparse: `datasum FILE [--columns a,b] [--json]`). Make it runnable with `python -m datasum`, and write the `pyproject.toml`. Then run it on a generated CSV through a **subprocess**, exactly as a user would.

:::answer Full solution with explanation
```python
import pathlib, subprocess, sys, tempfile, textwrap

root = pathlib.Path(tempfile.mkdtemp())
pkg = root / "datasum"
pkg.mkdir()
(pkg / "__init__.py").write_text('__version__ = "0.1.0"\nfrom .core import summarise\n')
(pkg / "core.py").write_text(textwrap.dedent('''
    import csv, math

    def summarise(path, columns=None):
        stats, rows = {}, 0
        with open(path, newline="", encoding="utf-8") as f:
            for row in csv.DictReader(f):
                rows += 1
                for key, raw in row.items():
                    if columns and key not in columns:
                        continue
                    try:
                        x = float(raw)
                    except (TypeError, ValueError):
                        continue
                    s = stats.setdefault(key, {"n": 0, "sum": 0.0, "min": math.inf, "max": -math.inf})
                    s["n"] += 1; s["sum"] += x
                    s["min"] = min(s["min"], x); s["max"] = max(s["max"], x)
        return {"rows": rows, "columns": {k: {"mean": v["sum"] / v["n"], "min": v["min"], "max": v["max"]}
                                          for k, v in stats.items()}}
'''))
(pkg / "cli.py").write_text(textwrap.dedent('''
    import argparse, json, sys
    from .core import summarise

    def main(argv=None):
        p = argparse.ArgumentParser(prog="datasum", description="Summarise numeric CSV columns.")
        p.add_argument("file")
        p.add_argument("--columns", type=lambda s: set(s.split(",")), default=None)
        p.add_argument("--json", action="store_true")
        a = p.parse_args(argv)
        try:
            res = summarise(a.file, a.columns)
        except FileNotFoundError:
            print(f"datasum: no such file: {a.file}", file=sys.stderr)
            return 2
        if a.json:
            print(json.dumps(res, indent=1))
        else:
            print(f"{res['rows']} rows")
            for col, s in res["columns"].items():
                print(f"  {col:>6}: mean={s['mean']:.4g} min={s['min']:.4g} max={s['max']:.4g}")
        return 0
'''))
(pkg / "__main__.py").write_text("import sys\nfrom .cli import main\nsys.exit(main())\n")
(root / "pyproject.toml").write_text(textwrap.dedent('''
    [build-system]
    requires = ["hatchling"]
    build-backend = "hatchling.build"
    [project]
    name = "datasum"
    version = "0.1.0"
    requires-python = ">=3.10"
    [project.scripts]
    datasum = "datasum.cli:main"
'''))
csv_path = root / "md.csv"
csv_path.write_text("step,T,E,label\n" + "".join(f"{i},{300 + i % 7},{-10 - i / 100},run\n" for i in range(50)))

def run(*args):
    r = subprocess.run([sys.executable, "-m", "datasum", *args], cwd=root, capture_output=True, text=True)
    return r.returncode, r.stdout + r.stderr

print(run(str(csv_path)))
print(run(str(csv_path), "--columns", "E", "--json")[1])
print(run("missing.csv"))
```

- **L3–L5** Create the package directory in a scratch location, so the demo never touches your files.
- **L6** `__init__.py` defines the package version and re-exports the public API (`from datasum import summarise`).
- **L7–L27** `core.py` holds the pure logic, with no printing or argument parsing, so it is easy to test. It streams through the CSV row by row in constant memory (Module 12). Non-numeric values such as `"run"` are skipped through EAFP (Module 15).
- **L22** `setdefault` creates each column's accumulators the first time that column has a numeric value.
- **L28–L49** `cli.py` is a thin adapter: parse the arguments, call the core, format the output. `main(argv=None)` accepts an argument list, which makes it testable without a subprocess. Errors go to **stderr** with a non-zero exit code, as Unix tools are expected to behave.
- **L35** A custom `type=` converter turns `"a,b"` into a set.
- **L51** `__main__.py` makes `python -m datasum` work. `sys.exit(main())` propagates the return code to the shell.
- **L52–L62** The `pyproject.toml`. After `pip install -e .`, the `[project.scripts]` table would create a `datasum` command.
- **L63–L64** Generate the test data: 50 rows with three numeric columns and one text column.
- **L66–L68** Run the tool as a real subprocess with `cwd=root`, so that `datasum` is importable from the current directory, exactly as a user would. Capture its stdout and stderr.
- **L70–L72** Expect `(0, '50 rows ...')` for the text summary, a JSON document for `--columns E --json`, and `(2, 'datasum: no such file: missing.csv')` for the error path.
:::

## Challenge problems

**Challenge 1: Disk-usage report.** Write `du(path, top=5)` that walks a directory tree with pathlib and returns the `top` largest files and the total size per file extension. It must not crash on files that disappear or are unreadable.

:::answer Solution
```python
import heapq, tempfile
from collections import Counter
from pathlib import Path

def du(path, top=5):
    sizes, by_ext = [], Counter()
    for p in Path(path).rglob("*"):
        try:
            if p.is_file() and not p.is_symlink():
                size = p.stat().st_size
            else:
                continue
        except OSError:
            continue
        sizes.append((size, str(p.relative_to(path))))
        by_ext[p.suffix.lower() or "<none>"] += size
    return heapq.nlargest(top, sizes), by_ext.most_common()

root = Path(tempfile.mkdtemp())
for name, n in [("a.dat", 5000), ("b.dat", 100), ("sub/c.log", 3000), ("sub/deep/d.txt", 10), ("README", 42)]:
    f = root / name
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_bytes(b"x" * n)
largest, ext = du(root, top=3)
print(largest)
print(ext)
```
- **L7** `rglob("*")` walks the whole tree lazily.
- **L8–L14** Every file-system call can fail (a race with deletion, permissions), so wrap them in `try/except OSError`, which is the common base class (§15.1). Skipping symlinks avoids double counting and infinite loops.
- **L15** Store (size, path) tuples. Tuples compare by size first.
- **L16** A Counter accumulates the bytes per extension. Files without a suffix are grouped under `<none>`.
- **L17** `heapq.nlargest` returns the top k in O(n log k) without sorting everything (Module 9).
- **L19–L23** Build a test tree with known sizes. The output lists `a.dat` (5000), `sub/c.log` (3000), `b.dat` (100), and `.dat` as the largest extension total.
:::

**Challenge 2: Layered configuration.** Implement `load_config(defaults, file_path, env, cli)` with precedence **CLI > environment variables (prefixed `APP_`) > JSON file > defaults**. Values from the environment arrive as strings, so convert them to the type of the default.

:::answer Solution
```python
import json, os, tempfile
from collections import ChainMap

def coerce(value, like):
    if isinstance(like, bool):
        return value.lower() in ("1", "true", "yes", "on")
    return type(like)(value)

def load_config(defaults, file_path=None, env=None, cli=None):
    file_cfg = {}
    if file_path and os.path.exists(file_path):
        with open(file_path, encoding="utf-8") as f:
            file_cfg = json.load(f)
    env = os.environ if env is None else env
    env_cfg = {k[4:].lower(): coerce(v, defaults[k[4:].lower()])
               for k, v in env.items() if k.startswith("APP_") and k[4:].lower() in defaults}
    cli_cfg = {k: v for k, v in (cli or {}).items() if v is not None}
    return dict(ChainMap(cli_cfg, env_cfg, file_cfg, defaults))

defaults = {"dt": 0.001, "steps": 1000, "verbose": False, "method": "verlet"}
path = os.path.join(tempfile.mkdtemp(), "cfg.json")
with open(path, "w") as f:
    json.dump({"steps": 5000, "method": "euler"}, f)
print(load_config(defaults, path, env={"APP_DT": "0.002", "APP_VERBOSE": "true", "HOME": "/x"}, cli={"method": "rk4", "steps": None}))
```
- **L4–L7** Environment variables are always strings. `coerce` converts them using the default's type. `bool("false")` would be True, so booleans are parsed explicitly.
- **L10–L13** The file layer is optional: a missing file simply contributes nothing.
- **L14** Inject the environment as an argument for testability. It defaults to the real `os.environ`.
- **L15–L16** Strip the `APP_` prefix, keep only the known keys, and coerce the types.
- **L17** For CLI values, `None` means "not given", so it doesn't override the lower layers.
- **L18** `ChainMap` looks up keys layer by layer, in order: the first mapping that has the key wins (Module 8). Converting to a dict produces a flat snapshot. Output: `dt=0.002` (env), `steps=5000` (file), `verbose=True` (env), `method='rk4'` (CLI).
:::

**Challenge 3: Spot the import bug.** A project has `main.py` containing `import random; print(random.randint(1, 6))` and fails with `AttributeError: module 'random' has no attribute 'randint'`. Reproduce the bug in a temporary directory, explain it, and show the diagnosis with `module.__file__`.

:::answer Solution
```python
import pathlib, subprocess, sys, tempfile
d = pathlib.Path(tempfile.mkdtemp())
(d / "random.py").write_text("print('oops, my own random.py was imported')\n")
(d / "main.py").write_text("import random\nprint(random.__file__)\nprint(random.randint(1, 6))\n")
r = subprocess.run([sys.executable, "main.py"], cwd=d, capture_output=True, text=True)
print(r.stdout)
print(r.stderr.strip().splitlines()[-1])
```
- **L3** The project accidentally contains a file named `random.py`, perhaps a quick experiment someone saved under that name.
- **L4** `main.py` imports `random` and prints the module's `__file__`, the single most useful diagnostic for import problems.
- **L5** Run `main.py` as a script. Its directory is placed **first** on `sys.path`, ahead of the standard library.
- **L6–L7** The output shows that the local `random.py` was imported (its path is printed), and then `AttributeError: module 'random' has no attribute 'randint'`. **Fix:** rename the file and delete any stale `__pycache__/random.*.pyc`. Never name modules after standard-library or third-party packages.
:::
