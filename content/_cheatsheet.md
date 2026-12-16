# Cheat sheet

The essential facts from the whole course on one page. Each row links back to its module.

## Complexity of built-in operations

| Operation | list | deque | dict / set | sorted list + bisect | heapq |
|---|---|---|---|---|---|
| index `x[i]` | O(1) | O(n) | – | O(1) | – |
| append / push | O(1)* | O(1) both ends | O(1)* insert | O(n) insort | O(log n) |
| pop end / pop min | O(1) | O(1) both ends | O(1) delete | O(1) end | O(log n) |
| insert/delete at front | **O(n)** | O(1) | – | O(n) | – |
| membership `x in c` | **O(n)** | O(n) | **O(1)** avg | O(log n) | O(n) |
| min/max | O(n) | O(n) | O(n) | O(1) | O(1) min |
| sort | O(n log n) | – | – | already sorted | – |

\* amortised. See [Module 7](modules/07-lists-tuples-internals.html), [Module 8](modules/08-dicts-sets-hashing.html) and [Module 9](modules/09-data-structures-linear.html).

## The memory model in seven rules ([Module 5](modules/05-memory-model.html))

1. Names are references to objects; assignment never copies.
2. `is` compares identity; `==` compares value. Use `is` only for `None` and other singletons.
3. Mutating an object is visible through every alias; rebinding a name is not.
4. `+=` mutates mutable objects in place, and rebinds immutable ones.
5. `a[:]`, `list(a)` and `copy.copy` are **shallow**; `copy.deepcopy` copies recursively.
6. `[[0]*n]*m` repeats **one** row m times. Use a comprehension instead.
7. Default arguments are evaluated once: use `None` plus a check inside the function.

## Memory management ([Module 17](modules/17-memory-management.html))

- Refcount → 0 means the object is freed immediately. Cycles are freed by the `gc` cycle collector.
- `sys.getsizeof` is shallow. For whole structures, measure the deep size or use `tracemalloc` snapshots.
- `__slots__` removes the per-instance `__dict__`. A Python float costs 24 B; a NumPy float64 costs 8 B.
- `weakref` (WeakValueDictionary, WeakMethod, finalize) for caches and callbacks.
- pymalloc serves blocks ≤ 512 B from pools and arenas. An arena is freed only when it is completely empty.

## Idioms

```text
for i, x in enumerate(xs, 1): ...                  # index + item
for a, b in zip(xs, ys, strict=True): ...           # lockstep, length-checked
counts = Counter(words); groups = defaultdict(list) # tallies and grouping
seen = set(); unique = list(dict.fromkeys(xs))      # order-preserving dedup
"".join(parts)                                       # build strings in O(n)
with open(p, encoding="utf-8") as f: ...            # always a context manager + encoding
total = sum(x * x for x in data)                    # generator: O(1) memory
heapq.nsmallest(k, xs); bisect.bisect_left(a, x)    # top-k; binary search
@functools.cache / @lru_cache(maxsize=N)            # memoisation
@dataclass(frozen=True, slots=True)                 # value objects
if __name__ == "__main__": main()                   # import-safe scripts
```

## Concurrency decision ([Module 20](modules/20-concurrency-parallelism.html))

| Work is… | Use |
|---|---|
| I/O-bound, tens to hundreds of tasks | `ThreadPoolExecutor` |
| I/O-bound, thousands of connections | `asyncio` |
| CPU-bound pure Python | `ProcessPoolExecutor` (or the free-threaded 3.13t build) |
| CPU-bound numeric | NumPy vectorisation → Numba/Cython → processes/MPI |

## NumPy performance ([Module 21](modules/21-high-performance-numpy.html))

- Views (slices, `.T`, reshape) share memory; fancy and boolean indexing copy.
- Loop over the last axis innermost (C order). Use broadcasting with `[:, None]`.
- Avoid temporaries: `np.multiply(a, b, out=c); c += d`. Use `einsum` for contractions.
- `np.sum` is pairwise; sequential float32 accumulation drifts. Compare floats with `np.allclose` or `math.isclose`.
