---
title: Closures, Decorators and Context Managers
part: Part III · Pythonic Programming (Advanced)
focus: ★★ Core
time: 6 h
summary: How closures capture variables (cells), late binding, writing decorators properly with functools.wraps, decorators with arguments and class decorators, caching with lru_cache, singledispatch, and resource management with context managers, contextlib and ExitStack.
---

Decorators and context managers are the two features that make Python code look clean: `@cache`, `@property`, `@dataclass`, `with open(...)`. Both rest on one idea, **functions are objects**, plus one mechanism: **closures**.

## 14.1 Closures and cells

A **closure** is a function that remembers variables from the scope where it was defined, even after that scope has finished.

```python viz
def make_multiplier(k):
    def multiply(x):
        return x * k            # k is a "free variable", captured from the enclosing scope
    return multiply

double = make_multiplier(2)
triple = make_multiplier(3)
print(double(10), triple(10))
```

```python
def make_multiplier(k):
    def multiply(x):
        return x * k
    return multiply

double = make_multiplier(2)
print(double.__code__.co_freevars, double.__closure__[0].cell_contents)
```

CPython stores captured variables in **cell objects**. The enclosing function and the inner function both refer to the same cell, so they see each other's updates. That is why `nonlocal` works (Module 4). It is also why closures capture **variables, not values**, which leads to the late-binding trap:

```python
def make_all():
    fns = []
    for i in range(3):
        fns.append(lambda: i)     # all three share ONE cell for i
    return fns

print([f() for f in make_all()])          # [2, 2, 2]

def make_all_fixed():
    return [lambda i=i: i for i in range(3)]   # default argument = value captured at definition time

print([f() for f in make_all_fixed()])
```

:::quiz single
What does a closure capture from its enclosing scope?
- [ ] A copy of each variable's value at definition time
- [x] References to the variables themselves (cells), so later rebindings are visible
- [ ] Only global variables
- [ ] Nothing; inner functions cannot see enclosing variables
> Captured variables live in shared cells. To freeze a value, bind it as a default argument or use `functools.partial`.
:::

## 14.2 Decorators: functions that wrap functions

`@decorator` above a `def` is syntactic sugar for `func = decorator(func)`. A decorator takes a function and returns a replacement, usually a wrapper that adds behaviour before and/or after calling the original.

```python
import functools, time

def timed(func):
    @functools.wraps(func)               # copy __name__, __doc__, __wrapped__ ... to the wrapper
    def wrapper(*args, **kwargs):
        t0 = time.perf_counter()
        try:
            return func(*args, **kwargs)
        finally:
            print(f"{func.__name__} took {(time.perf_counter() - t0) * 1e3:.2f} ms")
    return wrapper

@timed
def slow_sum(n):
    """Sum of squares below n."""
    return sum(i * i for i in range(n))

print(slow_sum(200_000), slow_sum.__name__, slow_sum.__doc__, slow_sum.__wrapped__)
```

:::warn Always use `functools.wraps`
Without it, every decorated function would be called `wrapper`, lose its docstring and signature, and confuse debuggers, `help()`, pytest and documentation tools.
:::

**Stacking:** decorators apply bottom-up. `@a @b def f` means `f = a(b(f))`, so when called, `a`'s wrapper runs first (outermost).

```python
def tag(name):
    def deco(f):
        @functools.wraps(f)
        def w(*a, **k):
            return f"<{name}>{f(*a, **k)}</{name}>"
        return w
    return deco

import functools
@tag("b")
@tag("i")
def hello():
    return "hi"

print(hello())    # <b><i>hi</i></b>
```

:::quiz single
`@d1` then `@d2` stacked above `def f` is equivalent to…
- [ ] `f = d2(d1(f))`
- [x] `f = d1(d2(f))`
- [ ] `f = d1(f); f = d1(f)`
- [ ] `f = (d1, d2)(f)`
> The decorator nearest to the `def` is applied first, so it becomes the innermost wrapper.
:::

## 14.3 Decorators with arguments, and stateful decorators

A decorator *with arguments* is a **decorator factory**: a function that returns a decorator, which then returns the wrapper. That gives three levels of nesting.

```python
import functools, random

def retry(times=3, exceptions=(Exception,), log=print):
    def decorator(func):
        @functools.wraps(func)
        def wrapper(*args, **kwargs):
            for attempt in range(1, times + 1):
                try:
                    return func(*args, **kwargs)
                except exceptions as e:
                    log(f"attempt {attempt}/{times} failed: {e!r}")
                    if attempt == times:
                        raise
        return wrapper
    return decorator

random.seed(3)
@retry(times=5, exceptions=(ConnectionError,))
def flaky_download():
    if random.random() < 0.6:
        raise ConnectionError("network glitch")
    return "data"

print(flaky_download())
```

A stateful decorator can store data as an attribute of the wrapper:

```python
import functools
def count_calls(func):
    @functools.wraps(func)
    def wrapper(*a, **k):
        wrapper.calls += 1
        return func(*a, **k)
    wrapper.calls = 0
    return wrapper

@count_calls
def ping(): return "pong"
for _ in range(3): ping()
print(ping.calls)
```

**Class decorators** receive a class and return it, modified or replaced. `@dataclass` is one. A registry pattern:

```python
REGISTRY = {}
def register(cls):
    REGISTRY[cls.__name__.lower()] = cls
    return cls

@register
class Euler: ...
@register
class RungeKutta4: ...

print(REGISTRY)            # plug-in architecture: choose an integrator from a config string
```

:::quiz multi
Which statements about `@retry(times=3)` are true?
- [x] `retry(times=3)` is called first and returns the actual decorator
- [x] The decorator is then called with the function and returns the wrapper
- [ ] `retry` receives the function as its first argument
- [x] The wrapper runs on every call of the decorated function
> Parenthesised decorators are evaluated as expressions first. The result must be a callable that accepts the function.
:::

## 14.4 Caching: lru_cache and cache

`functools.lru_cache(maxsize=N)` memoises a function on its arguments, which must be **hashable**, and evicts least-recently-used entries (Module 9's LRU). `functools.cache` is the unbounded version.

```python
from functools import lru_cache, cache

@lru_cache(maxsize=128)
def binom(n, k):
    if k in (0, n):
        return 1
    return binom(n - 1, k - 1) + binom(n - 1, k)

print(binom(60, 30), binom.cache_info())
binom.cache_clear()

@cache
def partitions(n, max_part=None):
    """Number of ways to write n as a sum of positive integers."""
    if max_part is None:
        max_part = n
    if n == 0:
        return 1
    return sum(partitions(n - k, k) for k in range(1, min(n, max_part) + 1))

print([partitions(n) for n in range(1, 15)], partitions(100))
```

:::warn Caching pitfalls
- The arguments must be hashable: pass tuples, not lists.
- An unbounded `@cache` on a long-running service is a **memory leak** (Module 17).
- `lru_cache` on a **method** caches `self` as part of the key, which keeps every instance alive as long as the cache does. Use `functools.cached_property` for per-instance cached attributes instead.
- Never cache functions whose results depend on mutable state or time.
:::

:::quiz single
Why does `@lru_cache` on `def f(xs): ...` fail when called as `f([1, 2])`?
- [ ] lru_cache only works on integers
- [x] The cache key is built from the arguments, and lists are unhashable
- [ ] The list is too long
- [ ] lru_cache requires keyword arguments
> Convert to a tuple first: `f(tuple(xs))`.
:::

## 14.5 singledispatch and partial

`functools.singledispatch` gives **function overloading by the type of the first argument**: an open, extensible alternative to `if isinstance(...)` chains.

```python
from functools import singledispatch, partial
from fractions import Fraction

@singledispatch
def describe(x):
    return f"object {x!r}"

@describe.register
def _(x: int):
    return f"int with {x.bit_length()} bits"

@describe.register
def _(x: list):
    return f"list of {len(x)}: [" + ", ".join(describe(i) for i in x) + "]"

@describe.register(float)
@describe.register(Fraction)
def _(x):
    return f"real number ≈ {float(x):.3g}"

print(describe(255), describe(2.5), describe(Fraction(1, 3)), describe([1, "a"]))

def power(base, exp):
    return base ** exp
cube = partial(power, exp=3)
print(cube(4), cube.func, cube.keywords)
```

:::quiz single
With `@singledispatch`, how is the implementation chosen?
- [ ] By the number of arguments
- [x] By the type of the first argument (following the MRO for subclasses)
- [ ] By the types of all arguments
- [ ] Randomly among registered functions
> For multiple-argument dispatch you need third-party libraries such as `multipledispatch` or `plum`.
:::

## 14.6 Context managers

`with` guarantees setup and teardown, **even if an exception occurs**. It calls `__enter__` at the start (its return value is bound by `as`) and `__exit__(exc_type, exc, tb)` at the end. If `__exit__` returns True, the exception is suppressed.

```python
import time

class Timer:
    def __init__(self, label):
        self.label = label
    def __enter__(self):
        self.t0 = time.perf_counter()
        return self
    def __exit__(self, exc_type, exc, tb):
        self.elapsed = time.perf_counter() - self.t0
        status = "failed" if exc_type else "ok"
        print(f"[{self.label}] {status} in {self.elapsed * 1e3:.2f} ms")
        return False                 # don't swallow exceptions

with Timer("sum") as t:
    total = sum(range(10**6))
print(total, round(t.elapsed, 4) >= 0)

try:
    with Timer("boom"):
        1 / 0
except ZeroDivisionError:
    print("exception propagated after __exit__ ran")
```

**The generator shortcut with `contextlib.contextmanager`:** code before `yield` is the setup, and code after it (in `finally`) is the teardown.

```python
from contextlib import contextmanager, suppress, redirect_stdout, ExitStack
import io, os, tempfile

@contextmanager
def working_directory(path):
    old = os.getcwd()
    os.chdir(path)
    try:
        yield path
    finally:
        os.chdir(old)                # always restored

with tempfile.TemporaryDirectory() as tmp, working_directory(tmp):
    with open("out.txt", "w") as f:
        f.write("hello")
    print(os.listdir("."))
print(os.getcwd() != tmp)

with suppress(FileNotFoundError):    # ignore one specific, expected exception
    os.remove("does-not-exist.txt")

buf = io.StringIO()
with redirect_stdout(buf):
    print("captured!")
print("buffer has:", buf.getvalue().strip())

with ExitStack() as stack:           # a dynamic number of context managers
    files = [stack.enter_context(tempfile.TemporaryFile("w+")) for _ in range(3)]
    for i, f in enumerate(files):
        f.write(str(i))
    print(len(files), "files open; all closed together at the end")
```

:::quiz multi
Which statements about context managers are true?
- [x] `__exit__` runs even if the `with` body raises
- [x] Returning True from `__exit__` suppresses the exception
- [x] With `@contextmanager`, teardown code should be in a `finally` block after `yield`
- [ ] `with open(f) as fh:` closes the file only if no exception occurs
> Without `finally`, an exception thrown into the generator at the `yield` would skip the cleanup.
:::

:::quiz single
What does `ExitStack` solve?
- [ ] It makes `with` blocks faster
- [x] It manages a variable number of context managers (known only at run time) and unwinds them all correctly, in reverse order
- [ ] It catches all exceptions
- [ ] It replaces try/finally entirely
> Nested `with` statements need the count at write time. ExitStack handles it dynamically.
:::

## Practice exercises (auto-graded)

Write the code in the editor and press **▶ Run tests**. The tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

:::exercise A memoising decorator with stats
Write a decorator `memo` that caches results keyed by the positional arguments, preserves the function's name with `functools.wraps`, and exposes `func.hits` and `func.misses` counters.
```python starter
def memo(func):
    return func
```
```python solution
import functools

def memo(func):
    cache = {}
    @functools.wraps(func)
    def wrapper(*args):
        if args in cache:
            wrapper.hits += 1
        else:
            wrapper.misses += 1
            cache[args] = func(*args)
        return cache[args]
    wrapper.hits = wrapper.misses = 0
    return wrapper
```
```python tests
@memo
def fib(n):
    return n if n < 2 else fib(n - 1) + fib(n - 2)

assert fib(30) == 832040
assert fib.__name__ == "fib", "use functools.wraps"
assert getattr(fib, "misses", None) == 31 and getattr(fib, "hits", None) == 28, "expected 31 misses and 28 hits"
```
:::

:::exercise A timing context manager that also works as a decorator
Write a class `timer(label)` that works **both** as `with timer("x") as t:` (after the block, `t.elapsed` is the seconds taken) and as `@timer("x")` on a function (each call appends its duration to `timer.log`, a class-level list of `(label, seconds)`).
```python starter
class timer:
    log = []
    def __init__(self, label):
        self.label = label
```
```python solution
import functools, time

class timer:
    log = []
    def __init__(self, label):
        self.label = label
        self.elapsed = None
    def __enter__(self):
        self._t0 = time.perf_counter()
        return self
    def __exit__(self, *exc):
        self.elapsed = time.perf_counter() - self._t0
        return False
    def __call__(self, func):
        @functools.wraps(func)
        def wrapper(*a, **k):
            t0 = time.perf_counter()
            try:
                return func(*a, **k)
            finally:
                timer.log.append((self.label, time.perf_counter() - t0))
        return wrapper
```
```python tests
import time
with timer("block") as t:
    time.sleep(0.02)
assert t.elapsed is not None and t.elapsed >= 0.015
@timer("f")
def f(x):
    return x * 2
assert f(21) == 42 and f.__name__ == "f"
assert timer.log[-1][0] == "f" and timer.log[-1][1] >= 0
```
:::

## Module project: a reproducible-experiment toolkit

**Goal.** Build three reusable tools for research scripts:

1. `@log_call(level="INFO")`: logs the arguments, return value and duration, and preserves the metadata.
2. `@memoize_to_disk(path)`: caches results in a JSON file keyed by the arguments, so expensive computations survive restarts.
3. `seeded(seed)`: a context manager that sets `random`'s seed and **restores the previous RNG state** afterwards, so code inside is reproducible without disturbing code outside.

:::answer Full solution with explanation
```python
import functools, json, os, random, tempfile, time
from contextlib import contextmanager

def log_call(level="INFO"):
    def decorator(func):
        @functools.wraps(func)
        def wrapper(*args, **kwargs):
            sig = ", ".join([repr(a) for a in args] + [f"{k}={v!r}" for k, v in kwargs.items()])
            t0 = time.perf_counter()
            result = func(*args, **kwargs)
            dt = (time.perf_counter() - t0) * 1e3
            print(f"[{level}] {func.__name__}({sig}) -> {result!r} ({dt:.2f} ms)")
            return result
        return wrapper
    return decorator

def memoize_to_disk(path):
    def decorator(func):
        try:
            with open(path) as f:
                store = json.load(f)
        except (FileNotFoundError, json.JSONDecodeError):
            store = {}
        @functools.wraps(func)
        def wrapper(*args):
            key = json.dumps(args)
            if key not in store:
                store[key] = func(*args)
                tmp = path + ".tmp"
                with open(tmp, "w") as f:
                    json.dump(store, f)
                os.replace(tmp, path)
            return store[key]
        wrapper.store = store
        return wrapper
    return decorator

@contextmanager
def seeded(seed):
    state = random.getstate()
    random.seed(seed)
    try:
        yield
    finally:
        random.setstate(state)

cache_file = os.path.join(tempfile.mkdtemp(), "cache.json")

@log_call()
@memoize_to_disk(cache_file)
def slow_square(x):
    time.sleep(0.05)
    return x * x

slow_square(12)
slow_square(12)

random.seed(0)
first = random.random()
with seeded(42):
    a = [random.randint(0, 9) for _ in range(5)]
with seeded(42):
    b = [random.randint(0, 9) for _ in range(5)]
second = random.random()
random.seed(0)
expected = [random.random(), random.random()]
print(a == b, a, "| outer stream undisturbed:", [first, second] == expected)
print(open(cache_file).read())
```

- **L4–L15** A decorator factory (three levels). `functools.wraps` preserves `__name__`, so the log shows `slow_square`, not `wrapper`.
- **L8** Format the call signature: positional reprs, then `key=value` pairs.
- **L17–L36** The disk memoiser. It loads the existing cache once, at decoration time. A missing or corrupt file means starting empty.
- **L26** JSON-encode the argument tuple to make a string key. That limits it to JSON-serialisable arguments, a deliberate and safe restriction.
- **L29–L32** **Atomic write**: write to a temporary file, then `os.replace` it over the real one. A crash mid-write can never leave a half-written cache (Module 16).
- **L34** Exposing `store` on the wrapper helps with testing and inspection.
- **L38–L45** `seeded` saves the **whole Mersenne Twister state** (`getstate`), seeds, yields, and restores the state in `finally`, even if the block raises.
- **L49–L56** Stacking: `log_call` is outermost, so it logs both calls. The first call takes about 50 ms (computed); the second takes about 0 ms (a disk-cache hit).
- **L58–L68** Two `seeded(42)` blocks produce identical numbers, and the global stream continues exactly as if the blocks had never run: the two outer draws equal the first two numbers of a fresh `seed(0)` stream. The final print shows the JSON cache content: `{"[12]": 144}`.
:::

## Challenge problems

**Challenge 1: A type-checking decorator.** Write `@enforce_types` that reads a function's annotations and raises `TypeError` if an argument (positional or keyword) doesn't match its annotated class. Use `inspect.signature`.

:::answer Solution
```python
import functools, inspect

def enforce_types(func):
    sig = inspect.signature(func)
    hints = {k: v for k, v in func.__annotations__.items() if k != "return"}
    @functools.wraps(func)
    def wrapper(*args, **kwargs):
        bound = sig.bind(*args, **kwargs)
        bound.apply_defaults()
        for name, value in bound.arguments.items():
            expected = hints.get(name)
            if isinstance(expected, type) and not isinstance(value, expected):
                raise TypeError(f"{name}={value!r} is not {expected.__name__}")
        return func(*args, **kwargs)
    return wrapper

@enforce_types
def scale(values: list, factor: float = 1.0) -> list:
    return [v * factor for v in values]

print(scale([1, 2], factor=2.5))
try:
    scale([1, 2], factor="2")
except TypeError as e:
    print("TypeError:", e)
```
- **L4** `inspect.signature` is computed **once** at decoration time, not on every call.
- **L5** Collect the parameter annotations, ignoring the return annotation.
- **L8–L9** `sig.bind` maps the actual call arguments to parameter names exactly as Python would, raising the normal errors for bad calls. `apply_defaults` fills in the omitted parameters too.
- **L10–L13** Check each argument whose annotation is a plain class. Generic hints like `list[int]` aren't plain classes, so they are skipped (real libraries such as `beartype` or `typeguard` handle them).
- **L14** All checks passed, so call through to the original function.
:::

**Challenge 2: A rate limiter.** Write `@rate_limit(calls=3, period=1.0)` that allows at most `calls` invocations per sliding `period` seconds, sleeping when necessary. Test it by timing 7 calls.

:::answer Solution
```python
import functools, time
from collections import deque

def rate_limit(calls, period):
    def decorator(func):
        stamps = deque()
        @functools.wraps(func)
        def wrapper(*a, **k):
            now = time.monotonic()
            while stamps and now - stamps[0] >= period:
                stamps.popleft()
            if len(stamps) >= calls:
                time.sleep(period - (now - stamps[0]))
                stamps.popleft()
            stamps.append(time.monotonic())
            return func(*a, **k)
        return wrapper
    return decorator

@rate_limit(calls=3, period=0.3)
def api():
    return round(time.monotonic() - t0, 2)

t0 = time.monotonic()
print([api() for _ in range(7)])
```
- **L6** The closure's private deque of call timestamps. Each decorated function gets its own, because `decorator` runs once per function.
- **L9** `time.monotonic()` never jumps backwards, unlike the wall clock, which matters for measuring intervals.
- **L10–L11** Drop the timestamps that have slid out of the window.
- **L12–L14** If the window is full, sleep until the oldest call expires, then drop it.
- **L15** Record this call. The output shows bursts of 3 calls about 0.3 s apart, e.g. `[0.0, 0.0, 0.0, 0.3, 0.3, 0.3, 0.6]`.
:::

**Challenge 3: A transaction context manager.** Write `transaction(d)`, a context manager over a dict: changes made inside the `with` are kept if the block succeeds, and **rolled back** completely if it raises.

:::answer Solution
```python
from contextlib import contextmanager
import copy

@contextmanager
def transaction(d):
    snapshot = copy.deepcopy(d)
    try:
        yield d
    except Exception:
        d.clear()
        d.update(snapshot)
        raise

accounts = {"alice": 100, "bob": 50}
with transaction(accounts) as acc:
    acc["alice"] -= 30; acc["bob"] += 30
print(accounts)
try:
    with transaction(accounts) as acc:
        acc["alice"] -= 500
        if acc["alice"] < 0:
            raise ValueError("insufficient funds")
except ValueError as e:
    print("rolled back:", e, accounts)
```
- **L6** Deep-copy a snapshot **before** the changes (Module 5). A shallow copy would share nested mutable values.
- **L8** Yield the original dict, so the body mutates it directly.
- **L9–L12** On an exception, restore **in place** (`clear` + `update`), so every reference to the dict sees the rollback. Rebinding a name wouldn't affect the caller's object. Then re-raise, so the caller knows it failed.
- **L15–L16** A successful transfer is committed.
- **L18–L23** A failed transfer leaves the accounts exactly as they were: prints `{'alice': 70, 'bob': 80}`.
:::
