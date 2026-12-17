---
title: Strings, Bytes and Unicode
part: Part II · Core Data Structures & Memory (Intermediate)
focus: Core ★★
time: 5 h
summary: str as an immutable sequence of code points; indexing and slicing; the essential methods; efficient string building; Unicode, encodings and UTF-8; bytes, bytearray and memoryview; regular expressions for parsing scientific text files.
---

Text is everywhere: input files, logs, labels, configuration. Python 3 draws a hard line between **text** (`str`, a sequence of Unicode code points) and **binary data** (`bytes`, a sequence of integers 0–255). Understanding that boundary prevents a whole class of bugs.

## 6.1 Strings are immutable sequences

```python
s = "Python"
print(len(s), s[0], s[-1], s[1:4], s[::-1], s[::2])
print("th" in s, s.index("h"), s.count("o"))
for ch in s[:3]:
    print(ch, ord(ch))       # ord: character -> code point (int)
print(chr(960), chr(0x1F40D))  # chr: code point -> character
```

**Slicing** `s[start:stop:step]`: `start` is included, `stop` excluded, and omitted values default to the ends. Negative indices count from the end. Slicing never raises `IndexError` (out-of-range bounds are clipped), whereas indexing does.

```python
s = "abcdef"
print(s[2:100], s[-100:2], repr(s[4:2]))   # clipped, clipped, empty
```

Strings are **immutable**: `s[0] = "J"` raises `TypeError`. Build a new string instead: `"J" + s[1:]`.

Quote styles: `'single'`, `"double"`, `"""triple"""` (multi-line), **raw** `r"C:\new\table"` (backslashes kept literally, which is ideal for regex and Windows paths), and f-strings.

```python
print("tab:\tend", r"raw:\tend", sep="\n")
print("""multi
line""")
```

:::quiz single
What is `"abcdef"[-2:]`?
- [ ] `"ab"`
- [x] `"ef"`
- [ ] `"f"`
- [ ] IndexError
> `-2` is the second-to-last index, and an omitted stop means "to the end".
:::

:::quiz multi
Which expressions evaluate without error for `s = "hello"`?
- [x] `s[10:20]`
- [ ] `s[10]`
- [x] `s[::-1]`
- [ ] `s.__setitem__(0, "j")`
> Slices clip out-of-range bounds, but indexing raises `IndexError`. str has no `__setitem__` because it is immutable.
:::

## 6.2 The essential string methods

```python
line = "  Fe2O3 ; hematite ; 5.24 g/cm3  "
print(line.strip())                          # remove surrounding whitespace
parts = [p.strip() for p in line.split(";")] # split on a separator
print(parts)
print("-".join(parts))                       # inverse of split
print("hematite".upper(), "HeMaTiTe".lower(), "fe2o3".capitalize(), "a tale".title())
print("data.csv".endswith((".csv", ".tsv")), "#comment".startswith("#"))
print("x=1".partition("="))                  # (before, sep, after)
print("a,b,,c".split(","), "a  b   c".split())  # explicit sep keeps empties; no-arg split doesn't
print("hello".replace("l", "L", 1), "3".zfill(4), "42".rjust(6, "."))
print("abc123".isalnum(), "123".isdigit(), "  ".isspace())
print(str.maketrans("ACGT", "TGCA"), "GATTACA".translate(str.maketrans("ACGT", "TGCA")))
```

`removeprefix` and `removesuffix` (3.9+) are safer than `strip` for removing a fixed affix, because `strip` removes a **set of characters**:

```python
print("results.txt".strip(".txt"))        # 'results': strip treats ".txt" as a SET of chars
print("test_results.txt".strip(".txt"))   # 'est_results': it ate the leading 't'!
print("test_results.txt".removesuffix(".txt"))
```

:::quiz single
What does `"a,b,,c".split(",")` return?
- [ ] `['a', 'b', 'c']`
- [x] `['a', 'b', '', 'c']`
- [ ] `['a,b,,c']`
- [ ] `['a', 'b', None, 'c']`
> With an explicit separator, consecutive separators produce empty strings. Only the no-argument `split()` collapses runs of whitespace.
:::

:::quiz single
What does `"xxhixx".strip("x")` return, and what does `"txt_data.txt".strip(".txt")` return?
- [x] `"hi"` and `"_data"`
- [ ] `"hi"` and `"txt_data"`
- [ ] `"xxhi"` and `"_data"`
- [ ] `"hi"` and `"txt_data.txt"`
> `strip(chars)` removes any of the characters `.`, `t` and `x` from both ends until it meets another character. Use `removesuffix` for exact affixes.
:::

## 6.3 Building strings efficiently

Because strings are immutable, `s += piece` in a loop *may* copy the whole accumulated string each time, which is **O(n²)** in total. CPython sometimes optimises this in place when the string has only one reference, but that is fragile and not guaranteed (PyPy doesn't do it). The robust idiom is to collect the pieces in a list and `join` once, which is **O(n)**:

```python
import time
N = 200_000
t = time.perf_counter()
parts = []
for i in range(N):
    parts.append(str(i))
s1 = ",".join(parts)
t_join = time.perf_counter() - t

t = time.perf_counter()
s2 = ",".join(str(i) for i in range(N))   # even simpler
t_gen = time.perf_counter() - t
print(s1 == s2, f"join-list {t_join*1e3:.1f} ms, join-gen {t_gen*1e3:.1f} ms")
```

For incremental text output, `io.StringIO` gives you a file-like buffer:

```python
import io
buf = io.StringIO()
for i in range(3):
    buf.write(f"row {i}\n")
print(buf.getvalue(), end="")
```

:::quiz single
Why is `"".join(parts)` preferred over repeated `+=` when building a large string?
- [ ] `+=` is a syntax error on strings
- [x] `join` computes the total size once and copies each piece once (O(n)); repeated `+=` may copy the growing string on every step (O(n²))
- [ ] `join` uses less precision
- [ ] `+=` creates a list internally
> Immutability means a concatenation creates a new string. `join` allocates the result once.
:::

## 6.4 Unicode, code points and encodings

A `str` is a sequence of **code points**: abstract numbers from U+0000 to U+10FFFF that name characters such as `"A"` (U+0041), `"π"` (U+03C0) and `"🐍"` (U+1F40D). An **encoding** maps code points to bytes for storage or transmission. **UTF-8** is the universal default. It is variable-length: 1 byte for ASCII and 2–4 bytes for others.

```python
s = "π≈3.14 🐍"
b = s.encode("utf-8")              # str -> bytes
print(len(s), "code points;", len(b), "bytes:", b)
print(b.decode("utf-8") == s)      # bytes -> str
for ch in "aπ🐍":
    print(ch, hex(ord(ch)), ch.encode("utf-8"), len(ch.encode("utf-8")), "bytes")
```

Decoding with the wrong codec produces **mojibake** or an error. Always know your file's encoding, and pass it explicitly: `open(path, encoding="utf-8")`.

```python
data = "café".encode("utf-8")
print(data.decode("latin-1"))                    # mojibake: cafÃ©
print(data.decode("ascii", errors="replace"))    # replacement characters
```

**Normalisation.** The same visible text can have different code-point sequences: "é" may be one code point (U+00E9) or "e" plus a combining accent (U+0065 U+0301). Compare text after `unicodedata.normalize("NFC", s)`.

```python
import unicodedata
a, b = "caf\u00e9", "cafe\u0301"
print(a, b, a == b, len(a), len(b))
print(unicodedata.normalize("NFC", a) == unicodedata.normalize("NFC", b))
```

:::deep How CPython stores str in memory (PEP 393)
CPython chooses the narrowest fixed width that fits the string's **largest** code point: 1 byte per character (Latin-1), 2 bytes (UCS-2) or 4 bytes (UCS-4). Indexing stays O(1). A single emoji therefore makes the *whole* string use 4 bytes per character:
```python
import sys
print(sys.getsizeof("a" * 1000), sys.getsizeof("π" * 1000), sys.getsizeof("🐍" * 1000))
```
:::

:::quiz single
How many bytes does `"🐍".encode("utf-8")` contain?
- [ ] 1
- [ ] 2
- [x] 4
- [ ] 8
> Code points above U+FFFF need 4 bytes in UTF-8. Note that `len("🐍")` is 1: one code point.
:::

:::quiz multi
Which statements are true?
- [x] `str.encode` returns `bytes`; `bytes.decode` returns `str`
- [x] `len(s)` counts code points, not bytes
- [ ] UTF-8 uses exactly 2 bytes per character
- [x] Two strings that look identical can compare unequal without normalisation
> UTF-8 uses 1–4 bytes per code point. Composed and decomposed forms differ until they are normalised.
:::

## 6.5 bytes, bytearray and memoryview

`bytes` is an immutable sequence of ints 0–255. `bytearray` is its mutable twin. Indexing gives an **int**; slicing gives `bytes`.

```python
b = b"\x00\x01ABC\xff"
print(b[2], b[2:5], list(b))
ba = bytearray(b"hello")
ba[0] = ord("J")
ba.extend(b" world")
print(ba, bytes(ba))
print(bytes.fromhex("de ad be ef"), b"\xde\xad".hex())
```

Use `struct` to pack and unpack binary records, for example when reading a binary simulation output:

```python
import struct
record = struct.pack("<idd", 7, 1.5, -2.25)     # little-endian: int32, two float64
print(len(record), record)
idx, x, y = struct.unpack("<idd", record)
print(idx, x, y)
```

**`memoryview`: zero-copy slicing.** Slicing `bytes` copies the data. A `memoryview` slice is a *window* onto the same buffer, with no copy. This is the foundation of NumPy's views and of fast I/O (Module 21).

```python
data = bytearray(range(10))
view = memoryview(data)
part = view[2:6]          # no copy
part[0] = 99              # writes through to `data`
print(data[:7], part.tolist(), part.nbytes)
```

:::quiz single
What is `b"ABC"[0]`?
- [ ] `b"A"`
- [ ] `"A"`
- [x] `65`
- [ ] TypeError
> Indexing bytes gives the integer value of that byte. Slicing (`b"ABC"[0:1]`) gives `b"A"`.
:::

:::quiz multi
Which statements about `memoryview` are true?
- [x] Slicing a memoryview does not copy the underlying data
- [x] Writing through a memoryview of a `bytearray` modifies the bytearray
- [ ] A memoryview can be created from a `str`
- [x] It exposes Python's buffer protocol, also used by NumPy
> `str` does not expose a buffer. Encode it to bytes first.
:::

## 6.6 Regular expressions for parsing

The `re` module matches patterns in text. Always write patterns as raw strings.

| Pattern | Meaning |
|---|---|
| `\d` `\w` `\s` | digit, word char `[A-Za-z0-9_]`, whitespace |
| `.` | any char except newline |
| `*` `+` `?` `{m,n}` | 0+, 1+, 0–1, m..n repetitions (greedy; add `?` for lazy) |
| `[abc]` `[^abc]` | character class / negated class |
| `^` `$` | start / end of string (or line with `re.M`) |
| `(...)` `(?P<name>...)` | capturing group / named group |
| `\|` | alternation |

```python
import re
log = """step 10  energy = -153.2041 eV  force_max = 0.031
step 20  energy = -153.2187 eV  force_max = 0.012
step 30  energy = -153.2190 eV  force_max = 0.004"""

pat = re.compile(r"step\s+(?P<step>\d+)\s+energy\s*=\s*(?P<E>-?\d+\.\d+)\s*eV.*?force_max\s*=\s*(?P<F>[\d.]+)")
for m in pat.finditer(log):
    print(int(m["step"]), float(m["E"]), float(m["F"]))

number = r"[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?"     # a general float literal
print(re.findall(number, "a=1.5e-3, b=-.25, c=+7, d=3."))
print(re.sub(r"\s+", " ", "too    many   spaces"))
```

:::tip Don't parse everything with regex
For CSV use `csv`, for JSON use `json`, for XML use `xml.etree`, and for structured scientific formats use a library (ASE, pymatgen, h5py). Regex is for line-oriented text that has no parser.
:::

:::quiz single
What does `re.findall(r"\d+", "a1b22c333")` return?
- [x] `['1', '22', '333']`
- [ ] `[1, 22, 333]`
- [ ] `['1', '2', '2', '3', '3', '3']`
- [ ] `'122333'`
> `findall` returns the matched **strings** (convert them yourself). `\d+` is greedy, so consecutive digits form one match.
:::

## Practice exercises (auto-graded)

Write the code in the editor and press **▶ Run tests**. The tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

:::exercise Normalise whitespace and case
Write `normalise(s)`. It strips the ends, collapses every run of whitespace (spaces, tabs, newlines) to a single space, and lower-cases the result.
```python starter
def normalise(s):
    return s
```
```python solution
def normalise(s):
    return " ".join(s.split()).lower()
```
```python tests
assert normalise("  Hello   World \n") == "hello world"
assert normalise("A\tB\n\nC") == "a b c"
assert normalise("") == ""
```
:::

:::exercise Parse key=value lines
Write `parse_config(text)`. It parses lines like `key = value` into a dict. Ignore blank lines and lines whose first non-space character is `#`. Strip spaces around keys and values. Convert values that look like an int or a float to numbers. Raise `ValueError` mentioning the line number (1-based) for a line without `=`.
```python starter
def parse_config(text):
    return {}
```
```python solution
def parse_config(text):
    out = {}
    for n, line in enumerate(text.splitlines(), 1):
        s = line.strip()
        if not s or s.startswith("#"):
            continue
        if "=" not in s:
            raise ValueError(f"line {n}: expected key = value")
        k, v = (p.strip() for p in s.split("=", 1))
        for conv in (int, float):
            try:
                v = conv(v)
                break
            except ValueError:
                pass
        out[k] = v
    return out
```
```python tests
cfg = parse_config("# comment\nsteps = 100\n\ndt=0.5\nname = water box\n")
assert cfg == {"steps": 100, "dt": 0.5, "name": "water box"}, cfg
assert isinstance(cfg["steps"], int) and isinstance(cfg["dt"], float)
try:
    parse_config("a = 1\nbroken line")
    assert False, "should raise ValueError"
except ValueError as e:
    assert "line 2" in str(e), str(e)
```
:::

## Module project: a robust XYZ-file parser and writer

**Goal.** Parse multi-frame `.xyz` molecular files (line 1: atom count, line 2: comment, then `symbol x y z` lines; frames repeat). Requirements: (1) skip blank trailing lines, (2) report a helpful error with the **line number** on malformed input, (3) extract `energy=...` from the comment line if present, (4) write the frames back with aligned columns, and (5) compute each frame's centre of mass using a small mass table.

:::answer Full solution with explanation
```python
import io, re

MASS = {"H": 1.008, "C": 12.011, "N": 14.007, "O": 15.999}
ENERGY = re.compile(r"energy\s*=\s*([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)")

def parse_xyz(text):
    lines = text.splitlines()
    frames, i = [], 0
    while i < len(lines):
        if not lines[i].strip():
            i += 1
            continue
        try:
            n = int(lines[i])
        except ValueError:
            raise ValueError(f"line {i + 1}: expected atom count, got {lines[i]!r}") from None
        comment = lines[i + 1] if i + 1 < len(lines) else ""
        m = ENERGY.search(comment)
        atoms = []
        for k in range(n):
            ln = i + 2 + k
            fields = lines[ln].split() if ln < len(lines) else []
            if len(fields) != 4:
                raise ValueError(f"line {ln + 1}: expected 'symbol x y z', got {fields}")
            sym, *xyz = fields
            atoms.append((sym, *map(float, xyz)))
        frames.append({"comment": comment, "energy": float(m[1]) if m else None, "atoms": atoms})
        i += 2 + n
    return frames

def write_xyz(frames):
    out = io.StringIO()
    for fr in frames:
        out.write(f"{len(fr['atoms'])}\n{fr['comment']}\n")
        for sym, x, y, z in fr["atoms"]:
            out.write(f"{sym:<2} {x:>12.6f} {y:>12.6f} {z:>12.6f}\n")
    return out.getvalue()

def center_of_mass(atoms):
    total = sum(MASS[s] for s, *_ in atoms)
    return tuple(sum(MASS[s] * a[k] for s, *a in atoms) / total for k in range(3))

sample = """3
water energy=-76.4 Ha
O 0.0 0.0 0.117
H 0.0 0.757 -0.467
H 0.0 -0.757 -0.467
2
CO energy = -113.3
C 0 0 0
O 0 0 1.128

"""
frames = parse_xyz(sample)
for fr in frames:
    print(fr["energy"], [round(c, 4) for c in center_of_mass(fr["atoms"])])
print(write_xyz(frames))
try:
    parse_xyz("2\nbad\nH 0 0\n")
except ValueError as e:
    print("error:", e)
```

- **L3** A mass table as a dict: symbol → atomic mass.
- **L4** A pre-compiled regex. The group captures a general float, including exponents. Compiling once avoids recompiling per frame.
- **L7** `splitlines()` handles `\n`, `\r\n` and `\r` uniformly. Never assume Unix line endings.
- **L8** `i` is a manual cursor, because frames have variable length.
- **L10–L12** Skip blank lines, such as trailing newlines at the end of the file.
- **L13–L16** Parse the atom count. On failure, raise a message with the **1-based line number** and the offending text (`!r` shows hidden whitespace). `from None` keeps the traceback clean.
- **L17** The comment line is optional at the very end of a file. Guard the index.
- **L18** `search` scans anywhere in the line, so `energy=` can appear among other text.
- **L20–L24** For each atom line, compute its absolute index and validate that it has 4 fields. Again, errors carry line numbers.
- **L25** Star-unpacking separates the symbol from the coordinates.
- **L26** `map(float, xyz)` converts the three strings, and `(sym, *…)` builds a flat tuple.
- **L27** Store the frame. `m[1]` is group 1 of the match.
- **L28** Advance the cursor past the header (2 lines) and the n atom lines.
- **L31–L37** The writer uses `StringIO` plus format specs: symbol left-aligned in 2 characters, coordinates right-aligned, 12 wide, 6 decimals.
- **L39–L41** Centre of mass r = Σ mᵢrᵢ / Σ mᵢ. `for s, *a in atoms` unpacks the symbol and the coordinate list in one step.
- **L54–L56** Prints the energies and the centre of mass. For water, the centre of mass sits near the oxygen.
- **L58–L61** The malformed input triggers our error: `line 3: expected 'symbol x y z', got ['H', '0', '0']`.
:::

## Challenge problems

**Challenge 1: Run-length encoding.** Write `rle_encode("aaabccdddd") → "a3b1c2d4"` and `rle_decode` back again. Characters may be any non-digit Unicode characters.

:::answer Solution
```python
import re
from itertools import groupby

def rle_encode(s):
    return "".join(f"{ch}{len(list(group))}" for ch, group in groupby(s))

def rle_decode(code):
    return "".join(ch * int(n) for ch, n in re.findall(r"(\D)(\d+)", code))

for s in ["aaabccdddd", "π🐍🐍", ""]:
    e = rle_encode(s)
    print(repr(s), "->", e, "->", repr(rle_decode(e)), rle_decode(e) == s)
```
- **L2** `itertools.groupby` groups **consecutive** equal elements, which is exactly what run-length encoding needs (Module 12).
- **L5** For each run, emit the character and the run length. `len(list(group))` materialises the run to count it. Joining a generator builds the result in O(n).
- **L8** The regex `(\D)(\d+)` captures one non-digit character followed by its count. `ch * int(n)` repeats it, and the pieces are joined.
- **L10–L12** The round-trip test includes Unicode (works, because Python strings are code-point sequences) and the empty string.
:::

**Challenge 2: Is it a palindrome?** Write `is_palindrome(s)` that ignores case, punctuation, spaces and accents, so `"A man, a plan, a canal: Panamá!"` is True. Do it in O(n) time and O(1) extra space after normalisation.

:::answer Solution
```python
import unicodedata

def is_palindrome(s):
    s = unicodedata.normalize("NFD", s)
    i, j = 0, len(s) - 1
    while i < j:
        while i < j and not s[i].isalnum():
            i += 1
        while i < j and not s[j].isalnum():
            j -= 1
        if s[i].casefold() != s[j].casefold():
            return False
        i, j = i + 1, j - 1
    return True

print(is_palindrome("A man, a plan, a canal: Panamá!"), is_palindrome("hello"))
```
- **L4** NFD decomposes "á" into "a" plus a combining accent. The accent is not alphanumeric, so the scanner skips it.
- **L5** Two pointers start at the ends. Only two integers are kept, so the extra space is O(1).
- **L7–L10** Advance each pointer past characters that are not letters or digits.
- **L11** `casefold()` is a stronger `lower()` for Unicode (for example, German "ß" casefolds to "ss").
- **L13** Move both pointers inward. Each character is visited at most once, so the time is O(n).
:::

**Challenge 3: Byte-level detective.** Given `data = "naïve café".encode("utf-8")`, compute (a) the number of bytes, (b) the number of code points, and (c) the indices of all *non-ASCII* bytes. Then (d) explain why `data[:2].decode()` and `data[:4].decode()` succeed but `data[:3].decode()` fails.

:::answer Solution
```python
data = "naïve café".encode("utf-8")
print(len(data), len(data.decode("utf-8")))
print([i for i, b in enumerate(data) if b >= 0x80])
print(data[:2].decode("utf-8"), data[:4].decode("utf-8"))
try:
    data[:3].decode("utf-8")
except UnicodeDecodeError as e:
    print("error:", e.reason, "at byte", e.start)
```
- **L1** "ï" and "é" each take 2 bytes in UTF-8, while every other character takes 1.
- **L2** Prints `12 10`: 12 bytes, but 10 code points.
- **L3** Bytes ≥ 0x80 are non-ASCII: indices 2, 3 (ï = `C3 AF`) and 10, 11 (é = `C3 A9`). In UTF-8, *every* byte of a multi-byte sequence has its high bit set, so an ASCII byte can never be mistaken for part of another character. This is a key design property.
- **L4** `data[:2]` is `b"na"`, which is pure ASCII. `data[:4]` ends exactly after both bytes of ï, so it decodes to `"naï"`.
- **L5–L8** `data[:3]` ends **in the middle** of ï: it contains the lead byte `C3` without its continuation byte. The decoder reports `unexpected end of data at byte 2`. Lesson: never cut a byte stream at arbitrary positions and decode the pieces separately. Use an incremental decoder (`codecs.getincrementaldecoder("utf-8")`) or `errors="replace"`.
:::
