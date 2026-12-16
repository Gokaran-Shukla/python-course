#!/usr/bin/env python3
"""Show each **Ln** reference in answers next to the code line it points to (author aid)."""
import re, sys
from pathlib import Path
for f in sorted(Path(__file__).resolve().parent.parent.glob(f"content/{sys.argv[1]}.md")):
    text = f.read_text()
    for blk in re.findall(r":::answer[^\n]*\n(.*?)\n:::\s*$", text, flags=re.S | re.M):
        m = re.search(r"```python[^\n]*\n(.*?)\n```", blk, re.S)
        if not m: continue
        code = m.group(1).split("\n")
        print(f"=== {f.name}: {code[0][:50]}")
        for line in blk.splitlines():
            r = re.match(r"- \*\*L(\d+)(?:[–-]L(\d+))?\*\*\s*(.*)", line)
            if r:
                a = int(r.group(1)); 
                src = code[a-1].strip() if a <= len(code) else "<<BEYOND>>"
                print(f"  L{a:<3}| {src[:45]:45} || {r.group(3)[:60]}")
