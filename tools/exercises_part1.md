@@ 01
:::exercise Temperature converter
Write `c_to_f(c)` and `f_to_c(f)`. Each returns a float rounded to 2 decimals. Use F = C × 9/5 + 32.
```python starter
def c_to_f(c):
    ...

def f_to_c(f):
    ...
```
```python solution
def c_to_f(c):
    return round(c * 9 / 5 + 32, 2)

def f_to_c(f):
    return round((f - 32) * 5 / 9, 2)
```
```python tests
assert c_to_f(0) == 32.0, "0 °C is 32 °F"
assert c_to_f(100) == 212.0, "100 °C is 212 °F"
assert c_to_f(-40) == -40.0, "-40 is the same on both scales"
assert f_to_c(98.6) == 37.0, "98.6 °F is 37 °C"
assert f_to_c(c_to_f(21.5)) == 21.5, "round trip should return the input"
```
:::

:::exercise Formatted report line
Write `report(name, value, unit)`. It returns a string with the name left-aligned in 10 characters, the value right-aligned in 10 characters with 3 decimals, then a space and the unit. Example: `report("mass", 1.5, "kg")` gives `'mass           1.500 kg'`.
```python starter
def report(name, value, unit):
    return ""
```
```python solution
def report(name, value, unit):
    return f"{name:<10}{value:>10.3f} {unit}"
```
```python tests
assert report("mass", 1.5, "kg") == "mass           1.500 kg", repr(report("mass", 1.5, "kg"))
assert report("T", 300, "K") == "T            300.000 K"
assert len(report("x", 1, "m")) == 22
```
:::

@@ 02
:::exercise Safe float comparison
Write `nearly_equal(a, b, rel=1e-9, abs_tol=1e-12)`. It returns True when two floats are equal within a relative **or** absolute tolerance. Don't use `math.isclose`: implement the formula `|a-b| <= max(rel*max(|a|,|b|), abs_tol)`.
```python starter
def nearly_equal(a, b, rel=1e-9, abs_tol=1e-12):
    return a == b
```
```python solution
def nearly_equal(a, b, rel=1e-9, abs_tol=1e-12):
    return abs(a - b) <= max(rel * max(abs(a), abs(b)), abs_tol)
```
```python tests
assert nearly_equal(0.1 + 0.2, 0.3)
assert not nearly_equal(1.0, 1.001)
assert nearly_equal(1e-15, 0.0), "absolute tolerance should handle values near zero"
assert nearly_equal(1e20, 1e20 + 1e5)
assert not nearly_equal(1e-6, 2e-6)
```
:::

:::exercise Periodic wrap
In a periodic box of length `L`, return the coordinate wrapped into `[0, L)`: `wrap(x, L)`. Then write `min_image(dx, L)`, which returns the displacement wrapped into `[-L/2, L/2)`. Both work for floats and negatives. Hint: use `%`.
```python starter
def wrap(x, L):
    ...

def min_image(dx, L):
    ...
```
```python solution
def wrap(x, L):
    return x % L

def min_image(dx, L):
    return (dx + L / 2) % L - L / 2
```
```python tests
assert wrap(12.5, 10) == 2.5
assert wrap(-1.0, 10) == 9.0
assert wrap(10, 10) == 0
assert abs(min_image(9.0, 10) - (-1.0)) < 1e-12
assert abs(min_image(-6.0, 10) - 4.0) < 1e-12
assert abs(min_image(3.0, 10) - 3.0) < 1e-12
```
:::

@@ 03
:::exercise Collatz length
Write `collatz_len(n)`. It returns the number of steps to reach 1 (n → n/2 if even, else 3n+1). `collatz_len(1)` is 0. Then write `longest_below(limit)`, which returns the `n < limit` with the most steps. Break ties by the smallest n.
```python starter
def collatz_len(n):
    ...

def longest_below(limit):
    ...
```
```python solution
def collatz_len(n):
    steps = 0
    while n != 1:
        n = n // 2 if n % 2 == 0 else 3 * n + 1
        steps += 1
    return steps

def longest_below(limit):
    best_n, best = 1, 0
    for n in range(1, limit):
        s = collatz_len(n)
        if s > best:
            best_n, best = n, s
    return best_n
```
```python tests
assert collatz_len(1) == 0
assert collatz_len(6) == 8
assert collatz_len(27) == 111
assert longest_below(10) == 9
assert longest_below(1000) == 871
```
:::

:::exercise Comprehension practice
Using **one comprehension each**, write:
- `squares_of_odds(xs)`: the squares of the odd numbers in `xs`, in order;
- `char_count(s)`: a dict mapping each distinct letter (lower-cased, letters only) to its count;
- `pairs(n)`: all tuples `(i, j)` with `0 <= i < j < n`.
```python starter
def squares_of_odds(xs):
    return []

def char_count(s):
    return {}

def pairs(n):
    return []
```
```python solution
def squares_of_odds(xs):
    return [x * x for x in xs if x % 2]

def char_count(s):
    low = s.lower()
    return {c: low.count(c) for c in low if c.isalpha()}

def pairs(n):
    return [(i, j) for i in range(n) for j in range(i + 1, n)]
```
```python tests
assert squares_of_odds([1, 2, 3, 4, 5]) == [1, 9, 25]
assert squares_of_odds([]) == []
assert char_count("Hello, World") == {"h": 1, "e": 1, "l": 3, "o": 2, "w": 1, "r": 1, "d": 1}
assert pairs(3) == [(0, 1), (0, 2), (1, 2)]
assert len(pairs(10)) == 45
```
:::

@@ 04
:::exercise Fix the mutable default
This function has the mutable-default bug. Rewrite it so that every call without `log` starts with a fresh list, while passing a list still appends to it.
```python starter
def record(event, log=[]):
    log.append(event)
    return log
```
```python solution
def record(event, log=None):
    if log is None:
        log = []
    log.append(event)
    return log
```
```python tests
assert record("a") == ["a"]
assert record("b") == ["b"], "second call must not see the first call's event"
mine = ["x"]
assert record("y", mine) is mine and mine == ["x", "y"], "a passed list must be mutated and returned"
```
:::

:::exercise A counter factory with nonlocal
Write `make_counter(start=0, step=1)`. It returns a function. Each call to that function returns the next value, starting with `start`. The returned function also needs a `.reset()` attribute that restarts the count.
```python starter
def make_counter(start=0, step=1):
    def counter():
        return start
    return counter
```
```python solution
def make_counter(start=0, step=1):
    value = start
    def counter():
        nonlocal value
        current = value
        value += step
        return current
    def reset():
        nonlocal value
        value = start
    counter.reset = reset
    return counter
```
```python tests
c = make_counter()
assert [c(), c(), c()] == [0, 1, 2]
d = make_counter(10, 5)
assert [d(), d()] == [10, 15]
assert c() == 3, "counters must be independent"
d.reset()
assert d() == 10, "reset() must restart the count"
```
:::

@@ 05
:::exercise Independent grid
`make_grid(rows, cols, fill)` must return a list of lists in which **no two rows are the same object**. The tests check identity, not just values.
```python starter
def make_grid(rows, cols, fill=0):
    return [[fill] * cols] * rows
```
```python solution
def make_grid(rows, cols, fill=0):
    return [[fill] * cols for _ in range(rows)]
```
```python tests
g = make_grid(3, 4)
assert g == [[0] * 4] * 3
assert len({id(r) for r in g}) == 3, "rows must be distinct objects"
g[0][0] = 9
assert g[1][0] == 0, "changing one row must not change another"
```
:::

:::exercise Who is aliased?
Write `aliases(names)`, where `names` is a dict mapping a variable name to an object. Return a sorted list of sorted tuples of the names that refer to the **same object** (only groups of 2 or more). Use identity, not equality.
```python starter
def aliases(names):
    return []
```
```python solution
def aliases(names):
    groups = {}
    for name, obj in names.items():
        groups.setdefault(id(obj), []).append(name)
    return sorted(tuple(sorted(g)) for g in groups.values() if len(g) > 1)
```
```python tests
a = [1]; b = a; c = [1]; d = c; e = {}
assert aliases({"a": a, "b": b, "c": c, "d": d, "e": e}) == [("a", "b"), ("c", "d")]
assert aliases({"x": [1], "y": [1]}) == [], "equal but distinct objects are not aliases"
s = "shared"
assert aliases({"p": s, "q": s, "r": s}) == [("p", "q", "r")]
```
:::

@@ 06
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

@@ 07
:::exercise Chunk a sequence
Write `chunks(seq, n)`. It returns a list of consecutive slices of length `n`; the last one may be shorter. It must work for lists, tuples and strings (each slice keeps the input's type). Raise `ValueError` if `n < 1`.
```python starter
def chunks(seq, n):
    return [seq]
```
```python solution
def chunks(seq, n):
    if n < 1:
        raise ValueError("n must be >= 1")
    return [seq[i:i + n] for i in range(0, len(seq), n)]
```
```python tests
assert chunks([1, 2, 3, 4, 5], 2) == [[1, 2], [3, 4], [5]]
assert chunks("abcdef", 3) == ["abc", "def"]
assert chunks((1, 2, 3), 5) == [(1, 2, 3)]
assert chunks([], 3) == []
try:
    chunks([1], 0); assert False, "n=0 must raise"
except ValueError:
    pass
```
:::

:::exercise Stable multi-key sort
`records` are tuples `(name, group, score)`. Write `rank(records)`, which returns them sorted by group ascending, then score **descending**, then name ascending.
```python starter
def rank(records):
    return list(records)
```
```python solution
def rank(records):
    return sorted(records, key=lambda r: (r[1], -r[2], r[0]))
```
```python tests
data = [("eve", "B", 90), ("bob", "A", 85), ("amy", "A", 92), ("dan", "B", 90), ("cal", "A", 85)]
assert rank(data) == [("amy", "A", 92), ("bob", "A", 85), ("cal", "A", 85), ("dan", "B", 90), ("eve", "B", 90)]
assert rank([]) == []
```
:::

@@ 08
:::exercise Word frequency, top k
Write `top_words(text, k)`. It returns the `k` most frequent words (lower-cased, letters and apostrophes only) as `(word, count)` pairs, sorted by count descending, then word ascending.
```python starter
def top_words(text, k):
    return []
```
```python solution
import re
from collections import Counter

def top_words(text, k):
    counts = Counter(re.findall(r"[a-z']+", text.lower()))
    return sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))[:k]
```
```python tests
t = "The cat and the hat. The bat? And THE end!"
assert top_words(t, 2) == [("the", 4), ("and", 2)]
assert top_words(t, 3)[2] == ("bat", 1), "ties broken alphabetically"
assert top_words("", 3) == []
```
:::

:::exercise Invert a mapping
Write `invert(d)`. It inverts a dict whose values may repeat: each value maps to a **sorted list** of the keys that had it. The values must be hashable.
```python starter
def invert(d):
    return {v: k for k, v in d.items()}
```
```python solution
from collections import defaultdict

def invert(d):
    out = defaultdict(list)
    for k, v in d.items():
        out[v].append(k)
    return {v: sorted(ks) for v, ks in out.items()}
```
```python tests
assert invert({"Fe": "metal", "Cu": "metal", "Si": "semi", "Ge": "semi", "O": "gas"}) == \
    {"metal": ["Cu", "Fe"], "semi": ["Ge", "Si"], "gas": ["O"]}
assert invert({}) == {}
```
:::

@@ 09
:::exercise Queue with two stacks
Implement `Queue` with `enqueue(x)`, `dequeue()` (raises `IndexError` when empty) and `__len__`, using **two Python lists as stacks**, with only `append` and `pop()` at the end. Each operation must be amortised O(1).
```python starter
class Queue:
    def __init__(self):
        self.items = []
    def enqueue(self, x):
        self.items.append(x)
    def dequeue(self):
        return self.items.pop(0)
    def __len__(self):
        return len(self.items)
```
```python solution
class Queue:
    def __init__(self):
        self._in, self._out = [], []
    def enqueue(self, x):
        self._in.append(x)
    def dequeue(self):
        if not self._out:
            while self._in:
                self._out.append(self._in.pop())
        if not self._out:
            raise IndexError("dequeue from empty queue")
        return self._out.pop()
    def __len__(self):
        return len(self._in) + len(self._out)
```
```python tests
q = Queue()
for i in range(5): q.enqueue(i)
assert [q.dequeue(), q.dequeue()] == [0, 1]
q.enqueue(5)
assert [q.dequeue() for _ in range(4)] == [2, 3, 4, 5]
assert len(q) == 0
assert "pop(0)" not in __SOURCE__, "use two stacks, not list.pop(0)"
try:
    q.dequeue(); assert False, "empty dequeue must raise IndexError"
except IndexError:
    pass
```
:::

:::exercise k smallest with a heap
Write `k_smallest(iterable, k)`. It returns the k smallest items in ascending order, using a **bounded max-heap** of size k (negate the values with `heapq`), so memory is O(k). It must work on a generator.
```python starter
def k_smallest(iterable, k):
    return sorted(iterable)[:k]
```
```python solution
import heapq

def k_smallest(iterable, k):
    if k <= 0:
        return []
    heap = []
    for x in iterable:
        if len(heap) < k:
            heapq.heappush(heap, -x)
        elif -heap[0] > x:
            heapq.heapreplace(heap, -x)
    return sorted(-v for v in heap)
```
```python tests
assert k_smallest([5, 1, 9, 3, 7, 2], 3) == [1, 2, 3]
assert k_smallest((x * 7919 % 1000 for x in range(10_000)), 4) == [0, 0, 0, 0]
assert k_smallest([4, 2], 5) == [2, 4]
assert k_smallest([1, 2, 3], 0) == []
assert "sorted(iterable)" not in __SOURCE__, "don't sort the whole input"
```
:::

@@ 10
:::exercise Tree height and balance
Nodes are tuples `(value, left, right)`, with `None` for empty. Write `height(t)` (an empty tree has height 0) and `is_balanced(t)` (at every node, the subtree heights differ by at most 1). It must run in O(n).
```python starter
def height(t):
    return 0

def is_balanced(t):
    return True
```
```python solution
def height(t):
    if t is None:
        return 0
    return 1 + max(height(t[1]), height(t[2]))

def is_balanced(t):
    def check(node):
        if node is None:
            return 0
        lh, rh = check(node[1]), check(node[2])
        if lh < 0 or rh < 0 or abs(lh - rh) > 1:
            return -1
        return 1 + max(lh, rh)
    return check(t) >= 0
```
```python tests
leaf = lambda v: (v, None, None)
t1 = (1, (2, leaf(4), None), leaf(3))
assert height(None) == 0 and height(t1) == 3
assert is_balanced(t1)
chain = (1, (2, (3, None, None), None), None)
assert not is_balanced(chain)
assert is_balanced(None)
```
:::

:::exercise Shortest path in a grid
Write `shortest(grid)`. `grid` is a list of strings with `S` (start), `G` (goal), `#` (wall) and `.` (free). Return the minimum number of 4-neighbour moves from S to G, or `-1` if G is unreachable. Use BFS.
```python starter
def shortest(grid):
    return -1
```
```python solution
from collections import deque

def shortest(grid):
    R, C = len(grid), len(grid[0])
    start = next((r, c) for r in range(R) for c in range(C) if grid[r][c] == "S")
    dist = {start: 0}
    q = deque([start])
    while q:
        r, c = q.popleft()
        if grid[r][c] == "G":
            return dist[(r, c)]
        for nr, nc in ((r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1)):
            if 0 <= nr < R and 0 <= nc < C and grid[nr][nc] != "#" and (nr, nc) not in dist:
                dist[(nr, nc)] = dist[(r, c)] + 1
                q.append((nr, nc))
    return -1
```
```python tests
assert shortest(["S.#", "..#", "#.G"]) == 4
assert shortest(["SG"]) == 1
assert shortest(["S#G"]) == -1
assert shortest(["S....", "####.", "G...."]) == 10
```
:::

@@ 11
:::exercise Binary search for the first occurrence
Write `first_index(a, x)`. It returns the index of the **first** occurrence of `x` in the sorted list `a`, or -1 if `x` is absent. It must be O(log n): no `in`, `index` or linear scans, and no `bisect` module.
```python starter
def first_index(a, x):
    return a.index(x) if x in a else -1
```
```python solution
def first_index(a, x):
    lo, hi = 0, len(a)
    while lo < hi:
        mid = (lo + hi) // 2
        if a[mid] < x:
            lo = mid + 1
        else:
            hi = mid
    return lo if lo < len(a) and a[lo] == x else -1
```
```python tests
assert first_index([1, 2, 2, 2, 5], 2) == 1
assert first_index([1, 2, 2, 2, 5], 5) == 4
assert first_index([1, 2, 2, 2, 5], 3) == -1
assert first_index([], 1) == -1
assert ".index(" not in __SOURCE__ and " in a" not in __SOURCE__ and "bisect" not in __SOURCE__, "implement the binary search yourself"
```
:::

:::exercise Longest common subsequence
Write `lcs(a, b)`. It returns the **length** of the longest common subsequence of two strings, using dynamic programming in O(len(a)·len(b)) time.
```python starter
def lcs(a, b):
    return 0
```
```python solution
def lcs(a, b):
    prev = [0] * (len(b) + 1)
    for ca in a:
        cur = [0]
        for j, cb in enumerate(b, 1):
            cur.append(prev[j - 1] + 1 if ca == cb else max(prev[j], cur[j - 1]))
        prev = cur
    return prev[-1]
```
```python tests
assert lcs("ABCBDAB", "BDCABA") == 4
assert lcs("", "abc") == 0
assert lcs("GATTACA", "GCATGCU") == 4
assert lcs("x" * 300, "x" * 300) == 300
```
:::
