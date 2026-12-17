---
title: Algorithms and Complexity Analysis
part: Part II · Core Data Structures & Memory (Intermediate)
focus: ★★★ Core focus
time: 10 h
summary: Big-O, Θ and amortised reasoning; measuring with timeit and cProfile; divide and conquer (merge sort, quicksort, master theorem); the comparison-sorting lower bound; two pointers and sliding windows; dynamic programming (memoisation and tabulation); greedy algorithms; backtracking.
---

Data structures store information. **Algorithms** transform it. This module gives you the vocabulary to predict performance before you run code, the tools to measure it when you do, and the core design paradigms behind almost every algorithm you will meet.

## 11.1 Asymptotic notation

We describe how running time (or memory) **grows** with the input size n, ignoring constant factors and lower-order terms.

| Notation | Meaning | Example |
|---|---|---|
| O(f) | upper bound: grows **at most** like f | insertion sort is O(n²) |
| Ω(f) | lower bound: **at least** like f | comparison sorting is Ω(n log n) |
| Θ(f) | tight: both | merge sort is Θ(n log n) |
| amortised | average per operation over a worst-case sequence | `list.append` is O(1) amortised |

Growth rates, from best to worst: O(1) < O(log n) < O(√n) < O(n) < O(n log n) < O(n²) < O(n³) < O(2ⁿ) < O(n!).

```python
import math
print(f"{'n':>8} {'log n':>7} {'n log n':>10} {'n^2':>12} {'2^n':>12}")
for n in [10, 100, 1000, 10**6]:
    two_n = f"{2**n:.2e}" if n <= 1000 else "astronomical"
    print(f"{n:>8} {math.log2(n):>7.1f} {n*math.log2(n):>10.3g} {n**2:>12.3g} {two_n:>12}")
```

**Rules of thumb for 1 second of pure Python** (about 10⁷ simple operations): n ≤ 10⁷ for O(n), about 10⁶ for O(n log n), about 3000 for O(n²), about 200 for O(n³), and about 25 for O(2ⁿ). NumPy or compiled code moves each limit up by roughly 10–100×.

**Analysing code:** sequential blocks add, nested loops multiply, and a loop that halves its range each time contributes log n.

```python
def f(n):
    total = 0
    for i in range(n):          # n
        j = 1
        while j < n:            # log n: j doubles
            total += 1
            j *= 2
    return total                 # O(n log n)

print(f(1024), 1024 * 10)
```

:::quiz single
What is the complexity of this function?
```python norun
def g(a):
    for i in range(len(a)):
        for j in range(i):
            if a[i] == a[j]:
                return True
    return False
```
- [ ] O(n)
- [ ] O(n log n)
- [x] O(n²)
- [ ] O(2ⁿ)
> The inner loop runs 0 + 1 + … + (n−1) = n(n−1)/2 times in the worst case. Using a set would make it O(n).
:::

:::quiz multi
Which statements are correct?
- [x] O(3n² + 100n + 7) = O(n²)
- [x] An O(n log n) algorithm can be slower than an O(n²) one for small n
- [ ] O(log₂ n) and O(log₁₀ n) are different complexity classes
- [x] Θ(n) implies both O(n) and Ω(n)
> Constants matter in practice: insertion sort beats merge sort for n below about 20, which is why Timsort uses it on short runs. Logarithms in different bases differ only by a constant factor.
:::

## 11.2 Measuring: timeit, perf_counter and cProfile

Never guess, **measure**. Use `time.perf_counter()` for wall time, `timeit` for micro-benchmarks (it repeats, disables the GC, and you take the minimum), and `cProfile` to find hot spots in whole programs.

```python
import timeit
setup = "data = list(range(10_000)); s = set(data)"
for stmt in ["9_999 in data", "9_999 in s", "sorted(data)", "data.sort()"]:
    t = min(timeit.repeat(stmt, setup, number=200, repeat=3)) / 200
    print(f"{stmt:15} {t * 1e6:9.2f} µs")
```

```python
import cProfile, pstats, io

def slow_unique(xs):
    out = []
    for x in xs:
        if x not in out:
            out.append(x)
    return out

def work():
    data = [i % 500 for i in range(20_000)]
    slow_unique(data)
    sorted(data)

pr = cProfile.Profile()
pr.enable(); work(); pr.disable()
s = io.StringIO()
pstats.Stats(pr, stream=s).sort_stats("cumulative").print_stats(5)
print(s.getvalue()[:1200])
```

:::tip Benchmarking hygiene
1. Warm up, repeat, and report the **minimum** or the median, not a single run.
2. Benchmark realistic sizes and data distributions.
3. Change one thing at a time.
4. Beware of caches (and `functools.lru_cache`) making later runs look faster.
5. For scaling, plot time against n on **log–log axes**: the slope is the exponent (this module's project).
:::

:::quiz single
Why does `timeit` report the *minimum* of several repeats as the most reliable estimate?
- [ ] The minimum is the average
- [x] Noise from other processes and the OS only ever adds time; the minimum is closest to the true cost
- [ ] Python runs faster on later repeats only
- [ ] The maximum would include garbage collection
> Interference inflates timings; it never makes code faster than it really is.
:::

## 11.3 Divide and conquer: merge sort and quicksort

**Divide and conquer:** split the problem, solve the parts recursively, combine the results. The cost follows a recurrence. The **master theorem** solves T(n) = a·T(n/b) + O(n^d):

- if d > log_b a, then T = O(n^d);
- if d = log_b a, then T = O(n^d log n);
- if d < log_b a, then T = O(n^(log_b a)).

Merge sort is T(n) = 2T(n/2) + O(n). Here a = 2, b = 2 and d = 1 = log₂2, so T = **O(n log n)**.

```python
def merge_sort(a):
    if len(a) <= 1:
        return a
    mid = len(a) // 2
    left, right = merge_sort(a[:mid]), merge_sort(a[mid:])
    out, i, j = [], 0, 0
    while i < len(left) and j < len(right):
        if left[i] <= right[j]:          # <= keeps the sort stable
            out.append(left[i]); i += 1
        else:
            out.append(right[j]); j += 1
    out.extend(left[i:]); out.extend(right[j:])
    return out

import random
def quicksort(a):
    if len(a) <= 1:
        return a
    pivot = random.choice(a)             # a random pivot avoids the O(n²) worst case on sorted input
    less = [x for x in a if x < pivot]
    equal = [x for x in a if x == pivot]  # three-way partition handles duplicates
    greater = [x for x in a if x > pivot]
    return quicksort(less) + equal + quicksort(greater)

data = [random.randint(0, 99) for _ in range(20)]
print(merge_sort(data) == quicksort(data) == sorted(data))
```

| Algorithm | Best | Average | Worst | Extra memory | Stable |
|---|---|---|---|---|---|
| insertion sort | n | n² | n² | 1 | yes |
| merge sort | n log n | n log n | n log n | n | yes |
| quicksort (random pivot) | n log n | n log n | n² (rare) | log n (in place) | no |
| heapsort | n log n | n log n | n log n | 1 | no |
| Timsort (Python) | **n** | n log n | n log n | n | yes |
| counting / radix sort | n + k | n + k | n + k | n + k | yes |

:::deep The Ω(n log n) lower bound
Any comparison sort is a binary decision tree whose leaves are the n! possible orderings. A tree of height h has at most 2ʰ leaves, so h ≥ log₂(n!) ≈ n log₂ n − 1.44n. Non-comparison sorts (counting, radix) escape the bound by using the key values directly, for example small integers.
:::

:::quiz single
Using the master theorem, T(n) = 2T(n/2) + O(1) (for example, finding the max by divide and conquer) is…
- [x] O(n)
- [ ] O(n log n)
- [ ] O(log n)
- [ ] O(n²)
> a = 2, b = 2 and d = 0 < log₂2 = 1, so T = O(n^1).
:::

:::quiz multi
Which statements about sorting are true?
- [x] No comparison sort can beat Ω(n log n) in the worst case
- [x] Quicksort with a fixed first-element pivot degrades to O(n²) on already sorted input
- [ ] Merge sort sorts in place with O(1) extra memory
- [x] Counting sort can be O(n) for small integer keys
> The standard merge sort needs O(n) auxiliary space.
:::

## 11.4 Two pointers, sliding windows and binary search on the answer

These patterns turn O(n²) brute force into O(n) or O(n log n).

```python
def pair_with_sum_sorted(a, target):        # two pointers on sorted data
    i, j = 0, len(a) - 1
    while i < j:
        s = a[i] + a[j]
        if s == target: return a[i], a[j]
        if s < target: i += 1
        else: j -= 1
    return None

def longest_unique_substring(s):            # variable-size sliding window
    last, start, best = {}, 0, 0
    for i, ch in enumerate(s):
        if last.get(ch, -1) >= start:
            start = last[ch] + 1           # shrink the window past the duplicate
        last[ch] = i
        best = max(best, i - start + 1)
    return best

print(pair_with_sum_sorted([1, 3, 4, 6, 9, 11], 13), longest_unique_substring("abcabcbb"))
```

**Binary search on the answer:** when a predicate is monotonic in a parameter ("can we do it with capacity C?"), binary-search the smallest feasible value. The same idea gives the bisection method for root finding.

```python
def min_capacity(weights, days):
    def feasible(cap):
        d, load = 1, 0
        for w in weights:
            if load + w > cap:
                d, load = d + 1, 0
            load += w
        return d <= days
    lo, hi = max(weights), sum(weights)
    while lo < hi:
        mid = (lo + hi) // 2
        if feasible(mid): hi = mid
        else: lo = mid + 1
    return lo

def bisect_root(f, a, b, tol=1e-12):
    fa = f(a)
    while b - a > tol:
        m = (a + b) / 2
        if (f(m) > 0) == (fa > 0): a, fa = m, f(m)
        else: b = m
    return (a + b) / 2

print(min_capacity([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 5), bisect_root(lambda x: x**3 - 2, 0, 2))
```

:::quiz single
The sliding-window "longest substring without repeats" algorithm above runs in…
- [x] O(n)
- [ ] O(n log n)
- [ ] O(n²)
- [ ] O(2ⁿ)
> `start` only moves forward and each character is processed once. Dict operations are O(1).
:::

## 11.5 Dynamic programming

DP applies when a problem has **optimal substructure** (an optimal solution is built from optimal sub-solutions) and **overlapping subproblems** (the same subproblems recur). There are two styles:

- **Top-down memoisation**: write the recursion, cache the results (`functools.cache`).
- **Bottom-up tabulation**: fill a table in dependency order. This avoids recursion limits and often allows memory reduction.

**Example 1: coin change**, the fewest coins to make an amount:

```python
from functools import cache

def min_coins_memo(coins, amount):
    @cache
    def best(a):
        if a == 0: return 0
        if a < 0: return float("inf")
        return 1 + min(best(a - c) for c in coins)
    r = best(amount)
    return -1 if r == float("inf") else r

def min_coins_table(coins, amount):
    INF = float("inf")
    dp = [0] + [INF] * amount               # dp[a] = fewest coins for amount a
    for a in range(1, amount + 1):
        for c in coins:
            if c <= a and dp[a - c] + 1 < dp[a]:
                dp[a] = dp[a - c] + 1
    return -1 if dp[amount] == INF else dp[amount]

print(min_coins_memo((1, 5, 10, 25), 63), min_coins_table([1, 5, 10, 25], 63), min_coins_table([4, 7], 5))
```

**Example 2: 0/1 knapsack** with O(W) memory. Iterate the capacity **downwards** so that each item is used at most once:

```python
def knapsack(items, W):
    dp = [0] * (W + 1)                      # dp[w] = best value with capacity w
    for weight, value in items:
        for w in range(W, weight - 1, -1):  # downward: dp[w - weight] is still the previous row
            dp[w] = max(dp[w], dp[w - weight] + value)
    return dp[W]

print(knapsack([(1, 1), (3, 4), (4, 5), (5, 7)], 7))
```

**Example 3: edit distance** (Levenshtein), the basis of spell-checking and sequence alignment in bioinformatics:

```python
def edit_distance(a, b):
    prev = list(range(len(b) + 1))
    for i in range(1, len(a) + 1):
        cur = [i] + [0] * len(b)
        for j in range(1, len(b) + 1):
            cost = 0 if a[i - 1] == b[j - 1] else 1
            cur[j] = min(prev[j] + 1,        # deletion
                         cur[j - 1] + 1,     # insertion
                         prev[j - 1] + cost) # substitution / match
        prev = cur
    return prev[-1]

print(edit_distance("kitten", "sitting"), edit_distance("graphene", "graphite"))
```

:::tip The DP recipe
1. Define the **state** precisely ("dp[i][j] = edit distance between a[:i] and b[:j]").
2. Write the **recurrence** and the base cases.
3. Pick an **evaluation order** in which dependencies are computed first.
4. Read off the answer; reconstruct choices if needed.
5. Optimise memory (keep only the rows you need).
:::

:::quiz single
In the 1-D 0/1 knapsack, why must the inner loop over capacity run *downwards*?
- [ ] It's faster
- [x] So `dp[w - weight]` still holds the value from *before* this item, preventing the item from being used twice
- [ ] Because Python ranges must decrease
- [ ] It doesn't matter
> Iterating upwards would read values already updated with the current item. That gives the *unbounded* knapsack, where items can be reused.
:::

:::quiz multi
Which problems have the overlapping-subproblem structure that makes DP effective?
- [x] Fibonacci numbers
- [x] Edit distance
- [ ] Binary search
- [x] Longest common subsequence
- [ ] Merge sort
> Binary search and merge sort split into *disjoint* subproblems (that is divide and conquer). Nothing is recomputed, so memoisation gains nothing.
:::

## 11.6 Greedy algorithms and backtracking

**Greedy:** make the locally best choice and never reconsider. It is correct only when you can prove that a greedy choice is always part of some optimal solution (an *exchange argument*).

```python
def max_non_overlapping(intervals):
    count, end = 0, float("-inf")
    for s, e in sorted(intervals, key=lambda iv: iv[1]):   # earliest finishing first
        if s >= end:
            count, end = count + 1, e
    return count

print(max_non_overlapping([(1, 3), (2, 4), (3, 5), (0, 7), (5, 8)]))
# Greedy fails for coin change with coins {1, 3, 4} and amount 6: greedy gives 4+1+1 (3 coins); optimal is 3+3.
```

**Backtracking:** a depth-first search over partial solutions that **prunes** branches which can't lead to a valid solution.

```python
def n_queens(n):
    cols, d1, d2, count = set(), set(), set(), 0
    def place(r):
        nonlocal count
        if r == n:
            count += 1; return
        for c in range(n):
            if c in cols or r - c in d1 or r + c in d2:
                continue                      # prune: square under attack
            cols.add(c); d1.add(r - c); d2.add(r + c)
            place(r + 1)
            cols.remove(c); d1.remove(r - c); d2.remove(r + c)   # undo (backtrack)
    place(0)
    return count

print([n_queens(n) for n in range(1, 9)])
```

:::quiz single
Why does greedy "largest coin first" fail for coins {1, 3, 4} and amount 6?
- [x] It picks 4 + 1 + 1 (3 coins), but 3 + 3 (2 coins) is optimal; the greedy-choice property doesn't hold for this coin system
- [ ] Greedy cannot handle amounts above 5
- [ ] It loops forever
- [ ] It returns no solution
> Greedy works for "canonical" coin systems like {1, 5, 10, 25}, but not in general. DP is always correct.
:::

## Practice exercises (auto-graded)

Write the code in the editor and press **▶ Run tests**. The tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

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

## Module project: an empirical complexity analyser

**Goal.** Write `estimate_exponent(func, make_input, sizes)`. It times `func` on inputs of increasing size, fits a straight line to log(time) against log(n) by least squares (write the fit yourself), and returns the slope. Use it to show:

1. insertion sort ≈ 2, merge sort ≈ 1 (n log n looks like a slope of about 1.1),
2. `sorted` on already sorted data ≈ 1 (Timsort detects runs),
3. `x in list` ≈ 1 and `x in set` ≈ 0.

:::answer Full solution with explanation
```python
import math, random, time

def measure(func, arg, repeat=3):
    best = float("inf")
    for _ in range(repeat):
        data = list(arg) if isinstance(arg, list) else arg
        t = time.perf_counter()
        func(data)
        best = min(best, time.perf_counter() - t)
    return best

def fit_slope(xs, ys):
    n = len(xs)
    mx, my = sum(xs) / n, sum(ys) / n
    sxy = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    sxx = sum((x - mx) ** 2 for x in xs)
    return sxy / sxx

def estimate_exponent(func, make_input, sizes):
    logs_n, logs_t = [], []
    for n in sizes:
        t = measure(func, make_input(n))
        logs_n.append(math.log(n))
        logs_t.append(math.log(t))
    return fit_slope(logs_n, logs_t)

def insertion_sort(a):
    for i in range(1, len(a)):
        x, j = a[i], i - 1
        while j >= 0 and a[j] > x:
            a[j + 1] = a[j]
            j -= 1
        a[j + 1] = x

def merge_sort(a):
    if len(a) <= 1:
        return a
    m = len(a) // 2
    l, r = merge_sort(a[:m]), merge_sort(a[m:])
    out, i, j = [], 0, 0
    while i < len(l) and j < len(r):
        if l[i] <= r[j]: out.append(l[i]); i += 1
        else: out.append(r[j]); j += 1
    return out + l[i:] + r[j:]

rand = lambda n: [random.random() for _ in range(n)]
experiments = [
    ("insertion sort", insertion_sort, rand, [250, 500, 1000, 2000]),
    ("merge sort", merge_sort, rand, [4000, 8000, 16000, 32000]),
    ("sorted() on sorted data", sorted, lambda n: list(range(n)), [10**5, 2 * 10**5, 4 * 10**5, 8 * 10**5]),
    ("x in list (miss)", lambda d: [-1 in d for _ in range(50)], lambda n: list(range(n)), [10**4, 2 * 10**4, 4 * 10**4, 8 * 10**4]),
    ("x in set (miss)", lambda d: [-1 in d for _ in range(50)], lambda n: set(range(n)), [10**4, 2 * 10**4, 4 * 10**4, 8 * 10**4]),
]
for name, f, make, sizes in experiments:
    print(f"{name:26} slope ≈ {estimate_exponent(f, make, sizes):.2f}")
```

- **L3–L10** `measure` repeats each run and keeps the **minimum** (§11.2). For list inputs, it copies the data on every repeat (L6), because in-place sorts would otherwise receive already sorted data from the second repeat on, which ruins the experiment.
- **L12–L17** Ordinary least squares for a line y = mx + c. The slope is cov(x, y)/var(x). No NumPy needed.
- **L19–L25** If t ≈ c·nᵏ, then log t = log c + k·log n, so the slope of the log–log fit estimates the exponent k.
- **L27–L33** Insertion sort shifts elements right until x fits. On random data that is O(n²); on sorted data it is O(n).
- **L35–L44** Merge sort, as in §11.3.
- **L46** Random float inputs.
- **L47–L53** Each experiment uses sizes that double, so the points are evenly spaced on a log scale. The size ranges are chosen to keep the total run time to a few seconds.
- **L54–L55** Typical output: insertion ≈ 2.0, merge ≈ 1.1 (the log n factor adds a little), sorted() on sorted data ≈ 1.0, list membership ≈ 1.0, and set membership ≈ 0 (constant time, so only noise remains). Expect ±0.15 run-to-run noise in a browser.
:::

## Challenge problems

**Challenge 1: Longest increasing subsequence in O(n log n).** Return the *length* of the LIS of `[10, 9, 2, 5, 3, 7, 101, 18]` (answer 4) using patience sorting with `bisect`. Then explain the invariant of the `tails` array.

:::answer Solution
```python
import bisect

def lis_length(nums):
    tails = []
    for x in nums:
        i = bisect.bisect_left(tails, x)
        if i == len(tails):
            tails.append(x)
        else:
            tails[i] = x
    return len(tails)

print(lis_length([10, 9, 2, 5, 3, 7, 101, 18]), lis_length([0, 1, 0, 3, 2, 3]), lis_length([]))
```
- **L4** **Invariant:** `tails[k]` is the *smallest possible tail value* of any increasing subsequence of length k+1 seen so far. `tails` is therefore strictly increasing, so binary search applies.
- **L6** Find the first tail ≥ x in O(log n).
- **L7–L8** If x is larger than every tail, it extends the longest subsequence: the length grows by one.
- **L9–L10** Otherwise, x replaces a tail with a smaller value. That doesn't change any length, but it makes future extensions easier, and the invariant still holds.
- **L11** The length of `tails` is the LIS length. Total O(n log n), versus O(n²) for the classic DP. (`tails` itself is *not* necessarily a valid subsequence. Reconstruction needs parent pointers.)
:::

**Challenge 2: Edit distance with alignment.** Extend the edit distance to return the actual operations (match, substitute, insert, delete) that transform `"intention"` into `"execution"`.

:::answer Solution
```python
def align(a, b):
    n, m = len(a), len(b)
    dp = [[0] * (m + 1) for _ in range(n + 1)]
    for i in range(n + 1): dp[i][0] = i
    for j in range(m + 1): dp[0][j] = j
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            cost = a[i - 1] != b[j - 1]
            dp[i][j] = min(dp[i-1][j] + 1, dp[i][j-1] + 1, dp[i-1][j-1] + cost)
    ops, i, j = [], n, m
    while i > 0 or j > 0:
        if i > 0 and j > 0 and dp[i][j] == dp[i-1][j-1] + (a[i-1] != b[j-1]):
            ops.append(("match" if a[i-1] == b[j-1] else "sub", a[i-1], b[j-1])); i -= 1; j -= 1
        elif i > 0 and dp[i][j] == dp[i-1][j] + 1:
            ops.append(("del", a[i-1], "-")); i -= 1
        else:
            ops.append(("ins", "-", b[j-1])); j -= 1
    return dp[n][m], ops[::-1]

d, ops = align("intention", "execution")
print(d)
print(" ".join(o[1] for o in ops)); print(" ".join(o[2] for o in ops))
```
- **L3–L5** Keep the full table (n+1)×(m+1), which reconstruction needs. Row 0 and column 0 are the costs of transforming from or to the empty string.
- **L6–L9** The same recurrence as §11.5. A bool `cost` acts as 0 or 1.
- **L10** Walk back from the bottom-right corner.
- **L12–L13** If the diagonal explains the value, it was a match or substitution: move diagonally.
- **L14–L15** If the cell above explains it, `a[i-1]` was deleted.
- **L16–L17** Otherwise it was an insertion of `b[j-1]`.
- **L18** The operations were collected backwards, so reverse them. Prints distance 5 and an aligned pair of rows with `-` gaps. This is exactly how DNA and protein alignment (Needleman–Wunsch) works, with different scores.
:::

**Challenge 3: Subset sum by bitset DP.** Decide whether some subset of `[3, 34, 4, 12, 5, 2]` sums to 9 using a single Python **int as a bitset**: bit k set means "sum k is reachable". Explain why this is fast.

:::answer Solution
```python
def subset_sum(nums, target):
    reach = 1
    for x in nums:
        reach |= reach << x
    return bool(reach >> target & 1)

print(subset_sum([3, 34, 4, 12, 5, 2], 9), subset_sum([3, 34, 4, 12, 5, 2], 30))
print(bin(1 | 1 << 3 | 1 << 4 | 1 << 7))
```
- **L2** Initially only the sum 0 is reachable, so bit 0 is set.
- **L4** `reach << x` shifts every reachable sum s to s + x (we take item x). OR-ing with the old set (we skip x) gives all sums reachable with the items so far. This is the 0/1 subset-sum DP row, computed **in one big-integer operation**.
- **L5** Test bit `target`. Operator precedence: `>>` binds tighter than `&`.
- **Why fast:** Python big ints process 30 bits per machine word in C loops, so each item costs O(S/30) word operations, where S is the sum range, instead of S Python-level iterations. It is often 100× faster than a list-based DP. Prints `True False`.
:::
