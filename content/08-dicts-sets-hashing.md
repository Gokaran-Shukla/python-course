---
title: Dicts and Sets: Hash Tables in Depth
part: Part II · Core Data Structures & Memory (Intermediate)
focus: ★★★ Core focus
time: 8 h
summary: The data structure that powers Python itself. Dict and set APIs, hashing and the __hash__/__eq__ contract, CPython's compact open-addressing hash table, load factor and resizing, ordering, worst cases, hash randomisation, and the collections toolkit (defaultdict, Counter, ChainMap).
---

Python runs on dictionaries: module namespaces, object attributes, keyword arguments and class bodies are all dicts. Knowing how a hash table works turns "magic O(1)" into something you can reason about, including the cases where it stops being O(1).

## 8.1 Dictionary essentials

```python
d = {"Fe": 26, "Ni": 28}
d["Co"] = 27                          # insert or update
print(d["Fe"], d.get("Cu"), d.get("Cu", 0))   # [] raises KeyError; get returns a default
print("Ni" in d, len(d))              # membership tests KEYS
d.setdefault("Cu", 29)                # insert only if missing; return the value
print(d.pop("Ni"), d)                 # remove and return
d.update({"Zn": 30}, Mn=25)           # merge (mapping and/or keywords)
merged = d | {"Fe": 0}                # 3.9+: new dict; the right side wins
print(merged)
for sym, z in sorted(d.items(), key=lambda kv: kv[1]):
    print(sym, z, end="; ")
```

**Views.** `keys()`, `values()` and `items()` return **live views**, not copies. They reflect later changes, and the key and item views support set operations:

```python
a = {"x": 1, "y": 2, "z": 3}
b = {"y": 20, "w": 4}
keys = a.keys()
a["q"] = 9
print(keys)                       # includes q: the view is live
print(a.keys() & b.keys(), a.keys() - b.keys())
```

:::warn Don't change a dict's size while iterating over it
`for k in d: del d[k]` raises `RuntimeError: dictionary changed size during iteration`. Iterate over a snapshot, `for k in list(d):`, or build a new dict with a comprehension.
:::

**Insertion order** is preserved and guaranteed since Python 3.7. It is a side effect of the compact layout in §8.3.

:::quiz single
What does `{"a": 1, "b": 2} | {"b": 3, "c": 4}` evaluate to?
- [x] `{'a': 1, 'b': 3, 'c': 4}`
- [ ] `{'a': 1, 'b': 2, 'c': 4}`
- [ ] TypeError
- [ ] `{'a': 1, 'b': [2, 3], 'c': 4}`
> The merge operator keeps the right-hand value for duplicate keys, and the order follows first insertion.
:::

:::quiz multi
Which statements about dict views are true?
- [x] `d.keys()` reflects keys added after the view was created
- [x] `d.keys() & other.keys()` works like a set intersection
- [ ] `d.values()` supports set operations like `&`
- [ ] Views are independent copies of the data
> Values may be unhashable and duplicated, so the values view does not support set operations.
:::

## 8.2 Hashing and the hash/eq contract

A **hash function** maps an object to an integer. Python's `hash(x)` calls `type(x).__hash__`. A hash table uses that number to decide **where** to store a key, so lookup can jump straight to the right place instead of scanning.

```python
print(hash(42), hash(42.0), hash(True), hash(1))    # equal numbers hash equally
print(hash("abc"), hash(("a", 1)))
try:
    hash([1, 2])
except TypeError as e:
    print("TypeError:", e)
```

**The contract** that every hashable type must follow:

1. If `a == b`, then `hash(a) == hash(b)`. (The converse need not hold: different objects may *collide*.)
2. An object's hash must **never change** while it is in a set or dict.

That is why mutable built-ins (list, dict, set) are unhashable: mutating them would change their equality, and therefore their required hash, and the object would get "lost" in the table.

```python
class BadKey:
    def __init__(self, v): self.v = v
    def __eq__(self, other): return isinstance(other, BadKey) and self.v == other.v
    def __hash__(self): return hash(self.v)        # depends on mutable state!

k = BadKey(1)
d = {k: "found"}
k.v = 2                       # the hash changes: the entry sits in the wrong slot
print(k in d, BadKey(1) in d, list(d.values()))   # False False ['found']: lost!
```

:::deep Hash randomisation (PYTHONHASHSEED)
`hash()` of `str` and `bytes` is **salted with a random seed per process** (SipHash-1-3). This prevents "hash flooding" denial-of-service attacks, where an attacker sends many keys that collide. As a consequence, iterating over a **set of strings** can give a different order on every run. Set `PYTHONHASHSEED=0` for reproducibility in tests. (Dict order is insertion order, so dicts are not affected.)
:::

:::quiz single
Why is `{[1, 2]: "x"}` a `TypeError`?
- [ ] Lists cannot be stored in dicts at all
- [x] Lists are mutable, so they define no hash: a changing hash would corrupt the table
- [ ] Dict keys must be strings
- [ ] The list is too long
> Lists can be dict *values*, but not keys. Use a tuple, `(1, 2)`, as a key.
:::

:::quiz multi
Which must hold for a correctly implemented hashable class?
- [x] `a == b` implies `hash(a) == hash(b)`
- [ ] `hash(a) == hash(b)` implies `a == b`
- [x] The hash must not change while the object is used as a key
- [x] If you define `__eq__` without `__hash__`, instances become unhashable
> Collisions (equal hashes for unequal objects) are allowed and expected. Python 3 sets `__hash__ = None` when a class defines `__eq__` alone, because the default identity hash would break rule 1.
:::

## 8.3 Inside CPython's dict: a compact open-addressing table

Since Python 3.6, a dict uses **two arrays**:

1. **`indices`**: a sparse hash table of small integers (1, 2, 4 or 8 bytes each). Each slot is EMPTY, DUMMY (deleted), or an index into the entries array.
2. **`entries`**: a dense array of `(hash, key, value)` records, in **insertion order**.

```text
 d = {"Fe": 26, "Ni": 28, "Co": 27}           table size 8, three entries

 indices: [ - , 1 , - , - , 0 , - , 2 , - ]   <- slot = hash(key) & 7, then probing
              │           │       │
 entries: 0 → (h("Fe"), "Fe", 26)
          1 → (h("Ni"), "Ni", 28)
          2 → (h("Co"), "Co", 27)
```

**Lookup of key k:**

1. Compute `h = hash(k)` once. Strings cache their hash inside the object.
2. Start at slot `i = h & (size − 1)`. The size is a power of 2, so this is a cheap modulo.
3. If the slot is EMPTY, the key is absent. Otherwise, look at entry `indices[i]`. If its stored hash equals `h` **and** (the key `is` k **or** key `==` k), we have found it.
4. On a mismatch, **probe** to the next slot with a perturbed sequence: `perturb >>= 5; i = (5*i + perturb + 1) & mask`. This mixes in the high bits of the hash, so keys whose low bits collide spread out.

**Why the compact layout?** The old layout stored 24-byte entries directly in a sparse table, which was about one-third empty. Now only the small indices are sparse, which saves 20–30% memory. Iteration walks the dense entries, which is fast and gives **insertion order for free**.

**Load factor and resizing.** The table is kept at most ⅔ full. When it fills, CPython allocates a larger table (about 3× the number of used entries, rounded up to a power of 2) and **re-inserts every key**. Like list growth, this makes insertion **O(1) amortised**.

**Deletion** cannot simply empty a slot, because that would break the probe chains of keys inserted after it. The slot is marked DUMMY (a "tombstone"), and lookups continue past it. Tombstones are cleared at the next resize.

```python
import sys
d = {}
last = sys.getsizeof(d)
for i in range(100):
    d[i] = i
    s = sys.getsizeof(d)
    if s != last:
        print(f"resized at len={len(d):3} -> {s} bytes")
        last = s
```

:::deep Key-sharing dictionaries (PEP 412)
Instances of the same class usually have the same attribute names. CPython lets their `__dict__`s **share one keys table** and store only the values per instance. That is why creating a million objects with the same attributes is cheaper than a million independent dicts. Adding attributes in different orders, or deleting them, can break the sharing. (3.11+ goes further, with inline "values arrays" for many objects.)
:::

:::quiz single
Why can a dict deletion not simply mark the slot EMPTY?
- [ ] Because EMPTY slots waste memory
- [x] Because other keys may have probed past that slot; an EMPTY marker would end their lookup early and "lose" them
- [ ] Because Python never deletes keys
- [ ] Because the hash function would change
> A lookup stops at the first EMPTY slot. A DUMMY (tombstone) marker says "keep probing".
:::

:::quiz multi
Which statements about CPython dicts are true?
- [x] The table size is a power of two, so `hash & mask` replaces `%`
- [x] Lookups compare stored hashes before calling `__eq__`, which is a cheap filter
- [x] Insertion order is preserved because entries are stored densely in insertion order
- [ ] A dict never resizes after creation
- [x] Insertion is O(1) amortised
> Comparing the full stored hash first avoids most expensive `__eq__` calls. Resizes re-insert all keys geometrically rarely.
:::

## 8.4 Complexity, and when O(1) fails

| Operation | Average | Worst case |
|---|---|---|
| `d[k]`, `d[k] = v`, `k in d`, `del d[k]` | O(1) | O(n) |
| iteration | O(n) | O(n) |
| `copy()` | O(n) | O(n) |

The worst case happens when **many keys collide**, for example because a bad `__hash__` returns a constant:

```python
import time

class Same:
    __slots__ = ("v",)
    def __init__(self, v): self.v = v
    def __hash__(self): return 42                 # every key collides
    def __eq__(self, o): return self.v == o.v

class Good(Same):
    def __hash__(self): return hash(self.v)

for cls in (Good, Same):
    t = time.perf_counter()
    s = {cls(i) for i in range(2000)}
    print(f"{cls.__name__}: {time.perf_counter() - t:.4f} s")
```

With a constant hash, every insertion probes through all the previous keys, calling `__eq__` each time: O(n) per insertion and O(n²) overall.

:::quiz single
Inserting n keys into a set when `__hash__` always returns 0 costs…
- [ ] O(n)
- [ ] O(n log n)
- [x] O(n²)
- [ ] It raises an error
> Every key lands in the same probe chain, so the i-th insertion compares against i−1 keys.
:::

## 8.5 Sets and frozensets

A `set` is a hash table of keys without values: unordered, unique, hashable elements, with O(1) membership. A `frozenset` is its immutable (and therefore hashable) twin.

```python
a = {1, 2, 3, 4}
b = {3, 4, 5}
print(a | b, a & b, a - b, a ^ b)           # union, intersection, difference, symmetric difference
print({1, 2} <= a, a.isdisjoint({9}))       # subset, disjoint
a.add(10); a.discard(99); a -= {1}          # discard doesn't raise; remove does
print(a, set(), type({}))                   # {} is an EMPTY DICT, not a set!
fs = frozenset({1, 2})
groups = {fs: "pair"}                       # frozensets can be keys
print(groups[frozenset([2, 1])])
```

Practical patterns:

```python
words = "the cat and the hat and the bat".split()
print(len(set(words)), "distinct words")
seen = set()
dupes = {w for w in words if w in seen or seen.add(w)}   # trick: add() returns None, which is falsy
print(dupes)
allowed = {"csv", "json", "h5"}
print("xlsx" in allowed)                     # O(1), versus O(n) for a list
```

:::quiz single
What is `type({})`?
- [ ] `set`
- [x] `dict`
- [ ] `frozenset`
- [ ] `NoneType`
> Curly braces with nothing inside make an empty **dict**. Use `set()` for an empty set.
:::

:::quiz multi
With `a = {1, 2, 3}` and `b = {2, 3, 4}`, which are correct?
- [x] `a ^ b == {1, 4}`
- [x] `a - b == {1}`
- [ ] `a & b == {1, 2, 3, 4}`
- [x] `(a | b) - (a & b) == a ^ b`
> The symmetric difference contains the elements in exactly one set, i.e. the union minus the intersection.
:::

## 8.6 The collections toolkit

```python
from collections import defaultdict, Counter, ChainMap, OrderedDict

# defaultdict: missing keys are created by a factory
by_len = defaultdict(list)
for w in ["ox", "cat", "be", "dog", "a"]:
    by_len[len(w)].append(w)
print(dict(by_len))

# Counter: a multiset / histogram
c = Counter("mississippi")
print(c.most_common(2), c["s"], c["z"])     # missing keys count as 0
print(Counter(a=3, b=1) - Counter(a=1, b=2))  # negative counts are dropped

# ChainMap: layered lookup without copying (e.g. CLI args > env > defaults)
defaults = {"tol": 1e-6, "maxit": 100}
user = {"tol": 1e-9}
cfg = ChainMap(user, defaults)
print(cfg["tol"], cfg["maxit"])

# OrderedDict: still useful for move_to_end / popitem(last=False), e.g. an LRU cache
od = OrderedDict.fromkeys("abc")
od.move_to_end("a")
print(list(od), od.popitem(last=False))
```

:::warn defaultdict creates keys on read
`if dd["missing"]:` *inserts* `"missing"` with an empty default. Use `"missing" in dd` or `dd.get("missing")` when you only want to check.
:::

:::quiz single
After `from collections import defaultdict; d = defaultdict(int); x = d["k"]`, what is `len(d)`?
- [ ] 0
- [x] 1
- [ ] KeyError
- [ ] None
> Accessing a missing key with `[]` calls the factory (`int()` gives 0) **and stores** the result.
:::

:::quiz multi
Which tools give O(1) average-time membership tests?
- [x] `set`
- [x] `dict` (on keys)
- [x] `collections.Counter`
- [ ] `list`
- [x] `frozenset`
> Counter is a dict subclass. Lists require a linear scan.
:::

## Practice exercises (auto-graded)

Write the code in the editor and press **▶ Run tests**. The tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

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

## Module project: implement a hash map with open addressing

**Goal.** Build `HashMap` from scratch, with `__setitem__`, `__getitem__`, `__delitem__`, `__contains__`, `__len__` and `__iter__` (insertion order is not required). Use linear probing, tombstones for deletion, and resize to 2× when the load factor (live + tombstones) exceeds ⅔. Instrument it to count **probes**, and measure the average probes per lookup at load factors 0.25, 0.5, 0.66 and 0.9 (disable resizing for the experiment).

:::answer Full solution with explanation
```python
_EMPTY = object()
_TOMB = object()

class HashMap:
    def __init__(self, capacity=8, max_load=2 / 3):
        self._slots = [_EMPTY] * capacity
        self._live = 0
        self._used = 0
        self.max_load = max_load
        self.probes = 0

    def _find(self, key):
        mask = len(self._slots) - 1
        i = hash(key) & mask
        first_tomb = None
        while True:
            self.probes += 1
            slot = self._slots[i]
            if slot is _EMPTY:
                return (first_tomb if first_tomb is not None else i), False
            if slot is _TOMB:
                if first_tomb is None:
                    first_tomb = i
            elif slot[0] is key or slot[0] == key:
                return i, True
            i = (i + 1) & mask

    def __setitem__(self, key, value):
        i, found = self._find(key)
        if not found:
            if self._slots[i] is _EMPTY:
                self._used += 1
            self._live += 1
        self._slots[i] = (key, value)
        if self._used > self.max_load * len(self._slots):
            self._resize(2 * len(self._slots))

    def __getitem__(self, key):
        i, found = self._find(key)
        if not found:
            raise KeyError(key)
        return self._slots[i][1]

    def __delitem__(self, key):
        i, found = self._find(key)
        if not found:
            raise KeyError(key)
        self._slots[i] = _TOMB
        self._live -= 1

    def __contains__(self, key):
        return self._find(key)[1]

    def __len__(self):
        return self._live

    def __iter__(self):
        for s in self._slots:
            if s is not _EMPTY and s is not _TOMB:
                yield s[0]

    def _resize(self, cap):
        old = self._slots
        self._slots, self._live, self._used = [_EMPTY] * cap, 0, 0
        for s in old:
            if s is not _EMPTY and s is not _TOMB:
                self[s[0]] = s[1]

m = HashMap()
for w in "alpha beta gamma delta epsilon".split():
    m[w] = len(w)
del m["beta"]
print(len(m), "gamma" in m, "beta" in m, m["epsilon"], sorted(m))

import random
size = 1 << 14
for load in [0.25, 0.5, 0.66, 0.9]:
    h = HashMap(capacity=size, max_load=1.0)
    keys = random.sample(range(10**9), int(load * size))
    for k in keys:
        h[k] = k
    h.probes = 0
    for k in keys:
        h[k]
    print(f"load {load:.2f}: {h.probes / len(keys):.2f} probes per successful lookup")
```

- **L1–L2** Two **sentinel** objects. They are unique by identity, so they can never be confused with user data (§5.2).
- **L6** The slots array. Each slot is EMPTY, TOMB or a `(key, value)` tuple. The capacity must be a power of two for the mask trick.
- **L7–L8** `_live` counts the real entries (what `len` returns). `_used` also counts tombstones, because they lengthen probe chains and therefore count towards the load.
- **L13–L14** The start slot is `hash & mask`, which equals `hash % capacity` for powers of two. Negative hashes work too, because `&` on Python ints behaves as two's complement.
- **L15** Remember the first tombstone we pass, so that an insertion can **reuse** it.
- **L19–L20** An EMPTY slot means the key is absent. Return the best insertion position: the reused tombstone if there was one, else this slot.
- **L21–L23** Tombstones don't stop the search; they only record a candidate position.
- **L24–L25** We found the key. Check identity first (fast), then equality, just as CPython does.
- **L26** Linear probing: the next slot, wrapping around. CPython uses a perturbed sequence to avoid *primary clustering*, where long runs of occupied slots form.
- **L28–L36** Insert or update. Only a brand-new key increases `_live`, and only filling an EMPTY slot (not reusing a tombstone) increases `_used`. Resize when the load exceeds the limit.
- **L44–L49** Deleting writes a tombstone and does **not** decrease `_used`. Lookups must still walk past it.
- **L62–L67** A resize rebuilds into a clean table. Re-inserting through `self[...]` recomputes positions and drops all tombstones.
- **L69–L73** A demo: insert, delete and query.
- **L75–L84** The experiment. Theory for linear probing gives an expected ½(1 + 1/(1−α)) probes for a successful lookup at load α. That is ≈1.17 at 0.25, 1.5 at 0.5, ≈2 at 0.66 and **5.5** at 0.9. This is why real tables resize long before they are full.
:::

## Challenge problems

**Challenge 1: Group anagrams in O(n·k).** Group `["eat","tea","tan","ate","nat","bat"]` into lists of anagrams. Use a dict with a hashable signature key. Give two signatures and their complexity.

:::answer Solution
```python
from collections import defaultdict

def group_anagrams(words):
    groups = defaultdict(list)
    for w in words:
        counts = [0] * 26
        for ch in w:
            counts[ord(ch) - ord("a")] += 1
        groups[tuple(counts)].append(w)
    return list(groups.values())

print(group_anagrams(["eat", "tea", "tan", "ate", "nat", "bat"]))
print({"".join(sorted(w)) for w in ["eat", "tea", "tan"]})
```
- **L4** `defaultdict(list)` creates an empty bucket the first time each signature appears.
- **L6–L8** A signature made of 26 letter counts costs O(k) per word of length k. Anagrams have identical counts.
- **L9** Lists are unhashable, so the counts are converted to a **tuple**, which makes a valid dict key (§8.2).
- **L13** The alternative signature `"".join(sorted(w))` costs O(k log k) per word. It is simpler, and fine for short words.
:::

**Challenge 2: Two-sum in one pass.** Return the indices of the two numbers in `nums` that add up to `target`, in O(n) time. Explain why checking *before* inserting handles `nums = [3, 3]`.

:::answer Solution
```python
def two_sum(nums, target):
    index_of = {}
    for i, x in enumerate(nums):
        j = index_of.get(target - x)
        if j is not None:
            return j, i
        index_of[x] = i
    return None

print(two_sum([2, 7, 11, 15], 9), two_sum([3, 3], 6), two_sum([1, 2], 7))
```
- **L2** The dict maps each value seen so far to its index.
- **L4** For each x, look up the complement in O(1) average time.
- **L5** Compare with `is not None`, because the index 0 is falsy (§2.5)!
- **L6** Found it: the earlier index and the current one.
- **L7** Insert **after** checking. For `[3, 3]`, the first 3 doesn't find its complement (the dict is empty) and is stored. The second 3 finds the first. Inserting first would make an element pair with itself.
:::

**Challenge 3: A hashable, value-based Point.** Write a class `Point(x, y)` that can be a dict key: equal coordinates must find the same entry, and coordinates must be read-only so the hash cannot change. Then show that `{Point(1, 2): "a"}[Point(1, 2)]` works.

:::answer Solution
```python
class Point:
    __slots__ = ("_x", "_y")

    def __init__(self, x, y):
        self._x, self._y = x, y

    @property
    def x(self):
        return self._x

    @property
    def y(self):
        return self._y

    def __eq__(self, other):
        if not isinstance(other, Point):
            return NotImplemented
        return (self._x, self._y) == (other._x, other._y)

    def __hash__(self):
        return hash((self._x, self._y))

    def __repr__(self):
        return f"Point({self._x}, {self._y})"

d = {Point(1, 2): "a"}
print(d[Point(1, 2)], Point(1, 2) == Point(1, 2), len({Point(0, 0), Point(0, 0)}))
try:
    Point(1, 2).x = 5
except AttributeError as e:
    print("read-only:", e)
```
- **L2** `__slots__` stops arbitrary new attributes and saves memory (Module 17).
- **L7–L13** Read-only **properties**: there is a getter and no setter, so `p.x = 5` raises `AttributeError` (Module 13).
- **L15–L18** Value equality. Return `NotImplemented` for foreign types so Python can try the other operand's `__eq__`.
- **L20–L21** Hash the same tuple that `__eq__` compares. This guarantees the contract "equal implies equal hash", and the hash combines both fields well.
- **L26** A new but equal `Point` finds the entry, and the set contains one element.
- In practice, `@dataclass(frozen=True)` generates all of this automatically (Module 13).
:::
