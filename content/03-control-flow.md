---
title: Control Flow: Decisions, Loops and Patterns
part: Part I · Foundations (Beginner)
focus: Foundation
time: 4 h
summary: if/elif/else, while and for loops, range, enumerate and zip, break/continue and the loop-else clause, the walrus operator, comprehensions, and structural pattern matching with match/case.
---

Programs become interesting once they make decisions and repeat work. Python's control flow is small but expressive. Mastering the idioms here (iterating directly, `enumerate`, `zip`, comprehensions) is the first step from code that merely works to code that reads like Python.

## 3.1 if / elif / else

```python
def classify(n):
    if n < 0:
        return "negative"
    elif n == 0:
        return "zero"
    elif n % 2 == 0:
        return "positive even"
    else:
        return "positive odd"

for n in [-3, 0, 4, 7]:
    print(n, classify(n))
```

Branches are tested **top to bottom**, and only the **first** true branch runs. Order conditions from the most specific to the most general.

**Guard clauses** reduce nesting: handle the special cases first and `return` early.

```python
def safe_ratio(a, b):
    if b == 0:
        return None          # guard: deal with the edge case and leave
    return a / b             # main path stays un-indented

print(safe_ratio(1, 0), safe_ratio(1, 4))
```

:::quiz single
With `x = 15`, which line is printed?
```python norun
if x > 10:
    print("A")
elif x > 5:
    print("B")
else:
    print("C")
```
- [x] `A` only
- [ ] `A` and `B`
- [ ] `B` only
- [ ] `C`
> Only the first true branch runs. `x > 5` is also true, but it is never checked because an earlier branch already matched.
:::

## 3.2 while loops

`while condition:` repeats as long as the condition is truthy. Use it when you **don't know in advance** how many iterations you need: convergence loops, reading until a sentinel, game loops.

```python
# Collatz sequence: how many steps to reach 1?
n, steps = 27, 0
while n != 1:
    n = n // 2 if n % 2 == 0 else 3 * n + 1
    steps += 1
print("steps:", steps)
```

```python
# Fixed-point iteration: solve x = cos(x)
import math
x, tol = 1.0, 1e-12
for it in range(1000):            # always cap iterations in numerical loops!
    new = math.cos(x)
    if abs(new - x) < tol:
        break
    x = new
print(f"x = {x:.12f} after {it} iterations")
```

:::warn Infinite loops
If the condition never becomes false, the loop runs forever. On this site, the runner stops code after a few seconds. In a terminal, press **Ctrl+C**. In numerical code, prefer `for it in range(max_iter)` with a `break` so a non-converging case cannot hang your job on a cluster.
:::

:::quiz single
Which loop is the most robust way to iterate a numerical solver until convergence?
- [ ] `while abs(err) > tol:`
- [x] `for it in range(max_iter):` with a `break` on convergence
- [ ] `while True:` with no exit condition
- [ ] Recursion until the error is small
> A capped `for` loop guarantees termination even if the method diverges or oscillates. Check afterwards whether it converged.
:::

## 3.3 for loops, range, enumerate, zip

A Python `for` loop iterates over **any iterable**: lists, strings, files, dicts, generators. It is not a C-style counter loop.

```python
for ch in "abc":
    print(ch, end=" ")
print()
for i in range(3):            # 0, 1, 2
    print(i, end=" ")
print()
print(list(range(2, 11, 3)))  # start, stop (excluded), step
print(list(range(5, 0, -1)))  # counting down
```

`range` is **lazy**. It stores only `start, stop, step`, so `range(10**12)` uses a few bytes. It also supports `len`, indexing and an O(1) `in` test.

```python
r = range(0, 10**12, 7)
print(len(r), r[10], 700 in r, 701 in r)
```

**Idioms that replace index juggling:**

```python
names = ["Ada", "Grace", "Alan"]
years = [1815, 1906, 1912]

for i, name in enumerate(names, start=1):      # index + item
    print(i, name)

for name, year in zip(names, years):           # walk in lockstep
    print(f"{name} born {year}")

for name in reversed(names):                    # backwards, no copy
    print(name, end=" ")
print()
for name in sorted(names, key=len):             # sorted copy
    print(name, end=" ")
```

`zip` stops at the **shortest** input. Use `zip(a, b, strict=True)` (3.10+) to raise an error on a length mismatch, which catches silent data-alignment bugs.

:::warn Don't modify a list while iterating over it
Removing items during a `for` loop over the same list skips elements. Build a new list (a comprehension, §3.6) or iterate over a copy: `for x in items[:]`.
:::

```python
nums = [1, 2, 2, 3, 2, 4]
for x in nums:
    if x == 2:
        nums.remove(x)
print(nums)          # [1, 3, 2, 4]: one 2 survived. Bug!
nums = [1, 2, 2, 3, 2, 4]
print([x for x in nums if x != 2])   # correct
```

:::quiz single
What does `list(zip([1, 2, 3], "ab"))` produce?
- [x] `[(1, 'a'), (2, 'b')]`
- [ ] `[(1, 'a'), (2, 'b'), (3, None)]`
- [ ] `ValueError`
- [ ] `[1, 'a', 2, 'b', 3]`
> `zip` stops at the shortest iterable. Use `itertools.zip_longest` to pad, or `strict=True` to raise an error.
:::

:::quiz multi
Which statements about `range(10**15)` are true?
- [x] Creating it is instant and uses almost no memory
- [x] `10**14 in range(10**15)` is computed in O(1)
- [ ] It builds a list of 10¹⁵ integers
- [x] `len(range(10**15))` works
> `range` is a lazy *sequence*: it computes elements, length and membership arithmetically. (Very large ranges are fine; only `len` is limited to `sys.maxsize`.)
:::

## 3.4 break, continue and the loop-else

- `break` leaves the innermost loop immediately.
- `continue` skips to the next iteration.
- A loop's **`else` block runs only if the loop finished without `break`**. Read it as "no break".

```python
def find_prime_factor(n):
    for d in range(2, int(n ** 0.5) + 1):
        if n % d == 0:
            print(f"{n} = {d} x {n // d}")
            break
    else:                              # only if no divisor was found
        print(f"{n} is prime")

find_prime_factor(91)
find_prime_factor(97)
```

```python
for x in [3, -1, 4, -5, 9]:
    if x < 0:
        continue          # skip negatives
    print(x, end=" ")
```

To break out of **nested** loops, put them in a function and `return`. This is cleaner than flags.

```python
def find_pair(nums, target):
    for i in range(len(nums)):
        for j in range(i + 1, len(nums)):
            if nums[i] + nums[j] == target:
                return i, j           # exits both loops at once
    return None

print(find_pair([2, 7, 11, 15], 18))
```

:::quiz single
When does the `else` clause of a `for` loop execute?
- [ ] When the loop body raises an exception
- [ ] When the iterable is empty, and only then
- [x] When the loop ends normally, without hitting `break`
- [ ] Always, after the loop
> "for … else" means "no break". An empty iterable also ends normally, so `else` runs then too. That is one case of the rule, not the rule itself.
:::

## 3.5 The walrus operator `:=`

An **assignment expression** (3.8+) assigns *and* returns a value, so you can use it inside a condition:

```python
data = [5, 3, 8, 1, 9, 2]
if (n := len(data)) > 5:
    print(f"long list ({n} items)")

# read chunks until exhausted, without repeating the read call
import io
stream = io.StringIO("line1\nline2\nline3\n")
while (line := stream.readline()):
    print(line.strip())
```

Use it where it removes duplication. Do not use it to make one-liners cryptic.

:::quiz single
What is the value of `y` after `x = (y := 5) + 1`?
- [x] `5`
- [ ] `6`
- [ ] `None`
- [ ] SyntaxError
> `y := 5` binds `y` to 5 and evaluates to 5, so `x` is 6 and `y` is 5.
:::

## 3.6 Comprehensions: the Pythonic loop

A **list comprehension** builds a list from an iterable in one expression:

```python
squares = [x * x for x in range(10)]
evens = [x for x in range(20) if x % 2 == 0]
pairs = [(i, j) for i in range(3) for j in range(3) if i < j]   # nested: same order as nested for loops
labels = ["even" if x % 2 == 0 else "odd" for x in range(5)]   # if/else goes BEFORE for
print(squares, evens, pairs, labels, sep="\n")
```

The same syntax builds dicts and sets, and with round brackets you get a lazy **generator expression** (Module 12):

```python
words = ["apple", "banana", "cherry", "avocado"]
lengths = {w: len(w) for w in words}          # dict comprehension
initials = {w[0] for w in words}              # set comprehension
total = sum(len(w) for w in words)            # generator: no intermediate list
print(lengths, initials, total)
```

**Rules of thumb:**
- Use a comprehension to *build a collection*, not for side effects (`[print(x) for x in …]` is an anti-pattern).
- If it needs more than about two `for`/`if` clauses, write a normal loop.
- Comprehensions have their **own scope**: the loop variable does not leak into the enclosing code.

:::deep Why are comprehensions faster than append loops?
A comprehension compiles to a tight loop using the `LIST_APPEND` bytecode. A manual loop must look up the `result.append` attribute and call it on every iteration. The gain is typically 20–40%. (In 3.12+, comprehensions are also *inlined*, PEP 709, which removes the hidden function call.)
:::

:::quiz single
What does `[x if x > 0 else 0 for x in [-2, 3, -1, 5]]` produce?
- [ ] `[3, 5]`
- [x] `[0, 3, 0, 5]`
- [ ] SyntaxError
- [ ] `[-2, 3, -1, 5]`
> The `a if cond else b` before `for` *transforms* every element. A trailing `if` (after the `for`) *filters* elements.
:::

:::quiz multi
Which statements about comprehensions are true?
- [x] `{k: v for k, v in pairs}` builds a dict
- [x] `(x*x for x in data)` builds a lazy generator, not a tuple
- [ ] The loop variable of a list comprehension remains defined after it finishes
- [x] `[(i, j) for i in A for j in B]` loops over `B` inside the loop over `A`
> Round brackets give a generator expression (use `tuple(...)` for a tuple). Comprehension variables are local to the comprehension. Multiple `for` clauses nest left to right.
:::

## 3.7 Structural pattern matching: match / case

`match` (3.10+) is **not** just a switch statement. It *destructures* data by shape:

```python
def describe(cmd):
    match cmd:
        case ["go", direction]:
            return f"move {direction}"
        case ["take", *items] if items:
            return f"pick up {', '.join(items)}"
        case {"action": "say", "text": str(text)}:
            return f"say {text!r}"
        case int(n) | float(n) if n < 0:
            return "negative number"
        case _:
            return "unknown"

for c in [["go", "north"], ["take", "key", "lamp"], {"action": "say", "text": "hi"}, -3, "??"]:
    print(c, "->", describe(c))
```

Pattern types:

- **literal** `case 0:`
- **capture** `case x:` (binds anything)
- **wildcard** `_`
- **sequence** `[a, b, *rest]`
- **mapping** `{"k": v}` (extra keys are allowed)
- **class** `Point(x=0, y=y)`
- **or** `p1 | p2`
- **guard** `case p if cond:`

:::warn Bare names capture; they don't compare
`case RED:` binds a new variable named `RED` that matches *anything*. It does not compare with your constant `RED`. To compare against a constant, use a dotted name such as `case Color.RED:` (an Enum) or a literal.
:::

:::quiz single
What does `match [1, 2, 3]:` with `case [first, *rest]:` bind?
- [x] `first = 1`, `rest = [2, 3]`
- [ ] `first = [1]`, `rest = [2, 3]`
- [ ] `first = 1`, `rest = (2, 3)`
- [ ] It does not match
> A starred capture in a sequence pattern always collects into a **list**.
:::

## Practice exercises (auto-graded)

Write the code in the editor and press **▶ Run tests**. The tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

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

## Module project: prime sieve and number-classification report

**Goal.** For all n ≤ 10 000: (1) build the list of primes with the **Sieve of Eratosthenes**, (2) count twin primes (p, p+2), (3) classify every n ≤ 30 as *prime*, *perfect*, *square*, or *other* using `match`, and (4) find the first n whose Collatz sequence takes more than 200 steps.

:::answer Full solution with explanation
```python
def sieve(limit):
    is_prime = [True] * (limit + 1)
    is_prime[0] = is_prime[1] = False
    for p in range(2, int(limit ** 0.5) + 1):
        if is_prime[p]:
            for multiple in range(p * p, limit + 1, p):
                is_prime[multiple] = False
    return [n for n, flag in enumerate(is_prime) if flag]

primes = sieve(10_000)
prime_set = set(primes)
twins = sum(1 for p in primes if p + 2 in prime_set)
print(len(primes), "primes;", twins, "twin pairs")

def kind(n):
    divisor_sum = sum(d for d in range(1, n) if n % d == 0)
    match n:
        case _ if n in prime_set:
            return "prime"
        case _ if n > 1 and divisor_sum == n:
            return "perfect"
        case _ if int(n ** 0.5) ** 2 == n:
            return "square"
        case _:
            return "other"

print({n: kind(n) for n in range(1, 31) if kind(n) != "other"})

def collatz_steps(n):
    steps = 0
    while n != 1:
        n = n // 2 if n % 2 == 0 else 3 * n + 1
        steps += 1
    return steps

n = 1
while collatz_steps(n) <= 200:
    n += 1
print("first n with >200 Collatz steps:", n)
```

- **L2** A list of booleans indexed by number, `limit+1` long so that index `limit` exists.
- **L3** 0 and 1 are not prime. Chained assignment sets both.
- **L4** We only need to sieve with p ≤ √limit: any composite number has a factor no larger than its square root.
- **L5** Skip p if it was already crossed out (it is composite).
- **L6–L7** Cross out multiples of p starting at **p²**. Smaller multiples were already crossed out by smaller primes. Total cost: O(n log log n).
- **L8** `enumerate` pairs each index with its flag, and the comprehension keeps the indices that are still True.
- **L11** Convert to a `set` so `p + 2 in prime_set` is O(1) instead of an O(n) list scan (Module 8).
- **L12** `sum(1 for …)` counts matches lazily, without building a list.
- **L16** Sum of proper divisors (fine for small n).
- **L17–L25** `match` with guard-only patterns (`case _ if …`) acts as an ordered decision table. The first case whose guard holds wins.
- **L27** A dict comprehension that keeps only the interesting classes.
- **L29–L34** Collatz step counter, as in §3.2.
- **L36–L39** `while` is the right tool here because we don't know how far to search. Prints 2463 (its Collatz sequence takes 208 steps).
:::

## Challenge problems

**Challenge 1: FizzBuzz without if.** Print FizzBuzz for 1..15 using no `if` statement and no conditional expression. (Hint: string multiplication by a bool and the `or` operator.)

:::answer Solution
```python
for n in range(1, 16):
    word = "Fizz" * (n % 3 == 0) + "Buzz" * (n % 5 == 0)
    print(word or n)
```
- **L1** Loop over 1..15 (the stop value is excluded).
- **L2** `n % 3 == 0` is a bool, i.e. 0 or 1. `"Fizz" * True` is `"Fizz"` and `"Fizz" * False` is `""`. Concatenating the two gives `""`, `"Fizz"`, `"Buzz"` or `"FizzBuzz"`.
- **L3** `or` returns the first truthy operand. An empty string is falsy, so the number is printed instead.
:::

**Challenge 2: Spiral matrix.** Write `spiral(n)`, which returns an n×n list of lists filled with 1..n² in clockwise spiral order. Use direction vectors and a single loop.

:::answer Solution
```python
def spiral(n):
    grid = [[0] * n for _ in range(n)]
    dr, dc = [0, 1, 0, -1], [1, 0, -1, 0]
    r = c = d = 0
    for value in range(1, n * n + 1):
        grid[r][c] = value
        nr, nc = r + dr[d], c + dc[d]
        if not (0 <= nr < n and 0 <= nc < n and grid[nr][nc] == 0):
            d = (d + 1) % 4
            nr, nc = r + dr[d], c + dc[d]
        r, c = nr, nc
    return grid

for row in spiral(4):
    print(" ".join(f"{v:2}" for v in row))
```
- **L2** Build each row independently with a comprehension. `[[0]*n]*n` would alias the rows (Module 5's classic trap).
- **L3** The four directions as row/column deltas: right, down, left, up.
- **L4** Start at the top-left, facing right (`d = 0`).
- **L5–L6** Place the values 1..n² one per step.
- **L7** Tentatively compute the next cell in the current direction.
- **L8** A chained comparison does the bounds check. If the cell is outside the grid or already filled…
- **L9–L10** …turn clockwise (`% 4` wraps from up back to right) and recompute.
- **L11** Move. A single loop with a direction state replaces four nested loops.
:::

**Challenge 3: Parse commands with match.** Write `calc(tokens)` that evaluates `["add", 2, 3]`, `["neg", 5]`, `["sum", 1, 2, 3, 4]` and `{"op": "pow", "args": [2, 10]}`, and raises `ValueError` otherwise.

:::answer Solution
```python
def calc(expr):
    match expr:
        case ["add", int(a) | float(a), int(b) | float(b)]:
            return a + b
        case ["neg", x]:
            return -x
        case ["sum", *nums] if all(isinstance(v, (int, float)) for v in nums):
            return sum(nums)
        case {"op": "pow", "args": [base, exp]}:
            return base ** exp
        case _:
            raise ValueError(f"cannot evaluate {expr!r}")

for e in [["add", 2, 3], ["neg", 5], ["sum", 1, 2, 3, 4], {"op": "pow", "args": [2, 10]}]:
    print(e, "=", calc(e))
try:
    calc(["mul", 2, 3])
except ValueError as err:
    print("error:", err)
```
- **L3** A sequence pattern with class patterns: `int(a) | float(a)` matches a number and binds it to `a` in either branch.
- **L5** Matches any 2-element list starting with `"neg"`.
- **L7** A star pattern collects the remaining elements into `nums`, and the guard validates their types.
- **L9** A mapping pattern: the dict must have these keys with matching value shapes. Extra keys would still match.
- **L11–L12** The wildcard catches everything else, and we raise a descriptive error.
:::
