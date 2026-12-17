---
title: Lists and Tuples: Dynamic Arrays from the Inside
part: Part II · Core Data Structures & Memory (Intermediate)
focus: ★★★ Core focus
time: 8 h
summary: How a list really lives in memory (a dynamic array of pointers), over-allocation and amortised O(1) append, the cost of every operation, slicing semantics, sorting with Timsort and keys, tuples, packing/unpacking, namedtuple, and when to use array.array or NumPy instead.
---

`list` is the workhorse of Python. To use it like an expert you need its **memory layout**, because that layout explains every performance characteristic: why `append` is fast, why `insert(0, x)` is slow, why a list of a million floats takes ~32 MB, and why NumPy exists.

## 7.1 Memory layout: a dynamic array of pointers

A CPython list object (`PyListObject`) contains:

- `ob_refcnt`, `ob_type`: the standard object header;
- `ob_size`: the number of elements currently in use (`len`);
- `ob_item`: a pointer to a separately allocated **C array of pointers** (`PyObject **`);
- `allocated`: the capacity of that array (≥ `ob_size`).

The list **does not contain its elements**. It contains *pointers* to element objects that live elsewhere on the heap. That is why a list can hold mixed types, why `lst[i]` is O(1) (pointer arithmetic: `ob_item + i`), and why copying a list copies pointers, not objects.

```text
 list object                      pointer array (capacity 8)          heap objects
┌──────────────┐                 ┌────┬────┬────┬────┬────┬───┬───┬───┐
│ refcnt, type │                 │ ●  │ ●  │ ●  │ ●  │ ●  │   │   │   │
│ ob_size = 5  │  ob_item ─────▶ └─┼──┴─┼──┴─┼──┴─┼──┴─┼──┴───┴───┴───┘
│ allocated = 8│                   ▼    ▼    ▼    ▼    ▼
└──────────────┘                  int  str  float list None ...
```

```python
import sys
a = []
print(sys.getsizeof(a))           # header only (56 bytes on 64-bit CPython)
b = [1, 2, 3, 4]
print(sys.getsizeof(b))           # header + 4 pointers * 8 bytes
print(sys.getsizeof([None] * 1000), "bytes for 1000 slots")
```

:::warn `sys.getsizeof` is shallow
It measures the list object and its pointer array, **not** the elements. A list of 1 000 000 distinct floats uses about 8 MB of pointers **plus** 24 MB of float objects (24 bytes each). Module 17 shows how to measure deep sizes.
:::

:::quiz single
What does a CPython list store in its internal array?
- [ ] The element values themselves, packed contiguously
- [x] Pointers (references) to element objects stored elsewhere on the heap
- [ ] A linked list of nodes
- [ ] A hash table of the elements
> That is why indexing is O(1), why lists hold mixed types, and why a list of numbers is far bigger than a C or NumPy array of the same numbers.
:::

## 7.2 Over-allocation and amortised O(1) append

If `append` resized the pointer array by exactly one slot every time, each append would copy all n pointers: O(n) per append and O(n²) for n appends. Instead CPython **over-allocates**: when full, it grows the capacity by about 1.125× plus a small constant. Most appends just write into a spare slot.

Watch the capacity jump:

```python
import sys
lst, last = [], None
for i in range(40):
    size = sys.getsizeof(lst)
    if size != last:
        cap = (size - sys.getsizeof([])) // 8
        print(f"len={len(lst):3}  bytes={size:4}  capacity≈{cap}")
        last = size
    lst.append(i)
```

**Amortised analysis.** With a geometric growth factor *g* > 1, the total copying work for *n* appends is bounded by n·(1 + 1/(g−1)), which is O(n). So each append costs **O(1) amortised**, even though an individual append that triggers a resize costs O(n).

```python
import time
for n in [10**5, 10**6, 4 * 10**6]:
    t = time.perf_counter()
    lst = []
    for i in range(n):
        lst.append(i)
    dt = time.perf_counter() - t
    print(f"n={n:>8}: {dt / n * 1e9:6.1f} ns per append")   # roughly constant
```

:::deep Why 1.125× and not 2×?
A factor of 2 wastes up to 50% of memory. CPython's smaller factor trades a few more resizes for less waste, and `realloc` can often grow the block in place. If you know the final size, preallocating (`[None] * n`) or using a comprehension avoids resizes entirely.
:::

:::quiz single
What is the amortised time complexity of `list.append`?
- [x] O(1)
- [ ] O(log n)
- [ ] O(n)
- [ ] O(n²)
> Over-allocation means resizes, each costing O(n), happen geometrically rarely. Averaged over many appends, each costs O(1).
:::

:::quiz multi
Which statements about list growth are true?
- [x] Individual appends that trigger a resize cost O(n)
- [x] `len(lst)` can be smaller than the allocated capacity
- [ ] Capacity grows by exactly one slot per append
- [x] Removing elements can later shrink the allocation
> The capacity grows geometrically. CPython also shrinks the array when the size falls below half the capacity.
:::

## 7.3 The cost of every list operation

| Operation | Complexity | Why |
|---|---|---|
| `lst[i]`, `lst[i] = x` | O(1) | pointer arithmetic |
| `len(lst)` | O(1) | stored in `ob_size` |
| `append(x)`, `pop()` | O(1) amortised | at the end, no shifting |
| `insert(0, x)`, `pop(0)` | **O(n)** | every pointer shifts by one slot (memmove) |
| `insert(i, x)`, `pop(i)`, `del lst[i]` | O(n − i) | shift the tail |
| `x in lst`, `index`, `count`, `remove` | **O(n)** | linear scan with `==` |
| `lst[a:b]` | O(b − a) | copies pointers (a shallow copy) |
| `extend(k items)` / `+=` | O(k) | |
| `lst + other` | O(n + k) | new list |
| `sort()` | O(n log n) | Timsort; O(n) if already sorted |
| `reverse()` | O(n) | in place |
| `min`, `max`, `sum` | O(n) | |

```python
import time
from collections import deque
n = 50_000
t = time.perf_counter(); lst = []
for i in range(n): lst.insert(0, i)          # O(n) each -> O(n^2) total
t1 = time.perf_counter() - t
t = time.perf_counter(); dq = deque()
for i in range(n): dq.appendleft(i)          # O(1) each
t2 = time.perf_counter() - t
print(f"list.insert(0): {t1*1e3:.0f} ms   deque.appendleft: {t2*1e3:.1f} ms")
```

:::tip Choosing the right structure
- Need fast removal or insertion at **both ends**? Use `collections.deque` (Module 9).
- Need **membership** tests? Use a `set` (O(1), Module 8), not `x in list` (O(n)).
- Need a **sorted** list with inserts? Use `bisect.insort` (O(log n) search + O(n) shift), or a heap or tree for the real thing.
:::

:::quiz single
You process a queue by repeatedly calling `lst.pop(0)` on a list of 1 000 000 items. What is the total cost?
- [ ] O(n)
- [ ] O(n log n)
- [x] O(n²)
- [ ] O(1)
> Each `pop(0)` shifts all remaining pointers, which is O(n). Doing that n times is O(n²). Use `deque.popleft()`, which is O(1).
:::

:::quiz multi
Which of these are O(1) (amortised) for a Python list of length n?
- [x] `lst[-1]`
- [x] `lst.append(x)`
- [ ] `x in lst`
- [x] `lst.pop()`
- [ ] `lst.pop(0)`
> Operations at the end and random access are O(1). Searching and front operations are O(n).
:::

## 7.4 Slicing in depth

A slice `lst[a:b:c]` **creates a new list** holding the same element references (a shallow copy). **Slice assignment** mutates in place and can even change the length:

```python
a = list(range(10))
print(a[2:8:2], a[::-1], a[-3:])
a[2:5] = ["x"]                 # replace 3 items with 1: the list shrinks
print(a)
a[1:1] = [100, 200]            # insert without removing
print(a)
del a[::2]                     # delete every other element
print(a)
a[:] = []                      # clear in place (same object; aliases see it)
print(a)
```

`slice` objects let you name slices, which is useful for fixed-width records:

```python
record = "2024-07-13 Fe   7.874"
DATE, SYMBOL, DENSITY = slice(0, 10), slice(11, 15), slice(15, None)
print(record[DATE], record[SYMBOL].strip(), float(record[DENSITY]))
```

:::quiz single
After `a = [1, 2, 3, 4, 5]; a[1:3] = []`, what is `a`?
- [ ] `[1, 2, 3, 4, 5]`
- [x] `[1, 4, 5]`
- [ ] `[1, [], 4, 5]`
- [ ] `[1, 2, 4, 5]`
> Assigning an empty sequence to a slice deletes that slice (indices 1 and 2).
:::

## 7.5 Sorting: Timsort, stability and keys

`list.sort()` sorts **in place** and returns `None`. `sorted(iterable)` returns a **new** list. Both use **Timsort**:

- O(n log n) in the worst case, **O(n)** on already sorted or reversed runs. Real data often has runs, and Timsort detects and merges them.
- **Stable**: equal keys keep their original order. That lets you sort by several keys in multiple passes.

```python
students = [("ana", "B", 22), ("bo", "A", 25), ("cy", "B", 20), ("di", "A", 22)]
by_grade_then_age = sorted(students, key=lambda s: (s[1], s[2]))   # tuple key: lexicographic
print(by_grade_then_age)

from operator import itemgetter
s = sorted(students, key=itemgetter(2))                 # sort by age
s = sorted(s, key=itemgetter(1))                        # then by grade: stability keeps the age order
print(s)
print(sorted(students, key=itemgetter(2), reverse=True)[:2])
print(sorted(["b", "A", "c", "B"]), sorted(["b", "A", "c", "B"], key=str.casefold))
```

`key` is called **once per element** (decorate–sort–undecorate), so even an expensive key is fine. To sort by "descending numeric, ascending string", negate the number: `key=lambda r: (-r.score, r.name)`.

```python
lst = [3, 1, 2]
result = lst.sort()
print(result, lst)       # None [1, 2, 3]: a classic bug is x = x.sort()
```

:::quiz single
What does `sorted([("b", 2), ("a", 2), ("c", 1)], key=lambda t: t[1])` return?
- [x] `[('c', 1), ('b', 2), ('a', 2)]`
- [ ] `[('c', 1), ('a', 2), ('b', 2)]`
- [ ] `[('a', 2), ('b', 2), ('c', 1)]`
- [ ] TypeError
> The sort is by the second element only. `('b', 2)` and `('a', 2)` tie, and stability keeps their original order (b before a).
:::

:::quiz multi
Which statements about Python sorting are true?
- [x] `list.sort()` returns `None`
- [x] Timsort is stable
- [x] Sorting already sorted data is O(n)
- [ ] `key` is called O(n log n) times
> The key is computed exactly once per element and cached during the sort.
:::

## 7.6 Tuples: immutable sequences, packing and unpacking

A tuple is a fixed-size, immutable sequence. The **comma** makes a tuple, not the parentheses: `t = 1, 2`. A one-element tuple needs a trailing comma: `(5,)`.

```python
point = 3, 4                 # packing
x, y = point                 # unpacking
x, y = y, x                  # swap: right side packed first, then unpacked
print(x, y, type(point), (5), (5,))
head, *tail = [1, 2, 3, 4]
*init, last = "abcd"
(a, b), c = (1, 2), 3        # nested unpacking
print(head, tail, init, last, a, b, c)
for i, (name, score) in enumerate([("ana", 90), ("bo", 85)]):
    print(i, name, score)
```

**Why use tuples?**

1. **Hashable** when all their elements are, so they can be dict keys or set members (`grid[(i, j)]`).
2. **Smaller and faster to create**: a tuple has no over-allocated capacity, and CPython caches small tuples on a free list.
3. **Intent**: immutability signals "a fixed record", which prevents accidental modification.
4. **Constant folding**: tuple literals of constants are built once at compile time.

```python
import sys, timeit
print(sys.getsizeof([1, 2, 3]), sys.getsizeof((1, 2, 3)))
print(timeit.timeit("[1, 2, 3]", number=10**6), timeit.timeit("(1, 2, 3)", number=10**6))
```

**Named tuples** give readable field access with tuple efficiency:

```python
from collections import namedtuple
from typing import NamedTuple

Atom = namedtuple("Atom", ["symbol", "x", "y", "z"])
a = Atom("Fe", 0.0, 0.5, 0.5)
print(a.symbol, a[1], a._replace(x=1.0), a._asdict())

class Vec(NamedTuple):            # typed version with defaults and methods
    x: float
    y: float = 0.0
    def norm(self) -> float:
        return (self.x ** 2 + self.y ** 2) ** 0.5

print(Vec(3, 4).norm(), Vec(1))
```

:::quiz single
What is `type((5))`?
- [x] `<class 'int'>`
- [ ] `<class 'tuple'>`
- [ ] `<class 'list'>`
- [ ] SyntaxError
> Parentheses alone just group an expression. `(5,)` is a one-element tuple.
:::

:::quiz multi
Which can be used as a dictionary key?
- [x] `(1, 2)`
- [ ] `(1, [2])`
- [x] `("a", (1, 2))`
- [ ] `[1, 2]`
> A tuple is hashable only if every element is hashable. Lists are never hashable.
:::

## 7.7 Lists of numbers: boxing, array.array and NumPy

Each Python `float` is a full object of 24 bytes (refcount, type pointer, 8-byte double), and the list adds an 8-byte pointer per element. That is about **32 bytes per number**, scattered across the heap. Iterating means chasing pointers and **unboxing** each value.

```python
import sys, array
n = 100_000
lst = [float(i) for i in range(n)]
arr = array.array("d", lst)            # packed C doubles, 8 bytes each
deep_list = sys.getsizeof(lst) + sum(sys.getsizeof(x) for x in lst)
print(f"list : {deep_list/n:.1f} bytes/number")
print(f"array: {sys.getsizeof(arr)/n:.1f} bytes/number")
```

`array.array` stores raw machine values contiguously, but Python-level loops over it are still slow because every access re-boxes the value. **NumPy** combines contiguous storage with vectorised C loops. That is the real answer for numerical work (Module 21).

:::quiz single
Roughly how much memory does a Python list of 1 million *distinct* floats use (64-bit CPython)?
- [ ] 8 MB
- [ ] 16 MB
- [x] 32 MB
- [ ] 1 MB
> 8 MB of pointers plus 1 M × 24-byte float objects. A NumPy float64 array needs 8 MB.
:::

## Practice exercises (auto-graded)

Write the code in the editor and press **▶ Run tests**. The tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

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

## Module project: build your own DynamicArray

**Goal.** Implement `DynamicArray`, a list-like container on top of a fixed-capacity storage block (simulate the C array with `[None] * capacity`). It needs `append`, `pop`, `__getitem__`, `__setitem__`, `__len__`, `insert` and `__iter__`. Then:

1. Count the element copies made during n appends for growth factors 2.0, 1.5, 1.125 and "+1 slot". Show that the copies per append are constant for geometric growth and linear for +1.
2. Add shrinking when the size drops below a quarter of the capacity. Explain why the threshold is ¼ and not ½ (hint: thrashing).

:::answer Full solution with explanation
```python
class DynamicArray:
    def __init__(self, growth=2.0):
        self._cap = 1
        self._n = 0
        self._data = [None] * self._cap
        self.growth = growth
        self.copies = 0

    def _resize(self, new_cap):
        new = [None] * new_cap
        for i in range(self._n):
            new[i] = self._data[i]
        self.copies += self._n
        self._data, self._cap = new, new_cap

    def append(self, x):
        if self._n == self._cap:
            if self.growth == "+1":
                self._resize(self._cap + 1)
            else:
                self._resize(max(self._cap + 1, int(self._cap * self.growth)))
        self._data[self._n] = x
        self._n += 1

    def pop(self):
        if self._n == 0:
            raise IndexError("pop from empty DynamicArray")
        self._n -= 1
        x, self._data[self._n] = self._data[self._n], None
        if 0 < self._n <= self._cap // 4:
            self._resize(self._cap // 2)
        return x

    def insert(self, i, x):
        self.append(None)
        for k in range(self._n - 1, i, -1):
            self._data[k] = self._data[k - 1]
        self._data[i] = x

    def _check(self, i):
        if i < 0:
            i += self._n
        if not 0 <= i < self._n:
            raise IndexError("index out of range")
        return i

    def __getitem__(self, i):
        return self._data[self._check(i)]

    def __setitem__(self, i, x):
        self._data[self._check(i)] = x

    def __len__(self):
        return self._n

    def __iter__(self):
        for i in range(self._n):
            yield self._data[i]

    def __repr__(self):
        return f"DynamicArray({list(self)}, cap={self._cap})"

n = 20_000
for g in [2.0, 1.5, 1.125, "+1"]:
    d = DynamicArray(growth=g)
    for i in range(n):
        d.append(i)
    print(f"growth {g!s:>5}: {d.copies / n:8.2f} copies per append")

d = DynamicArray()
for i in range(5):
    d.append(i)
d.insert(0, -1)
print(d, d[-1], len(d))
while len(d) > 1:
    d.pop()
print(d)
```

- **L3–L7** The internal state: capacity, logical size, the storage block, the growth policy, and a copy counter for the experiment.
- **L9–L14** `_resize` allocates a new block and copies the `n` live references. This is exactly what CPython's `list_resize` does with `realloc`/`memcpy`. We count the copies.
- **L16–L23** `append`: when full, grow. A geometric policy multiplies the capacity, while "+1" adds a single slot. `max(cap+1, …)` guarantees progress when `int(1*1.125) == 1`.
- **L25–L32** `pop` removes from the end in O(1) and **clears the slot** (L29). Without that, the storage would keep the object alive, which is a memory leak CPython also avoids.
- **L30–L31** Shrink to half when the size falls to a quarter of the capacity. With a ½ threshold, a sequence of append/pop exactly at the boundary would grow and shrink on every operation (**thrashing**, O(n) each). The ¼ threshold leaves a buffer, keeping both operations amortised O(1).
- **L34–L38** `insert` appends a placeholder, then shifts the tail right by one. That is the O(n − i) cost from §7.3.
- **L40–L45** Normalise negative indices like a real list, and bounds-check.
- **L47–L51** Implementing `__getitem__` and `__setitem__` makes `d[i]` syntax work (the data model, Module 13).
- **L56–L58** `__iter__` as a generator lets `for x in d` and `list(d)` work.
- **L63–L68** The experiment prints about 1.6 copies per append for factor 2, 2.7 for 1.5 and 8.9 for 1.125. Theory predicts roughly 1/(g−1), i.e. 1, 2 and 8. The excess comes from rounding the capacity down to an integer at small sizes, and from where n happens to fall within the last growth cycle. For "+1" it prints about 10 000 = n/2 copies per append, which grows linearly with n: this is the O(n²) disaster.
:::

## Challenge problems

**Challenge 1: Rotate in place in O(n) time, O(1) extra space.** Rotate a list right by k positions without creating another list (`[1,2,3,4,5]`, k=2 → `[4,5,1,2,3]`). Hint: three reversals.

:::answer Solution
```python
def reverse(a, i, j):
    while i < j:
        a[i], a[j] = a[j], a[i]
        i, j = i + 1, j - 1

def rotate_right(a, k):
    n = len(a)
    if n == 0:
        return
    k %= n
    reverse(a, 0, n - 1)
    reverse(a, 0, k - 1)
    reverse(a, k, n - 1)

nums = [1, 2, 3, 4, 5, 6, 7]
rotate_right(nums, 3)
print(nums)
```
- **L1–L4** Reverse `a[i..j]` in place by swapping the ends inward. The tuple swap needs no temporary variable.
- **L10** `k %= n` handles k > n and negative k (the modulo always has the sign of n, §2.2).
- **L11** Reverse everything: `[7,6,5,4,3,2,1]`.
- **L12** Reverse the first k: `[5,6,7,4,3,2,1]`.
- **L13** Reverse the rest: `[5,6,7,1,2,3,4]`. Each element moves O(1) times in total, so the time is O(n) and the extra memory O(1).
- **Why it works:** rotating is moving the block B in front of A, i.e. turning AB into BA. Reversing everything gives (AB)ᴿ = BᴿAᴿ, and reversing each block again gives BA.
:::

**Challenge 2: Deduplicate preserving order, three ways.** Remove duplicates from `[3, 1, 3, 2, 1, 5]` keeping the first occurrences. Compare an O(n²) list approach, an O(n) set approach, and the `dict.fromkeys` one-liner. Explain why the last one works.

:::answer Solution
```python
def dedup_quadratic(xs):
    out = []
    for x in xs:
        if x not in out:
            out.append(x)
    return out

def dedup_linear(xs):
    seen, out = set(), []
    for x in xs:
        if x not in seen:
            seen.add(x)
            out.append(x)
    return out

data = [3, 1, 3, 2, 1, 5]
print(dedup_quadratic(data), dedup_linear(data), list(dict.fromkeys(data)))
```
- **L4** `x not in out` scans the list, which is O(len(out)). Over n elements that is O(n²).
- **L9** A set gives O(1) average membership (a hash table, Module 8).
- **L11–L13** Record the element in both the set (for lookup) and the list (for order).
- **L17** `dict.fromkeys(data)` builds a dict whose keys are the elements. Dicts keep **insertion order** (guaranteed since Python 3.7) and ignore repeated keys, so the keys are the deduplicated sequence in first-seen order. All three need hashable elements except the quadratic one.
:::

**Challenge 3: Transpose and flatten with zip.** Given `m = [[1,2,3],[4,5,6]]`, produce the transpose using `zip` and unpacking, flatten the matrix with a comprehension, and explain the memory difference between `zip(*m)` and `list(zip(*m))`.

:::answer Solution
```python
m = [[1, 2, 3], [4, 5, 6]]
t = [list(col) for col in zip(*m)]
flat = [x for row in m for x in row]
lazy = zip(*m)
print(t, flat)
print(next(lazy), list(lazy))
```
- **L2** `zip(*m)` unpacks the rows as separate arguments: `zip([1,2,3], [4,5,6])`. It yields the column tuples `(1,4)`, `(2,5)`, `(3,6)`, which we convert to lists.
- **L3** Nested comprehension in loop order: for each row, for each x in it.
- **L4** `zip` returns a **lazy iterator**. It holds only references to the input iterators and builds one tuple at a time, so its memory is O(1) regardless of the number of columns.
- **L6** After taking one column with `next`, the iterator continues from where it stopped. `list(...)` materialises the rest. An iterator can be consumed **once** (Module 12).
:::
