---
title: The Standard Library Tour: Batteries Included
part: Part V · Scientific Python in Practice
focus: ★★ Practical
time: 6 h
summary: The modules every professional reaches for: dates, times and time zones (datetime, zoneinfo); enumerations; running other programs (subprocess, shutil); an embedded SQL database (sqlite3); compression and archives (gzip, zipfile, tarfile); hashing and secure randomness (hashlib, secrets); talking to web APIs (urllib, json, requests); and handy text tools (textwrap, difflib, string).
---

"Batteries included" is Python's motto: the standard library solves a huge range of everyday problems without any installation. Knowing what is already there saves you from writing buggy versions yourself, or from adding needless dependencies.

## 23.1 Dates, times and time zones

The `datetime` module has four main types: `date`, `time`, `datetime` and `timedelta`. A datetime can be **naive** (no time zone) or **aware** (with a `tzinfo`). **Rule: store and compute in UTC with aware datetimes; convert to local time only for display.**

```python
from datetime import datetime, date, timedelta, timezone

now_utc = datetime.now(timezone.utc)                 # aware: always prefer this
print(now_utc.isoformat(timespec="seconds"))
d = date(2026, 12, 17)
print(d.isoformat(), d.weekday(), d.strftime("%A %d %B %Y"))   # Monday=0
start = datetime(2026, 1, 1, 9, 30, tzinfo=timezone.utc)
end = start + timedelta(days=45, hours=6)
print(end, (end - start).total_seconds() / 3600, "hours")
parsed = datetime.fromisoformat("2026-07-04T15:20:00+03:00")
print(parsed.astimezone(timezone.utc))               # convert between zones
print(datetime.strptime("17/12/2026 08:05", "%d/%m/%Y %H:%M"))   # parse a custom format
```

**Real time zones** (with daylight-saving rules) come from `zoneinfo` (3.9+), which uses the IANA database:

```python
from datetime import datetime
from zoneinfo import ZoneInfo

meeting = datetime(2026, 3, 30, 15, 0, tzinfo=ZoneInfo("Asia/Riyadh"))
for city in ["Europe/Dublin", "America/New_York", "Asia/Kolkata", "Asia/Tokyo"]:
    print(f"{city:18} {meeting.astimezone(ZoneInfo(city)):%Y-%m-%d %H:%M %Z}")
```

:::warn Naive datetimes are a classic research-data bug
Mixing naive local timestamps from instruments in different time zones, or across a daylight-saving change, silently shifts your data by an hour. Ordering comparisons (`<`, `>`) between naive and aware datetimes raise `TypeError`, while `==` silently returns `False` — both are hints to fix the data at ingestion. For measuring durations in code, use `time.perf_counter()` or `time.monotonic()`, never wall-clock differences.
:::

:::quiz single
What is the safest way to store timestamps from instruments located in several countries?
- [ ] Naive local datetimes, as the instruments report them
- [x] Timezone-aware datetimes converted to UTC, converting to local time only for display
- [ ] Strings in each lab's local format
- [ ] Seconds since the program started
> UTC has no daylight-saving jumps or ambiguities. Keep the zone information until the data is normalised.
:::

:::quiz multi
Which statements are true?
- [x] `datetime.now(timezone.utc)` returns an aware datetime
- [x] Subtracting two datetimes gives a `timedelta`
- [ ] Comparing a naive and an aware datetime with `<` is allowed and assumes UTC
- [x] `zoneinfo.ZoneInfo("Europe/Dublin")` knows the daylight-saving rules
> Ordering comparisons between naive and aware datetimes raise `TypeError` (and `==` quietly returns `False`).
:::

## 23.2 Enumerations

`enum` gives you named constants that are type-safe, iterable and printable: far better than bare strings or magic numbers.

```python
from enum import Enum, IntEnum, Flag, auto

class Ensemble(Enum):
    NVE = "nve"
    NVT = "nvt"
    NPT = "npt"

class Spin(IntEnum):
    DOWN = -1
    UP = 1

class Perm(Flag):
    READ = auto()
    WRITE = auto()
    EXEC = auto()

e = Ensemble("nvt")                 # look up by value
print(e, e.name, e.value, e is Ensemble.NVT, [m.name for m in Ensemble])
print(Spin.UP * 2, Spin(-1))         # IntEnum behaves like an int
p = Perm.READ | Perm.WRITE
print(p, Perm.WRITE in p, Perm.EXEC in p)
try:
    Ensemble("nph")
except ValueError as err:
    print("ValueError:", err)

def describe(ens: Ensemble):
    match ens:
        case Ensemble.NVE: return "microcanonical"
        case Ensemble.NVT: return "canonical"
        case Ensemble.NPT: return "isothermal-isobaric"

print(describe(Ensemble.NPT))
```

:::quiz single
Why is `case Ensemble.NVE:` safe in `match`, while `case NVE:` (a bare name) is a bug?
- [x] A dotted name is compared by value; a bare name is a capture pattern that matches anything
- [ ] Enums cannot be used without dots
- [ ] Bare names are slower
- [ ] There is no difference
> This is the pattern-matching rule from Module 3: bare names capture, dotted names compare.
:::

## 23.3 Running other programs: subprocess and shutil

`subprocess.run` launches another program, waits for it, and gives you its exit code and output. **Pass a list of arguments, not a shell string**: that avoids quoting bugs and shell-injection vulnerabilities.

```python norun
import subprocess, shutil, sys

r = subprocess.run([sys.executable, "-c", "print('hi from a child process')"],
                   capture_output=True, text=True, timeout=30)
print(r.returncode, r.stdout.strip())

r = subprocess.run(["git", "rev-parse", "--short", "HEAD"], capture_output=True, text=True)
commit = r.stdout.strip() if r.returncode == 0 else "unknown"      # record provenance (Module 22)

# check=True raises CalledProcessError on a non-zero exit, which is what you want in pipelines
subprocess.run(["mpirun", "-np", "4", "pw.x", "-in", "scf.in"], check=True,
               stdout=open("scf.out", "w"), stderr=subprocess.STDOUT)

print(shutil.which("vasp_std"))           # locate an executable on PATH
shutil.copytree("template_run", "run_042")   # copy a directory tree
shutil.make_archive("run_042", "gztar", "run_042")
print(shutil.disk_usage("/").free / 1e9, "GB free")
```

:::warn Never build shell commands from untrusted strings
`subprocess.run(f"rm -rf {user_dir}", shell=True)` with `user_dir = "x; rm -rf ~"` is a disaster. Use argument lists and `shell=False` (the default). If you truly need the shell, quote each piece with `shlex.quote`.
:::

:::quiz multi
Which are good `subprocess` practices?
- [x] Pass the command as a list of arguments
- [x] Use `check=True` so failures raise exceptions
- [x] Use `timeout=` for commands that might hang
- [ ] Use `shell=True` with f-strings for convenience
> Argument lists avoid shell parsing completely, so there is nothing to inject into.
:::

## 23.4 An embedded SQL database: sqlite3

SQLite is a complete SQL database stored in a single file, with no server. It is excellent for experiment catalogues, results indexes and anything you would otherwise keep in fragile CSV files edited by hand.

```python
import sqlite3

con = sqlite3.connect(":memory:")            # use a filename such as "runs.db" for persistence
con.execute("""CREATE TABLE runs (
    id INTEGER PRIMARY KEY, material TEXT NOT NULL, method TEXT, energy REAL, converged INTEGER)""")
rows = [("Fe", "PBE", -8.31, 1), ("Ni", "PBE", -5.57, 1), ("Fe", "SCAN", -8.92, 0), ("Co", "PBE", -7.11, 1)]
with con:                                    # a transaction: commits on success, rolls back on error
    con.executemany("INSERT INTO runs (material, method, energy, converged) VALUES (?, ?, ?, ?)", rows)

material = "Fe"
for row in con.execute("SELECT method, energy FROM runs WHERE material = ? ORDER BY energy", (material,)):
    print(row)
print(con.execute("SELECT method, COUNT(*), AVG(energy) FROM runs WHERE converged GROUP BY method").fetchall())
con.row_factory = sqlite3.Row                # rows accessible by column name
r = con.execute("SELECT * FROM runs WHERE id = 2").fetchone()
print(r["material"], r["energy"])
```

:::warn Always use placeholders (`?`)
Building SQL with f-strings (`f"... WHERE material = '{m}'"`) invites **SQL injection** and quoting bugs. Placeholders pass values separately from the SQL text, and the database handles them safely.
:::

:::quiz single
Why use `con.execute("... WHERE material = ?", (m,))` instead of an f-string?
- [ ] It is required by Python syntax
- [x] Parameters are passed separately from the SQL text, which prevents SQL injection and quoting errors
- [ ] f-strings cannot contain quotes
- [ ] It makes queries return lists
> This is the same principle as subprocess argument lists: never splice untrusted data into code.
:::

## 23.5 Compression, archives, hashing and secure randomness

```python
import gzip, zipfile, io, hashlib, secrets, json

payload = json.dumps({"energies": [-1.0 * i for i in range(2000)]}).encode()
packed = gzip.compress(payload)
print(len(payload), "->", len(packed), "bytes", gzip.decompress(packed) == payload)

buf = io.BytesIO()
with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as z:
    z.writestr("data/energies.json", payload)
    z.writestr("README.txt", "Results of run 42")
with zipfile.ZipFile(io.BytesIO(buf.getvalue())) as z:
    print(z.namelist(), z.read("README.txt").decode())

print(hashlib.sha256(payload).hexdigest()[:16])    # a checksum to verify the data later
h = hashlib.sha256()
for chunk in (payload[i:i + 4096] for i in range(0, len(payload), 4096)):
    h.update(chunk)                                  # stream large files in chunks
print(h.hexdigest()[:16], "(same, computed incrementally)")
print(secrets.token_hex(8), secrets.choice(["a", "b", "c"]))   # cryptographically secure
```

- `gzip`, `bz2` and `lzma` compress single streams. `zipfile` and `tarfile` hold many files.
- **Checksums** (SHA-256) let you verify that a downloaded dataset is not corrupted. Publish them alongside your data.
- Use `secrets` for passwords, tokens and keys. `random` is predictable and only suitable for simulations.

:::quiz single
Which module should generate an API token or a password-reset code?
- [ ] `random`
- [x] `secrets`
- [ ] `hashlib`
- [ ] `uuid` with `uuid1()`
> `random` (Mersenne Twister) can be predicted from its output. `secrets` uses the operating system's cryptographic random source.
:::

## 23.6 Talking to web APIs

Most data services speak HTTP + JSON. The standard library has `urllib.request`. The third-party `requests` library is friendlier and the de facto standard.

```python norun
import json, urllib.request, urllib.parse

params = urllib.parse.urlencode({"formula": "Fe2O3", "fields": "band_gap,density"})
url = f"https://api.example.org/v1/materials?{params}"
req = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "my-research/1.0"})
with urllib.request.urlopen(req, timeout=20) as resp:
    data = json.load(resp)

# The same with requests (pip install requests):
import requests
r = requests.get("https://api.example.org/v1/materials",
                 params={"formula": "Fe2O3"}, headers={"X-API-KEY": "..."}, timeout=20)
r.raise_for_status()                 # turn HTTP 4xx/5xx into exceptions
data = r.json()
```

**Robust API clients:** always set timeouts; retry transient errors (HTTP 429/5xx) with exponential back-off (Module 14's `@retry`, Module 20's async version); respect the rate limits; cache responses on disk (Module 14's `memoize_to_disk`); and keep API keys in environment variables, never in code or git.

Parsing JSON responses works offline too:

```python
import json
response_text = '{"results": [{"formula": "Fe2O3", "band_gap": 2.1}, {"formula": "FeO", "band_gap": 0.0}], "next": null}'
data = json.loads(response_text)
metals = [m["formula"] for m in data["results"] if m["band_gap"] == 0]
print(metals, data["next"] is None)
```

:::quiz multi
Which practices make an HTTP API client robust?
- [x] Setting a timeout on every request
- [x] Retrying 429/5xx responses with back-off
- [ ] Hard-coding the API key in the script you push to GitHub
- [x] Calling `raise_for_status()` (or checking the status code)
> Leaked keys in public repositories are found by bots within minutes. Use environment variables or a secrets manager.
:::

## 23.7 Text utilities: textwrap, difflib, string

```python
import textwrap, difflib, string

long = "Python's standard library is very extensive, offering a wide range of facilities. " * 2
print(textwrap.fill(long, width=50, initial_indent="  ", subsequent_indent="  "))
print(textwrap.dedent("""
        indented
          block""").strip())

old = ["ecutwfc = 40", "kpoints = 4 4 4", "smearing = gaussian"]
new = ["ecutwfc = 60", "kpoints = 4 4 4", "smearing = mv"]
print("\n".join(difflib.unified_diff(old, new, "run1.in", "run2.in", lineterm="")))
print(difflib.get_close_matches("ecutwcf", ["ecutwfc", "ecutrho", "nbnd"]))   # "did you mean?"
tmpl = string.Template("&control calculation='$calc', prefix='$prefix' /")
print(tmpl.substitute(calc="scf", prefix="Fe"))
```

:::quiz single
What does `difflib.get_close_matches("ecutwcf", ["ecutwfc", "ecutrho"])` return?
- [x] `['ecutwfc']` (and possibly other sufficiently similar words)
- [ ] `[]`
- [ ] An error, because the word is misspelled
- [ ] A unified diff
> It ranks candidates by similarity, which makes it perfect for "unknown key, did you mean …?" messages in configuration parsers.
:::

## Practice exercises (auto-graded)

Write the code in the editor and press **▶ Run tests**. The tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

:::exercise Working days between dates
Write `working_days(start, end)`. It counts the Monday–Friday dates in the half-open range [start, end), where both arguments are `datetime.date` objects. Return 0 if `end <= start`.
```python starter
from datetime import date

def working_days(start, end):
    return (end - start).days
```
```python solution
from datetime import date, timedelta

def working_days(start, end):
    n, d = 0, start
    while d < end:
        if d.weekday() < 5:
            n += 1
        d += timedelta(days=1)
    return n
```
```python tests
from datetime import date
assert working_days(date(2026, 12, 14), date(2026, 12, 21)) == 5, "Mon..Sun = 5 working days"
assert working_days(date(2026, 12, 19), date(2026, 12, 21)) == 0, "weekend only"
assert working_days(date(2026, 12, 21), date(2026, 12, 14)) == 0
assert working_days(date(2026, 1, 1), date(2027, 1, 1)) == 261
```
:::

:::exercise A tiny results database
Write `best_runs(rows)`. `rows` is a list of `(material, method, energy)` tuples. Load them into an in-memory **sqlite3** table and use a **single SQL query** (GROUP BY) to return a dict mapping each material to its lowest energy. Use placeholders for the inserts.
```python starter
def best_runs(rows):
    return {}
```
```python solution
import sqlite3

def best_runs(rows):
    con = sqlite3.connect(":memory:")
    con.execute("CREATE TABLE runs (material TEXT, method TEXT, energy REAL)")
    con.executemany("INSERT INTO runs VALUES (?, ?, ?)", rows)
    out = dict(con.execute("SELECT material, MIN(energy) FROM runs GROUP BY material"))
    con.close()
    return out
```
```python tests
rows = [("Fe", "PBE", -8.31), ("Fe", "SCAN", -8.92), ("Ni", "PBE", -5.57), ("Ni", "LDA", -5.2)]
assert best_runs(rows) == {"Fe": -8.92, "Ni": -5.57}
assert best_runs([]) == {}
assert "sqlite3" in __SOURCE__ and "GROUP BY" in __SOURCE__.upper(), "use sqlite3 with a GROUP BY query"
```
:::

## Module project: a reproducible run catalogue

**Goal.** Build `catalogue.py`, a small tool that (1) scans a directory of simulation runs (each `run_*/` contains `params.json` and `result.json.gz`); (2) verifies each result file against a SHA-256 checksum stored in `params.json`; (3) inserts everything into an SQLite database with a UTC timestamp; (4) answers queries such as "best energy per material for converged runs"; and (5) exports a zip archive of the winning runs. We generate fake runs in a temporary directory to test it.

:::answer Full solution with explanation
```python
import gzip, hashlib, json, sqlite3, tempfile, zipfile
from datetime import datetime, timezone
from pathlib import Path

def make_fake_runs(root, specs):
    for i, (mat, energy, ok) in enumerate(specs):
        d = root / f"run_{i:03d}"
        d.mkdir()
        blob = gzip.compress(json.dumps({"energy": energy, "converged": ok}).encode())
        (d / "result.json.gz").write_bytes(blob)
        params = {"material": mat, "ecut": 40 + 10 * i, "sha256": hashlib.sha256(blob).hexdigest()}
        (d / "params.json").write_text(json.dumps(params))
    (root / "run_001" / "result.json.gz").write_bytes(b"corrupted!")

def build_catalogue(root, db=":memory:"):
    con = sqlite3.connect(db)
    con.execute("""CREATE TABLE IF NOT EXISTS runs (dir TEXT PRIMARY KEY, material TEXT, ecut INTEGER,
                   energy REAL, converged INTEGER, indexed_utc TEXT)""")
    problems = []
    for d in sorted(root.glob("run_*")):
        params = json.loads((d / "params.json").read_text())
        blob = (d / "result.json.gz").read_bytes()
        if hashlib.sha256(blob).hexdigest() != params["sha256"]:
            problems.append(f"{d.name}: checksum mismatch")
            continue
        res = json.loads(gzip.decompress(blob))
        stamp = datetime.now(timezone.utc).isoformat(timespec="seconds")
        with con:
            con.execute("INSERT OR REPLACE INTO runs VALUES (?, ?, ?, ?, ?, ?)",
                        (d.name, params["material"], params["ecut"], res["energy"], int(res["converged"]), stamp))
    return con, problems

def best_per_material(con):
    q = """SELECT material, dir, MIN(energy) FROM runs WHERE converged = 1 GROUP BY material ORDER BY material"""
    return con.execute(q).fetchall()

def export(root, dirs, zip_path):
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as z:
        for name in dirs:
            for f in sorted((root / name).iterdir()):
                z.write(f, arcname=f"{name}/{f.name}")
    return zip_path

root = Path(tempfile.mkdtemp())
make_fake_runs(root, [("Fe", -8.3, True), ("Fe", -8.9, True), ("Ni", -5.5, True), ("Ni", -5.9, False), ("Fe", -8.5, True)])
con, problems = build_catalogue(root)
print("problems:", problems)
best = best_per_material(con)
print("best:", best)
z = export(root, [b[1] for b in best], root / "best_runs.zip")
print(zipfile.ZipFile(z).namelist())
```

- **L5–L13** The test fixture writes five fake runs, each with a gzipped result and a `params.json` that holds the SHA-256 of the compressed file. L13 then deliberately corrupts run 1 to exercise the integrity check.
- **L15–L18** `CREATE TABLE IF NOT EXISTS` makes the catalogue re-runnable. `dir` is the PRIMARY KEY, so indexing the same run twice updates it rather than duplicating it.
- **L20–L25** For each run, recompute the checksum of the stored bytes and compare it with the recorded one. A mismatch is reported, not crashed on: one bad file shouldn't stop a catalogue of thousands.
- **L26** Decompress and parse the result.
- **L27** A timezone-aware UTC timestamp in ISO-8601 format: unambiguous and sortable as text (§23.1).
- **L28–L30** `with con:` wraps the insert in a transaction. `INSERT OR REPLACE` together with the primary key gives idempotent re-indexing. Placeholders keep it injection-safe (§23.4).
- **L33–L35** SQLite's documented "bare column" behaviour: with `MIN(energy)`, the other selected columns (`dir`) come from the row that holds the minimum. That is exactly the "argmin per group" we want.
- **L37–L42** Write the winning runs into a compressed zip, with relative archive names.
- **L44–L51** The demo: run 1 (Fe, −8.9) is rejected for its checksum, so Fe's best is run 4 (−8.5). Ni's best converged run is run 2 (−5.5), because run 3 did not converge. The zip contains `params.json` and `result.json.gz` for both winners.
:::

## Challenge problems

**Challenge 1: A daylight-saving trap.** In `Europe/Dublin`, 2026-03-29 01:30 local time does not exist, because the clocks jump from 01:00 to 02:00. Show what `zoneinfo` does with it, and compute the correct elapsed hours between 2026-03-28 12:00 and 2026-03-29 12:00 local time.

:::answer Solution
```python
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

tz = ZoneInfo("Europe/Dublin")
a = datetime(2026, 3, 28, 12, 0, tzinfo=tz)
b = datetime(2026, 3, 29, 12, 0, tzinfo=tz)
print("naive-looking difference:", b - a)
print("true elapsed:", (b.astimezone(timezone.utc) - a.astimezone(timezone.utc)))
gap = datetime(2026, 3, 29, 1, 30, tzinfo=tz)
print(gap, "->", gap.astimezone(timezone.utc), "->", gap.astimezone(timezone.utc).astimezone(tz))
```
- **L4** `ZoneInfo` carries the full set of daylight-saving transitions for that zone.
- **L5–L6** Two aware datetimes in the **same** zone, one day apart on the wall clock.
- **L7** Subtracting datetimes that share the same tzinfo does **wall-clock** arithmetic and ignores the transition, so it shows 1 day, 0:00:00.
- **L8** Converting both to UTC first gives the physical elapsed time: **23 hours**, because one hour was skipped.
- **L9–L10** 01:30 doesn't exist on that day. `zoneinfo` interprets it with the pre-transition offset (`fold=0`), so the round trip through UTC normalises it to 02:30 IST. **Lesson:** do arithmetic in UTC, and validate local timestamps around transitions.
:::

**Challenge 2: A command runner with timeout and captured logs.** Write `run(cmd, timeout)` returning `(returncode, stdout, stderr, seconds)`. It must kill the process on a timeout and return code `-9` in that case. Test it with a child Python process that sleeps.

:::answer Solution
```python norun
import subprocess, sys, time

def run(cmd, timeout):
    t0 = time.perf_counter()
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        return r.returncode, r.stdout, r.stderr, time.perf_counter() - t0
    except subprocess.TimeoutExpired as e:
        out = e.stdout.decode() if isinstance(e.stdout, bytes) else (e.stdout or "")
        return -9, out, "timed out", time.perf_counter() - t0

print(run([sys.executable, "-c", "print('ok')"], 10)[:2])
print(run([sys.executable, "-c", "import time; print('start', flush=True); time.sleep(5)"], 1))
```
- **L4** Measure the wall time around the child process with a monotonic clock.
- **L6** `subprocess.run` with `timeout=` kills the child if it exceeds the limit and raises `TimeoutExpired`.
- **L7** On success, return the exit status, the output and the duration.
- **L8–L10** On a timeout, return any partial output. Depending on the platform it may arrive as bytes, so decode defensively. Mark the result with −9 (the conventional SIGKILL code).
- **L12–L13** The first call prints `(0, 'ok\n')`. The second returns after about 1 s with the partial output `'start\n'` and `-9`.
:::

**Challenge 3: Did you mean…?** Write `validate_keys(cfg, allowed)` that raises a `KeyError` for each unknown key, with a suggestion from `difflib`, e.g. `unknown key 'ecutwcf' (did you mean 'ecutwfc'?)`.

:::answer Solution
```python
import difflib

def validate_keys(cfg, allowed):
    errors = []
    for key in cfg:
        if key not in allowed:
            hint = difflib.get_close_matches(key, allowed, n=1, cutoff=0.6)
            errors.append(f"unknown key {key!r}" + (f" (did you mean {hint[0]!r}?)" if hint else ""))
    if errors:
        raise KeyError("; ".join(errors))

allowed = ["ecutwfc", "ecutrho", "kpoints", "smearing", "degauss"]
try:
    validate_keys({"ecutwcf": 40, "kpoint": "4 4 4", "colour": "red"}, allowed)
except KeyError as e:
    print(e.args[0])
```
- **L4–L6** Collect every problem instead of stopping at the first, so the user can fix them all in one go.
- **L7** `get_close_matches` ranks candidates with SequenceMatcher similarity and keeps those ≥ 0.6. `n=1` takes the best one.
- **L8** Append the suggestion only when one exists ("colour" has none).
- **L9–L10** Raise a single error that lists every problem.
- **L16** Prints: `unknown key 'ecutwcf' (did you mean 'ecutwfc'?); unknown key 'kpoint' (did you mean 'kpoints'?); unknown key 'colour'`.
:::
