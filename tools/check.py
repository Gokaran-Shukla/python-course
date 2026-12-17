#!/usr/bin/env python3
"""Executes every Python example in the course so no lesson ships broken code.

    ```python / ```python viz  -> must run without error
    ```python error            -> must raise an exception
    ```python norun            -> must at least compile
Usage: python tools/check.py [module-glob]
"""
import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
import os
ENV = dict(os.environ, MPLBACKEND="Agg", PYTHONWARNINGS="ignore")
sys.path.insert(0, str(ROOT / "tools"))
from build import split_tests  # noqa: E402

HARNESS = """
import json, sys
_tests = json.loads(sys.argv[1])
_res = []
for _t in _tests:
    try:
        exec(compile(_t, "<test>", "exec"), globals())
        _res.append(True)
    except BaseException as _e:
        _res.append(f"{type(_e).__name__}: {_e}")
print("__RESULTS__" + json.dumps(_res))
"""


def run_exercise(code, tests):
    import json
    src = f"__SOURCE__ = {code!r}\n" + code + "\n" + HARNESS
    with tempfile.TemporaryDirectory() as td:
        try:
            r = subprocess.run([sys.executable, "-c", src, json.dumps(tests)], capture_output=True,
                               text=True, timeout=90, cwd=td, env=ENV)
        except subprocess.TimeoutExpired:
            return None, "TIMEOUT"
    for line in r.stdout.splitlines():
        if line.startswith("__RESULTS__"):
            return json.loads(line[len("__RESULTS__"):]), r.stderr
    return None, r.stderr
pattern = sys.argv[1] if len(sys.argv) > 1 else "*"
fails = total = 0
for f in sorted((ROOT / "content").glob(f"{pattern}.md")):
    lines = f.read_text().splitlines()
    i = 0
    while i < len(lines):
        m = re.match(r"^```python\s*(\w*)\s*$", lines[i])
        if not m:
            i += 1
            continue
        mode, start = m.group(1), i + 1
        j = start
        while not lines[j].startswith("```"):
            j += 1
        code = "\n".join(lines[start:j])
        if mode in ("starter", "solution", "tests"):
            i = j + 1
            continue                      # validated by the exercise checker below
        total += 1
        where = f"{f.name}:{start}"
        if mode == "norun":
            try:
                compile(code, where, "exec")
            except SyntaxError as e:
                fails += 1
                print(f"✗ {where} (norun) SyntaxError: {e}")
        else:
            with tempfile.TemporaryDirectory() as td:
                try:
                    r = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True,
                                       timeout=90, cwd=td, env=ENV)
                    rc, err = r.returncode, r.stderr
                except subprocess.TimeoutExpired:
                    rc, err = -9, "TIMEOUT"
            if mode == "error" and rc == 0:
                fails += 1
                print(f"✗ {where} expected an exception but ran cleanly")
            elif mode != "error" and rc != 0:
                fails += 1
                print(f"✗ {where} failed:\n    " + err.strip().replace("\n", "\n    ")[-700:])
        i = j + 1
# ---- auto-graded exercises: solution must pass every test, starter must fail at least one
ex_total = ex_fail = 0
for f in sorted((ROOT / "content").glob(f"{pattern}.md")):
    text = f.read_text()
    for blk in re.findall(r"^:::exercise[^\n]*\n(.*?)\n:::\s*$", text, flags=re.S | re.M):
        parts = dict(re.findall(r"```python (starter|solution|tests)\n(.*?)\n```", blk, re.S))
        ex_total += 1
        title = blk.strip().splitlines()[0][:60]
        if set(parts) != {"starter", "solution", "tests"}:
            ex_fail += 1; print(f"✗ {f.name}: exercise missing blocks ({title})"); continue
        tests = split_tests(parts["tests"].splitlines())
        res, err = run_exercise(parts["solution"], tests)
        if res is None or not all(x is True for x in res):
            ex_fail += 1
            bad = [(t, x) for t, x in zip(tests, res or []) if x is not True]
            print(f"✗ {f.name}: SOLUTION fails ({title}): {bad[:2] or err[-400:]}")
            continue
        res2, err2 = run_exercise(parts["starter"], tests)
        if res2 is not None and all(x is True for x in res2):
            ex_fail += 1; print(f"✗ {f.name}: STARTER already passes all tests ({title})")
print(f"{ex_total - ex_fail}/{ex_total} exercises validated")
fails += ex_fail

# ---- line-reference sanity check inside :::answer blocks
warn = 0
for f in sorted((ROOT / "content").glob(f"{pattern}.md")):
    text = f.read_text()
    for blk in re.findall(r":::answer[^\n]*\n(.*?)\n:::\s*$", text, flags=re.S | re.M):
        m = re.search(r"```python[^\n]*\n(.*?)\n```", blk, re.S)
        if not m:
            continue
        code = m.group(1).split("\n")
        for a, b in re.findall(r"\*\*L(\d+)(?:[–-]L(\d+))?\*\*", blk):
            for n in {int(a), int(b or a)}:
                if n > len(code) or not code[n - 1].strip():
                    warn += 1
                    print(f"⚠ {f.name}: L{n} -> {'beyond end' if n > len(code) else 'blank line'} in answer starting {code[0][:40]!r}")
print(f"{total - fails}/{total} code blocks OK, {warn} line-ref warnings")
sys.exit(1 if fails else 0)
