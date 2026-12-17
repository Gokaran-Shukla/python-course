---
title: Iterators, Generators and Lazy Evaluation
part: Part III · Pythonic Programming (Advanced)
focus: ★★ Memory-relevant
time: 6 h
summary: The iteration protocol (__iter__/__next__), iterables vs iterators, generator functions and expressions, generator memory savings, yield from and delegation, send/close, pipelines for streaming big data, and the itertools toolbox.
---

`for` loops work on lists, files, dicts, ranges and generators because they all speak one small protocol. Generators let you produce values **lazily**, one at a time, so you can process a 100 GB file or an infinite sequence in constant memory.

## 12.1 The iteration protocol

- An **iterable** is any object with `__iter__()` that returns an iterator: lists, strings, dicts, files, ranges…
- An **iterator** has `__next__()`, which returns the next item or raises `StopIteration`. An iterator's own `__iter__` returns itself.

A `for` loop is just this:

```python
items = ["a", "b", "c"]
it = iter(items)            # calls items.__iter__()
while True:
    try:
        x = next(it)        # calls it.__next__()
    except StopIteration:
        break
    print(x)
```

**Iterators are single-use.** Once exhausted, they stay exhausted. Iterables such as lists can produce fresh iterators again and again.

```python
nums = [1, 2, 3]
it = iter(nums)
print(list(it), list(it))      # [1, 2, 3] []: exhausted
print(list(nums), list(nums))  # a list is re-iterable
squares = map(lambda x: x * x, nums)   # map, filter, zip, enumerate return iterators
print(sum(squares), sum(squares))      # 14 0
```

A class-based iterator:

```python
class Countdown:
    def __init__(self, start):
        self.current = start
    def __iter__(self):
        return self
    def __next__(self):
        if self.current <= 0:
            raise StopIteration
        self.current -= 1
        return self.current + 1

print(list(Countdown(5)))
```

:::quiz single
After `it = iter([1, 2]); a = list(it); b = list(it)`, what is `b`?
- [ ] `[1, 2]`
- [x] `[]`
- [ ] `None`
- [ ] StopIteration is raised
> The iterator was exhausted by the first `list()`. `list()` catches the StopIteration internally.
:::

:::quiz multi
Which of these return single-use *iterators* (not re-iterable containers)?
- [x] `map(str, [1, 2])`
- [x] `zip("ab", "cd")`
- [ ] `range(5)`
- [x] `(x for x in "abc")`
- [ ] `[x for x in "abc"]`
> `range` is a lazy but re-iterable **sequence**. A list comprehension builds a list.
:::

## 12.2 Generator functions

A function containing `yield` is a **generator function**. Calling it does **not** run the body. It returns a **generator object** (an iterator). Each `next()` resumes the body until the next `yield`, then **suspends** it with all local state preserved.

```python viz
def countdown(n):
    while n > 0:
        yield n
        n -= 1

g = countdown(3)
a = next(g)
b = next(g)
rest = list(g)
print(a, b, rest)
```

```python
def fibonacci():
    a, b = 0, 1
    while True:              # an infinite generator is fine: it is lazy
        yield a
        a, b = b, a + b

from itertools import islice
print(list(islice(fibonacci(), 15)))
```

:::deep How can a function pause?
A generator owns its **frame object** (locals plus instruction pointer), which normally dies when a function returns. `yield` saves the frame's state and returns control to the caller, and `next()` resumes it. You can inspect it with `g.gi_frame.f_locals` and `g.gi_frame.f_lasti`. This same machinery underlies `async`/`await` (Module 20).
:::

:::quiz single
What happens when you call a generator function `gen()`?
- [ ] Its body runs to completion and returns a list
- [x] It returns a generator object; the body starts only on the first `next()`
- [ ] It runs until the first `yield` and returns that value
- [ ] It raises StopIteration
> Calling a generator function only creates the generator. Execution is lazy.
:::

## 12.3 Generator expressions and the memory win

`(expr for x in iterable)` is the lazy twin of a list comprehension.

```python
import sys
n = 1_000_000
lst = [x * x for x in range(n)]
gen = (x * x for x in range(n))
print(f"list: {sys.getsizeof(lst):>10,} bytes  (plus ~28 MB of int objects)")
print(f"gen : {sys.getsizeof(gen):>10,} bytes  (constant, whatever n is)")
print(sum(gen) == sum(lst))
```

Pass generators straight into consumers: `sum(x*x for x in data)`, `max(len(l) for l in f)`, `any(...)`, `"".join(...)`. A sole argument needs no extra parentheses.

**Short-circuiting:** `any` and `all` stop as soon as the result is known, so with a generator the remaining items are **never computed**:

```python
def expensive(x):
    print("checking", x)
    return x > 2

print(any(expensive(x) for x in [1, 3, 5, 7]))   # stops after 3
```

:::quiz single
Which uses O(1) memory regardless of `n`?
- [ ] `sum([i for i in range(n)])`
- [x] `sum(i for i in range(n))`
- [ ] `sum(list(range(n)))`
- [ ] `sorted(range(n))[-1]`
> The generator expression produces one value at a time. The others materialise n values.
:::

## 12.4 Streaming pipelines

Chain generators like Unix pipes. Each stage pulls one item at a time from the previous stage, so **the whole pipeline uses constant memory**, however large the input is.

```python
import io

raw = io.StringIO("""# time  energy
0.0  -10.5
0.5  -10.7
bad line
1.0  -10.9
1.5  -11.4
""")

def read_lines(f):
    for line in f:
        yield line.rstrip("\n")

def skip_comments(lines):
    return (l for l in lines if l.strip() and not l.startswith("#"))

def parse(lines):
    for l in lines:
        try:
            t, e = map(float, l.split())
            yield t, e
        except ValueError:
            print(f"  skipping malformed line: {l!r}")

def running_min(pairs):
    best = float("inf")
    for t, e in pairs:
        best = min(best, e)
        yield t, e, best

for t, e, m in running_min(parse(skip_comments(read_lines(raw)))):
    print(f"t={t:.1f}  E={e:6.2f}  min so far={m:6.2f}")
```

With a real file, replace `io.StringIO(...)` with `open("huge.log")`. A file object is itself a lazy line iterator.

:::quiz multi
In a generator pipeline `c(b(a(source)))`, which statements are true?
- [x] Items flow through all stages one at a time
- [x] Peak memory does not grow with the input length (for stateless stages)
- [ ] Stage `a` processes the whole input before `b` starts
- [x] Nothing runs until the final consumer asks for items
> Pull-based laziness: the final `for` loop drives everything.
:::

## 12.5 yield from, return values, send and close

`yield from sub` delegates to a sub-generator. It forwards values, `send`, exceptions and the sub-generator's `return` value:

```python
def walk(tree):
    """Recursively yield the leaves of nested lists."""
    for node in tree:
        if isinstance(node, list):
            yield from walk(node)
        else:
            yield node

print(list(walk([1, [2, [3, 4]], [[5]], 6])))

def averager():
    total = count = 0
    while True:
        x = yield                   # receive a value via send()
        if x is None:
            return total / count    # becomes StopIteration.value
        total += x; count += 1

def delegate(results):
    results.append((yield from averager()))

res = []
g = delegate(res)
next(g)                             # "prime" the generator up to its first yield
for v in [10, 20, 60]:
    g.send(v)
try:
    g.send(None)
except StopIteration:
    pass
print(res)
```

`gen.close()` raises `GeneratorExit` inside the generator, so its `finally` blocks run. That makes generators safe for resource cleanup:

```python
def reader():
    print("open resource")
    try:
        for i in range(10):
            yield i
    finally:
        print("close resource")

g = reader()
print(next(g), next(g))
g.close()                          # also happens automatically when g is garbage-collected
```

:::quiz single
What does `yield from walk(node)` do in the recursive tree walker?
- [ ] Returns the sub-generator object as a single item
- [x] Yields every item produced by the sub-generator, one by one
- [ ] Converts the sub-generator into a list
- [ ] Restarts the outer generator
> It is roughly `for x in walk(node): yield x`, plus correct forwarding of send, throw and return values.
:::

## 12.6 The itertools toolbox

```python
import itertools as it, operator

print(list(it.islice(it.count(10, 5), 4)))                 # infinite counter, sliced
print(list(it.islice(it.cycle("AB"), 5)))
print(list(it.accumulate([1, 2, 3, 4])), list(it.accumulate([1, 2, 3, 4], operator.mul)))
print(list(it.chain([1, 2], (3, 4), "ab")))                 # concatenate iterables lazily
print([(k, len(list(g))) for k, g in it.groupby("aaabccaa")])   # consecutive groups only!
print(list(it.pairwise([1, 4, 9, 16])))                     # (3.10+) sliding pairs
print(list(it.batched(range(7), 3)) if hasattr(it, "batched") else "batched needs 3.12")
print(list(it.product("ab", [0, 1])))                       # Cartesian product
print(list(it.permutations("abc", 2)))
print(list(it.combinations(range(4), 2)))
print(list(it.combinations_with_replacement("ab", 2)))
print(list(it.takewhile(lambda x: x < 5, [1, 3, 6, 2])), list(it.dropwhile(lambda x: x < 5, [1, 3, 6, 2])))
print(list(it.starmap(pow, [(2, 3), (3, 2)])), list(it.zip_longest("ab", "xyz", fillvalue="-")))
a, b = it.tee(iter(range(3)))       # split one iterator into two independent ones
print(list(a), list(b))
```

:::warn `groupby` groups only consecutive items
To group every occurrence of a key, **sort by that key first**: `groupby(sorted(data, key=k), key=k)`. Or use a `defaultdict(list)`.
:::

:::quiz single
What does `[k for k, _ in itertools.groupby("aabbaa")]` return?
- [ ] `['a', 'b']`
- [x] `['a', 'b', 'a']`
- [ ] `['aa', 'bb', 'aa']`
- [ ] `['a', 'a', 'b', 'b', 'a', 'a']`
> Each run of consecutive equal elements becomes one group.
:::

:::quiz multi
Which are lazy (produce items on demand)?
- [x] `itertools.permutations("abcdefghij")`
- [x] `itertools.count()`
- [x] `itertools.chain.from_iterable(map(range, range(5)))`
- [ ] `sorted(itertools.count())`
> `sorted` must materialise everything, so it would never finish on an infinite iterator.
:::

## Practice exercises (auto-graded)

Write the code in the editor and press **▶ Run tests**. The tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

:::exercise A lazy batching generator
Write a generator `batched(iterable, n)`. It yields tuples of up to `n` items. It must be **lazy**: it must work on an infinite iterator, and it must never pull more items than it needs. Don't use `itertools.batched`.
```python starter
def batched(iterable, n):
    # Hint: get an iterator with iter(), then take n items at a time with itertools.islice
    ...
```
```python solution
from itertools import islice

def batched(iterable, n):
    it = iter(iterable)
    while True:
        chunk = tuple(islice(it, n))
        if not chunk:
            return
        yield chunk
```
```python tests
assert list(batched(range(7), 3)) == [(0, 1, 2), (3, 4, 5), (6,)]
from itertools import count
g = batched(count(), 2)
assert next(g) == (0, 1) and next(g) == (2, 3), "must work lazily on an infinite iterator"
import types
assert isinstance(batched([], 2), types.GeneratorType), "batched must be a generator function"
assert list(batched([], 2)) == []
```
:::

:::exercise Running mean pipeline
Write a generator `running_mean(values)`. It yields the mean of all values seen so far after each new value, in O(1) memory.
```python starter
def running_mean(values):
    seen = []
    for v in values:
        seen.append(v)
        yield sum(seen) / len(seen)
```
```python solution
def running_mean(values):
    total = 0.0
    for n, v in enumerate(values, 1):
        total += v
        yield total / n
```
```python tests
assert list(running_mean([2, 4, 6])) == [2.0, 3.0, 4.0]
assert list(running_mean([])) == []
assert "append" not in __SOURCE__ and "list(" not in __SOURCE__, "keep O(1) memory: no stored history"
```
:::

## Module project: a streaming statistics engine for huge files

**Goal.** Write a pipeline that processes a (simulated) 5-million-line molecular-dynamics log in **constant memory**. Requirements:

1. Generate the synthetic log lazily (do not write it to disk).
2. Parse `step temperature energy` lines, skipping corrupt ones.
3. Compute the streaming mean and variance of temperature (Welford, from Module 2), the min and max energy, and a moving average of the energy over a window of 1000 using a deque.
4. Report the throughput (lines per second) and confirm with `tracemalloc` that the peak memory stays small.

:::answer Full solution with explanation
```python
import math, random, time, tracemalloc
from collections import deque

def synthetic_log(n, seed=0):
    rng = random.Random(seed)
    for step in range(n):
        if rng.random() < 1e-4:
            yield "### corrupted ###"
            continue
        T = 300 + rng.gauss(0, 5)
        E = -1000 + 0.01 * step ** 0.5 + rng.gauss(0, 0.5)
        yield f"{step} {T:.3f} {E:.4f}"

def parse(lines):
    for line in lines:
        parts = line.split()
        if len(parts) != 3:
            continue
        try:
            yield int(parts[0]), float(parts[1]), float(parts[2])
        except ValueError:
            continue

def moving_average(records, window):
    buf, total = deque(), 0.0
    for step, T, E in records:
        buf.append(E)
        total += E
        if len(buf) > window:
            total -= buf.popleft()
        yield step, T, E, total / len(buf)

def summarise(stream):
    n, mean, m2 = 0, 0.0, 0.0
    emin, emax, last_ma = math.inf, -math.inf, None
    for step, T, E, ma in stream:
        n += 1
        d = T - mean
        mean += d / n
        m2 += d * (T - mean)
        emin, emax, last_ma = min(emin, E), max(emax, E), ma
    return {"records": n, "T_mean": mean, "T_std": math.sqrt(m2 / (n - 1)),
            "E_min": emin, "E_max": emax, "E_moving_avg_last": last_ma}

N = 300_000
tracemalloc.start()
t0 = time.perf_counter()
result = summarise(moving_average(parse(synthetic_log(N)), window=1000))
elapsed = time.perf_counter() - t0
current, peak = tracemalloc.get_traced_memory()
tracemalloc.stop()
for k, v in result.items():
    print(f"{k:18} {v:.4f}" if isinstance(v, float) else f"{k:18} {v}")
print(f"{N / elapsed:,.0f} lines/s, peak traced memory {peak / 1024:.0f} KiB")
```

- **L4–L12** The data source is a generator. Nothing is stored. A private `random.Random(seed)` makes it reproducible without touching global random state. About 1 line in 10⁴ is corrupted.
- **L14–L22** The parse stage validates the field count and the numeric conversion, silently dropping bad lines. In production, count them or log them.
- **L24–L31** The moving average keeps a **running total** and a deque bounded to the window. Each record costs O(1), not O(window). Memory is O(window), independent of N.
- **L33–L43** A single-pass Welford accumulator for the temperature, plus running min and max for the energy. Only a handful of floats are kept.
- **L46–L51** `tracemalloc` (Module 17) records the peak memory allocated by Python during the run.
- **L48** The whole pipeline is a nested call. Execution is driven entirely by `summarise`'s `for` loop pulling items.
- **L52–L54** Expect T_mean ≈ 300 and T_std ≈ 5, with a peak of only a few tens of KiB (dominated by the window of 1000 floats). Set N = 5 000 000 locally: the time grows linearly while the peak memory **stays flat**. That is the payoff of laziness.
:::

## Challenge problems

**Challenge 1: Sliding windows of any iterable.** Write `windows(iterable, k)` that yields tuples of k consecutive items from **any** iterable (including generators and infinite ones), using O(k) memory.

:::answer Solution
```python
from collections import deque
from itertools import count, islice

def windows(iterable, k):
    it = iter(iterable)
    win = deque(islice(it, k), maxlen=k)
    if len(win) == k:
        yield tuple(win)
    for x in it:
        win.append(x)
        yield tuple(win)

print(list(windows("abcde", 3)))
print(list(islice(windows(count(), 4), 3)))
print(list(windows([1, 2], 3)))
```
- **L5** Get a real iterator so that the first k items are consumed once and the loop continues from there. With a list, `iter` gives a fresh cursor. With a generator, it returns the generator itself.
- **L6** Fill the first window. `maxlen=k` makes later appends evict the oldest item automatically.
- **L7–L8** Only yield if the input had at least k items.
- **L9–L11** Each new item slides the window by one. Converting to a tuple yields an immutable snapshot that the consumer can keep safely.
- **L14** It works on an infinite `count()`, because everything is lazy.
:::

**Challenge 2: Round-robin merge.** Implement `roundrobin(*iterables)`: `roundrobin("ABC", "D", "EF")` gives A D E B F C. It must work with iterables of different lengths and stop when all are exhausted.

:::answer Solution
```python
from collections import deque

def roundrobin(*iterables):
    queue = deque(iter(x) for x in iterables)
    while queue:
        it = queue.popleft()
        try:
            yield next(it)
        except StopIteration:
            continue
        queue.append(it)

print("".join(roundrobin("ABC", "D", "EF")))
```
- **L4** A queue of iterators, one per input.
- **L5–L6** Take the next iterator in turn.
- **L7–L10** Try to get one item from it. If it is exhausted, drop it (`continue` without re-queuing).
- **L11** Otherwise put it at the back of the queue, which gives the round-robin order. Each yield is O(1), and the loop ends when every iterator has been removed.
:::

**Challenge 3: Prime generator, unbounded.** Write `primes()` that yields primes forever using an **incremental sieve** with a dict of "next composite → its prime factors", so memory is proportional to the number of primes found so far.

:::answer Solution
```python
from itertools import count, islice

def primes():
    composites = {}
    for n in count(2):
        factors = composites.pop(n, None)
        if factors is None:
            yield n
            composites[n * n] = [n]
        else:
            for p in factors:
                composites.setdefault(n + p, []).append(p)

print(list(islice(primes(), 20)))
g = primes()
print([next(g) for _ in range(1000)][-1])
```
- **L4** `composites` maps an upcoming composite number to the list of primes that "mark" it.
- **L5** Test every integer from 2 upwards, forever (lazily).
- **L6** If n is in the dict, it is composite. Pop it, because we won't need that entry again, which keeps memory small.
- **L7–L9** If n was not marked, it is prime. Yield it, then schedule its first relevant composite, n², exactly as the classic sieve starts crossing out at p².
- **L10–L12** For a composite n, move each of its marking primes p forward to the next multiple n + p. This is the classic sieve, done lazily one number at a time.
- **L16** The 1000th prime is 7919.
:::
