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
                                       timeout=60, cwd=td)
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
