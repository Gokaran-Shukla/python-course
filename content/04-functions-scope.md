---
title: Functions, Arguments and Scope
part: Part I · Foundations (Beginner)
focus: Foundation ★★
time: 6 h
summary: Defining functions, every kind of parameter (positional-only, keyword-only, *args, **kwargs), the mutable-default trap, LEGB scope, global/nonlocal, first-class functions, lambdas, recursion and the call stack.
---

Functions are the unit of reuse, testing and abstraction. In Python they are also **objects**: you can store them, pass them around and create them at run time. This module explains how arguments are bound and how names are resolved, which are the two places where most intermediate bugs live.

## 4.1 Defining and calling functions

```python
def kinetic_energy(mass, velocity):
    """Return the kinetic energy (J) of a body with `mass` kg and `velocity` m/s."""
    return 0.5 * mass * velocity ** 2

print(kinetic_energy(2.0, 3.0))
print(kinetic_energy.__doc__)
help(kinetic_energy)
```

- `def` creates a **function object** and binds it to a name. Executing a `def` statement does not run the body.
- The first string literal in the body is the **docstring**, available as `__doc__` and shown by `help()`.
- `return` ends the function and hands back a value. No `return`, or a bare `return`, gives back `None`.
- Return several values by returning a **tuple**: `return mean, std`, unpacked with `m, s = f()`.

```python
def min_max(values):
    return min(values), max(values)   # a tuple

lo, hi = min_max([4, 1, 9, 3])
print(lo, hi)

def no_return():
    x = 1

print(no_return())                    # None
```

:::quiz single
What does a function without a `return` statement return?
- [ ] `0`
- [ ] Nothing; calling it in an expression raises an error
- [x] `None`
- [ ] The value of its last expression
> Every call evaluates to an object. Without an explicit `return`, that object is `None`. (Unlike Ruby or Lisp, Python does not return the last expression.)
:::

## 4.2 Parameters: positional, keyword, defaults

```python
def power(base, exp=2):
    return base ** exp

print(power(3))            # positional, default exp
print(power(3, 3))         # both positional
print(power(exp=3, base=2))   # keywords: order doesn't matter
print(power(2, exp=10))    # mix: positional first, then keywords
```

Rules:
- In the definition, parameters with defaults must come **after** those without.
- In a call, positional arguments must come before keyword arguments, and each parameter is bound **once**.

```python error
def power(base, exp=2):
    return base ** exp

power(2, base=3)          # TypeError: got multiple values for argument 'base'
```

:::quiz single
Given `def f(a, b=5, c=10)`, what does `f(1, c=3)` bind?
- [x] `a=1, b=5, c=3`
- [ ] `a=1, b=3, c=10`
- [ ] TypeError
- [ ] `a=1, b=None, c=3`
> `1` fills `a` by position. `c` is set by keyword, and `b` keeps its default.
:::

## 4.3 The mutable default argument trap

This is the most famous Python gotcha. **Default values are evaluated once, when the `def` statement runs**, not on every call. If the default is a mutable object, every call that uses the default **shares the same object**.

Press **🧠 Visualize memory** and step through it. Watch both `x` and `y` point at the *same* list.

```python viz
def add_item(item, bucket=[]):
    bucket.append(item)
    return bucket

x = add_item(1)
y = add_item(2)
print(x, y, x is y)
```

The fix is the `None` sentinel idiom:

```python viz
def add_item(item, bucket=None):
    if bucket is None:
        bucket = []          # a NEW list on every call
    bucket.append(item)
    return bucket

x = add_item(1)
y = add_item(2)
print(x, y, x is y)
```

You can see the stored default on the function object:

```python
def f(a=[]):
    a.append(len(a))
    return a

f(); f(); f()
print(f.__defaults__)      # the single shared list lives here
```

:::deep Is this ever useful?
Occasionally a shared default is used deliberately as a cache, e.g. `def fib(n, _memo={})`. It works, but `functools.lru_cache` (Module 14) is clearer and thread-safe. Treat any mutable default as a red flag during code review.
:::

:::quiz single
What is printed?
```python norun
def f(x, acc=[]):
    acc.append(x)
    return len(acc)

print(f(1), f(2), f(3))
```
- [ ] `1 1 1`
- [x] `1 2 3`
- [ ] `3 3 3`
- [ ] `1 2 3` but only in Python 2
> All three calls share one list, created when `def` ran. It grows to 1, 2 and then 3 elements.
:::

:::quiz multi
Which default values are safe from the shared-state trap?
- [x] `def f(x=None)`
- [x] `def f(x=())`
- [ ] `def f(x={})`
- [x] `def f(x=0)`
- [ ] `def f(x=set())`
> Immutable defaults (None, tuples, numbers, strings, frozensets) cannot be modified in place, so sharing them is harmless. Lists, dicts and sets are mutable.
:::

## 4.4 *args, **kwargs, keyword-only and positional-only parameters

The full parameter grammar, in order:

```python norun
def f(pos_only, /, normal, *args, kw_only, **kwargs): ...
```

| Part | Meaning |
|---|---|
| params before `/` | positional-only (cannot be passed by name) |
| normal params | positional or keyword |
| `*args` | extra positional arguments, collected into a **tuple** |
| params after `*` or `*args` | keyword-only |
| `**kwargs` | extra keyword arguments, collected into a **dict** |

```python
def report(title, *values, sep=", ", **meta):
    print(title + ":", sep.join(str(v) for v in values))
    for k, v in meta.items():
        print(f"  {k} = {v}")

report("primes", 2, 3, 5, 7, sep=" | ", source="sieve", n=4)
```

Keyword-only parameters (after a bare `*`) force readable call sites for flags:

```python error
def solve(matrix, *, tol=1e-10, max_iter=100):
    return f"tol={tol}, max_iter={max_iter}"

print(solve([[1]], tol=1e-6))   # fine
solve([[1]], 1e-6)              # TypeError: takes 1 positional argument
```

**Unpacking at the call site** uses the same stars in reverse:

```python
def vec3(x, y, z):
    return (x, y, z)

coords = [1, 2, 3]
opts = {"y": 20, "z": 30}
print(vec3(*coords))           # spread a sequence into positional args
print(vec3(10, **opts))        # spread a dict into keyword args
first, *middle, last = range(6) # star also works in assignment targets
print(first, middle, last)
```

:::quiz single
Inside `def f(*args, **kwargs)`, called as `f(1, 2, a=3)`, what are the types of `args` and `kwargs`?
- [ ] list and dict
- [x] tuple and dict
- [ ] tuple and list
- [ ] list and list
> Extra positional arguments are packed into a tuple, and extra keyword arguments into a dict (which keeps the insertion order).
:::

:::quiz multi
Given `def g(a, /, b, *, c)`, which calls are valid?
- [x] `g(1, 2, c=3)`
- [x] `g(1, b=2, c=3)`
- [ ] `g(a=1, b=2, c=3)`
- [ ] `g(1, 2, 3)`
> `a` is positional-only (before `/`), `b` may be positional or keyword, and `c` is keyword-only (after `*`).
:::

## 4.5 Scope: the LEGB rule

When Python looks up a name, it searches four scopes in order:

1. **L**ocal: names assigned inside the current function.
2. **E**nclosing: the locals of any enclosing functions (for nested functions).
3. **G**lobal: names at the top level of the module.
4. **B**uiltins: `len`, `print`, `range`, …

**The crucial rule: whether a name is local is decided at compile time.** If a function *assigns* to a name anywhere in its body, that name is local **throughout** the whole function, even on lines before the assignment.

```python error
count = 0

def increment():
    count += 1        # assignment makes `count` local, so the read fails
    return count

increment()           # UnboundLocalError
```

Fix it with `global` (for module-level names) or `nonlocal` (for enclosing function names). Better still, pass values in and return them:

```python
count = 0

def increment_global():
    global count
    count += 1

def make_counter():
    n = 0
    def inc():
        nonlocal n          # rebind the enclosing function's n
        n += 1
        return n
    return inc

increment_global(); increment_global()
c = make_counter()
c(); c()
print(count, c())
```

:::warn Shadowing builtins
`list = [1, 2]` or `sum = 0` at module level hides the builtin for the rest of the module. Later calls to `list(...)` will fail with confusing errors. Never use builtin names as variables. Your editor will warn you.
:::

:::quiz single
Why does this raise `UnboundLocalError`?
```python norun
x = 10
def f():
    print(x)
    x = 5
f()
```
- [ ] `print` cannot access global variables
- [x] The assignment `x = 5` makes `x` local to the whole function, so `print(x)` reads an unassigned local
- [ ] `x` was deleted by the garbage collector
- [ ] Functions cannot have the same variable names as globals
> The compiler scans the whole function body. Any assignment to `x` makes `x` local everywhere in `f`, so the earlier read fails.
:::

:::quiz multi
Which statements about `global` and `nonlocal` are correct?
- [x] `nonlocal x` refers to the nearest enclosing *function* scope that has `x`
- [x] `global x` lets a function rebind a module-level name
- [ ] `nonlocal` can refer to module-level variables
- [x] Reading (not assigning) a global name needs no declaration
> `nonlocal` never reaches the module level; use `global` for that. Declarations are needed only to *rebind* a name; reading falls through LEGB automatically.
:::

## 4.6 Functions are first-class objects; lambda

Functions can be assigned, stored in containers, passed as arguments and returned:

```python
import math

ops = {"sin": math.sin, "cos": math.cos, "sq": lambda x: x * x}
for name, fn in ops.items():
    print(name, round(fn(1.0), 4))

def apply_twice(fn, x):
    return fn(fn(x))

print(apply_twice(lambda v: v + 3, 10))
print(sorted(["banana", "Apple", "cherry"], key=str.lower))
print(max([(3, "c"), (1, "a"), (2, "b")], key=lambda pair: pair[0]))
```

A **lambda** is an anonymous function limited to a single expression. Use it for short `key=` functions. If it needs a name, use `def`, because a named function shows up in tracebacks.

:::warn Late binding in loops
```python
funcs = [lambda: i for i in range(3)]
print([f() for f in funcs])        # [2, 2, 2]: every lambda looks up i when CALLED
funcs = [lambda i=i: i for i in range(3)]
print([f() for f in funcs])        # [0, 1, 2]: the default captures the value now
```
Closures capture **variables**, not values. Module 14 explains this through cells and closures.
:::

:::quiz single
What does `sorted(["bb", "a", "ccc"], key=len, reverse=True)` return?
- [x] `['ccc', 'bb', 'a']`
- [ ] `['a', 'bb', 'ccc']`
- [ ] `[3, 2, 1]`
- [ ] `['ccc', 'a', 'bb']`
> `key=len` sorts by length, and `reverse=True` makes it descending. The elements themselves are returned, not the keys.
:::

## 4.7 Recursion and the call stack

Each call creates a **frame**: a structure holding that call's local variables and the instruction pointer. Frames stack up, and returning pops one. Visualize the factorial:

```python viz
def fact(n):
    if n <= 1:
        return 1
    return n * fact(n - 1)

result = fact(4)
print(result)
```

Every recursive function needs a **base case**. CPython limits recursion depth (default 1000) to protect the C stack:

```python
import sys
print(sys.getrecursionlimit())

def depth(n):
    return 0 if n == 0 else 1 + depth(n - 1)

print(depth(900))
try:
    depth(10_000)
except RecursionError as e:
    print("RecursionError:", e)
```

:::deep Why no tail-call optimisation?
Python deliberately keeps every frame so that tracebacks show the full call history. Deep recursion should therefore be rewritten as a loop with an explicit stack (Module 9). Raising the limit with `sys.setrecursionlimit` can crash the interpreter by overflowing the C stack.
:::

Naive recursion can be exponentially slow because it recomputes subproblems. Memoisation fixes that (a preview of dynamic programming, Module 11):

```python
from functools import lru_cache
import time

def fib_slow(n):
    return n if n < 2 else fib_slow(n - 1) + fib_slow(n - 2)

@lru_cache(maxsize=None)
def fib_fast(n):
    return n if n < 2 else fib_fast(n - 1) + fib_fast(n - 2)

t = time.perf_counter(); fib_slow(25); t1 = time.perf_counter() - t
t = time.perf_counter(); fib_fast(25); t2 = time.perf_counter() - t
print(f"slow {t1*1e3:.1f} ms, memoised {t2*1e3:.3f} ms, fib(300) = {fib_fast(300)}")
```

:::quiz single
How many frames are on the stack (counting the global frame) at the deepest point of `fact(4)`?
- [ ] 1
- [ ] 4
- [x] 5
- [ ] 24
> One global frame plus four `fact` frames, for n = 4, 3, 2 and 1. The `n = 1` frame hits the base case and starts the unwinding.
:::

:::quiz multi
Which statements about Python recursion are true?
- [x] Each call gets its own frame with its own local variables
- [x] Exceeding the recursion limit raises `RecursionError`
- [ ] CPython optimises tail calls into loops
- [x] Memoisation can turn exponential recursion into linear time
> CPython does no tail-call elimination. `lru_cache` stores results so each subproblem is solved once.
:::

## 4.8 Type hints and good function design (preview)

```python
def mean(values: list[float]) -> float:
    """Arithmetic mean. Raises ValueError for empty input."""
    if not values:
        raise ValueError("mean of empty list")
    return sum(values) / len(values)

print(mean([1.0, 2.0, 4.0]), mean.__annotations__)
```

Hints are **not enforced at run time**. Tools such as `mypy` and `pyright` check them statically (Module 15). Good design rules:

- One function does one thing.
- Prefer pure functions: same inputs give the same outputs, with no hidden state.
- Validate inputs at the boundaries and raise clear exceptions.
- Use keyword-only parameters for options.
- Keep functions short enough to read without scrolling.

:::quiz single
What happens when you call `mean("abc")` with the type-hinted `mean` above?
- [ ] Python raises a TypeError immediately because of the hint
- [x] The hint is ignored at run time; the error comes later, from `sum` adding strings to 0
- [ ] It returns the mean of the character codes
- [ ] Python converts "abc" to a list automatically
> Annotations are just metadata. `sum("abc")` tries `0 + "a"`, which raises `TypeError`. Static checkers would flag the call before you run it.
:::

## Practice exercises (auto-graded)

Write the code in the editor and press **▶ Run tests**. The tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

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

## Module project: a numerical-integration toolkit

**Goal.** Write `integrate(f, a, b, *, n=1000, method="simpson")` supporting the `"rectangle"`, `"trapezoid"` and `"simpson"` rules. Dispatch through a dict of functions (first-class functions). Then study the convergence: for ∫₀^π sin x dx = 2, print the error for n = 10, 100, 1000 for each method and observe orders O(1/n), O(1/n²) and O(1/n⁴).

:::answer Full solution with explanation
```python
import math

def _rectangle(f, a, b, n):
    h = (b - a) / n
    return h * sum(f(a + (i + 0.5) * h) for i in range(n))

def _trapezoid(f, a, b, n):
    h = (b - a) / n
    inner = sum(f(a + i * h) for i in range(1, n))
    return h * (0.5 * f(a) + inner + 0.5 * f(b))

def _simpson(f, a, b, n):
    if n % 2:
        n += 1
    h = (b - a) / n
    odd = sum(f(a + i * h) for i in range(1, n, 2))
    even = sum(f(a + i * h) for i in range(2, n, 2))
    return h / 3 * (f(a) + 4 * odd + 2 * even + f(b))

METHODS = {"rectangle": _rectangle, "trapezoid": _trapezoid, "simpson": _simpson}

def integrate(f, a, b, *, n=1000, method="simpson"):
    try:
        rule = METHODS[method]
    except KeyError:
        raise ValueError(f"method must be one of {sorted(METHODS)}") from None
    if n < 1:
        raise ValueError("n must be positive")
    return rule(f, a, b, n)

for method in METHODS:
    errs = [abs(integrate(math.sin, 0, math.pi, n=n, method=method) - 2) for n in (10, 100, 1000)]
    print(f"{method:9}", "  ".join(f"{e:.2e}" for e in errs))
```

- **L3–L5** Midpoint rectangle rule: sample at the centre of each of the `n` strips of width `h`. The leading underscore marks it as private.
- **L7–L10** Trapezoid rule: interior points have weight 1 and endpoints weight ½. The generator inside `sum` avoids building a list.
- **L12–L18** Simpson's rule needs an even `n`, so we bump odd values (L13–L14). Odd interior points get weight 4 and even interior points weight 2.
- **L20** A **dispatch table**: a dict that maps names to function objects. It replaces an if/elif chain and is easy to extend.
- **L22** Keyword-only options (`*`) force readable calls such as `integrate(f, 0, 1, method="trapezoid")`.
- **L23–L26** Lookup errors are translated into a domain-specific `ValueError`. `from None` hides the internal `KeyError` from the traceback (Module 15).
- **L27–L28** Validate the arguments at the boundary.
- **L31–L33** The convergence study. Each tenfold increase of n reduces the error ~100× for rectangle and trapezoid (second order) and ~10⁴× for Simpson (fourth order), until Simpson hits the floating-point floor (about 1e-14).
:::

## Challenge problems

**Challenge 1: Flatten arbitrarily nested lists.** Write `flatten(x)` so that `flatten([1, [2, [3, [4]], 5]])` gives `[1, 2, 3, 4, 5]`. Do it first recursively, then iteratively with an explicit stack. Why does the second survive 100 000 levels of nesting?

:::answer Solution
```python
def flatten_rec(x):
    out = []
    for item in x:
        if isinstance(item, list):
            out.extend(flatten_rec(item))
        else:
            out.append(item)
    return out

def flatten_iter(x):
    out, stack = [], [iter(x)]
    while stack:
        try:
            item = next(stack[-1])
        except StopIteration:
            stack.pop()
            continue
        if isinstance(item, list):
            stack.append(iter(item))
        else:
            out.append(item)
    return out

data = [1, [2, [3, [4]], 5]]
print(flatten_rec(data), flatten_iter(data))
deep = [0]
for i in range(100_000):
    deep = [deep]
print(flatten_iter(deep))
```
- **L1–L8** Recursive version: lists recurse, other values are appended. Depth is limited by the recursion limit (about 1000).
- **L11** Iterative version: we keep a stack of **iterators**. Each iterator remembers its own position, so it replaces a call frame.
- **L12** Loop until every nested list is exhausted.
- **L14** Take the next item from the innermost list being processed.
- **L15–L17** When that list is finished, pop it and resume its parent. This is exactly what returning from a recursive call does.
- **L18–L19** On a nested list, push its iterator. This mirrors a recursive call, but costs one heap-allocated list slot instead of a C-stack frame.
- **L26–L29** 100 000 levels would overflow recursion, but the explicit stack lives on the heap and is limited only by memory.
:::

**Challenge 2: Build `partial` yourself.** Implement `my_partial(fn, *pre_args, **pre_kwargs)` that returns a new function with some arguments pre-filled, like `functools.partial`. Later keyword arguments must override pre-filled ones.

:::answer Solution
```python
def my_partial(fn, *pre_args, **pre_kwargs):
    def wrapper(*args, **kwargs):
        merged = {**pre_kwargs, **kwargs}
        return fn(*pre_args, *args, **merged)
    wrapper.__name__ = f"partial_{fn.__name__}"
    return wrapper

def power(base, exp):
    return base ** exp

square = my_partial(power, exp=2)
two_to = my_partial(power, 2)
print(square(7), two_to(10), square(3, exp=3), square.__name__)
```
- **L1** Collect the arguments to pre-fill: positional ones in a tuple, keyword ones in a dict.
- **L2** Define an inner function that will receive the remaining arguments at call time.
- **L3** Merge the dicts. Later keys win, so call-time keywords override pre-filled ones (`square(3, exp=3)` gives 27).
- **L4** Pre-filled positional arguments go first, then the call-time ones. `*` unpacks both tuples into one argument list.
- **L5** Give the wrapper a helpful name (Module 14 shows `functools.wraps`, which copies all metadata).
- **L6** Return the inner function. It is a **closure** that remembers `fn`, `pre_args` and `pre_kwargs` after `my_partial` has returned.
:::

**Challenge 3: Count the calls.** How many times is `fib_slow(1)` called while computing `fib_slow(20)`? Derive the formula, then verify by instrumenting the function with a counter stored in a dict (no `global`).

:::answer Solution
```python
calls = {"n1": 0}

def fib_slow(n):
    if n == 1:
        calls["n1"] += 1
    return n if n < 2 else fib_slow(n - 1) + fib_slow(n - 2)

fib_slow(20)
print(calls["n1"])

def fib(n):
    a, b = 0, 1
    for _ in range(n):
        a, b = b, a + b
    return a

print(fib(20))
```
- **L1** A mutable dict at module level. Functions can **mutate** it without `global`, because we never rebind the name `calls`, we only change the object it refers to.
- **L4–L5** Count every call with `n == 1`.
- **L6** The textbook exponential recursion.
- **L9** Prints 6765. Formula: let C(n) be the number of calls with argument 1. Then C(1) = 1, C(0) = 0 and C(n) = C(n−1) + C(n−2), which is the Fibonacci recurrence itself. So C(20) = F(20) = 6765.
- **L11–L15** Linear iterative Fibonacci, used to confirm F(20) = 6765. Tuple assignment `a, b = b, a + b` evaluates the right side completely before rebinding (Module 5).
:::
