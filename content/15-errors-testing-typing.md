---
title: Exceptions, Testing, Debugging and Type Hints
part: Part III · Pythonic Programming (Advanced)
focus: ★★ Professional practice
time: 6 h
summary: The exception hierarchy, try/except/else/finally, raising and chaining, custom exception classes, EAFP vs LBYL, ExceptionGroup; assertions; unit tests with pytest (fixtures, parametrisation, approx); property-based testing; logging; debugging with pdb and breakpoint(); static typing with mypy (generics, Protocols, TypedDict).
---

Correct code is code you can **prove** works on the cases that matter and that **fails loudly** when it doesn't. This module covers the tools professionals use every day: precise exceptions, automated tests, logging, debuggers and static types.

## 15.1 Exceptions: the hierarchy and try/except/else/finally

```text
BaseException
 ├── SystemExit, KeyboardInterrupt, GeneratorExit   (don't catch these casually)
 └── Exception
      ├── ArithmeticError → ZeroDivisionError, OverflowError, FloatingPointError
      ├── LookupError → IndexError, KeyError
      ├── ValueError → UnicodeError ...
      ├── TypeError, NameError → UnboundLocalError, AttributeError
      ├── OSError → FileNotFoundError, PermissionError, TimeoutError ...
      ├── RuntimeError → RecursionError, NotImplementedError
      └── StopIteration, AssertionError, ImportError → ModuleNotFoundError ...
```

```python
def parse_ratio(text):
    try:
        a, b = text.split("/")
        value = int(a) / int(b)
    except ValueError as e:                 # wrong format or non-numeric
        print(f"bad format {text!r}: {e}")
        return None
    except ZeroDivisionError:
        print("denominator is zero")
        return float("inf")
    else:                                   # runs only if no exception: keep the try block minimal
        print("parsed", text)
        return value
    finally:                                # ALWAYS runs: cleanup
        print("  (done with", repr(text) + ")")

for t in ["3/4", "3/0", "x/2", "1/2/3"]:
    print("->", parse_ratio(t))
```

**Rules:**

- Catch the **most specific** exception you can actually handle.
- **Never** use a bare `except:`. It also catches `KeyboardInterrupt`, so Ctrl+C stops working, and it hides bugs.
- Keep the `try` body small, and put the follow-on code in `else`.
- `finally` is for cleanup. `return` inside `finally` swallows exceptions, so avoid it.

:::quiz single
When does the `else` block of a `try` statement run?
- [ ] Always, after `finally`
- [x] Only if the `try` block raised no exception
- [ ] Only if an exception was caught
- [ ] Only if `finally` raised
> The order is try → (except…) or else → finally. `else` keeps the success path out of the protected region, so you don't accidentally catch errors from it.
:::

:::quiz multi
Which are good exception-handling practices?
- [x] Catching `KeyError` rather than `Exception` when looking up a dict
- [ ] Using a bare `except:` to make a program "robust"
- [x] Re-raising with `raise` after logging if you can't handle the error
- [x] Putting cleanup in `finally` or a context manager
> Swallowing all exceptions converts crashes into silent wrong results, which is the worst outcome in research code.
:::

## 15.2 Raising, chaining and custom exceptions

```python
class SimulationError(Exception):
    """Base class for all errors from this package."""

class ConvergenceError(SimulationError):
    def __init__(self, iterations, residual):
        super().__init__(f"no convergence after {iterations} iterations (residual {residual:.2e})")
        self.iterations, self.residual = iterations, residual

def solve(max_iter=50):
    residual = 1.0
    for i in range(max_iter):
        residual *= 0.9
        if residual < 1e-6:
            return i
    raise ConvergenceError(max_iter, residual)

def load_config(text):
    import json
    try:
        return json.loads(text)
    except json.JSONDecodeError as e:
        raise SimulationError("invalid config file") from e      # explicit chaining keeps the cause

try:
    solve()
except ConvergenceError as e:
    print(e, "| residual attribute:", round(e.residual, 4))
try:
    load_config("{bad json")
except SimulationError as e:
    print(e, "| caused by:", repr(e.__cause__))
```

- `raise New(...) from err` records `err` as `__cause__`. The traceback shows "The above exception was the direct cause…".
- `raise ... from None` hides the original exception, for when it is an implementation detail.
- Give your package **one base exception class** so users can catch all your errors with a single `except`.

**EAFP vs LBYL.** Python favours *Easier to Ask Forgiveness than Permission* (try the operation, handle the failure) over *Look Before You Leap* (check first). EAFP avoids race conditions (a file can vanish between `exists()` and `open()`) and is often faster when failures are rare.

```python
d = {"a": 1}
try:                       # EAFP
    v = d["b"]
except KeyError:
    v = 0
v2 = d["b"] if "b" in d else 0   # LBYL: fine here, but racy for files and shared state
print(v, v2, d.get("b", 0))      # best: use the API designed for the case
```

**Exception groups (3.11+)** report several independent failures at once, for example from parallel tasks:

```python
def validate(cfg):
    errors = []
    if cfg.get("dt", 0) <= 0: errors.append(ValueError("dt must be positive"))
    if "steps" not in cfg: errors.append(KeyError("steps"))
    if errors:
        raise ExceptionGroup("invalid configuration", errors)

try:
    validate({"dt": -1})
except* ValueError as eg:
    print("value problems:", [str(e) for e in eg.exceptions])
except* KeyError as eg:
    print("missing keys:", [str(e) for e in eg.exceptions])
```

:::quiz single
What does `raise RuntimeError("x") from err` add to the new exception?
- [ ] It replaces the traceback with `err`'s traceback
- [x] It sets `__cause__ = err`, so the traceback shows both exceptions as cause and effect
- [ ] It suppresses `err` entirely
- [ ] It converts `err` to a RuntimeError
> Explicit chaining preserves diagnostic information across abstraction boundaries.
:::

## 15.3 Assertions and defensive checks

`assert cond, msg` raises `AssertionError` when the condition is false. Use it for **internal invariants** ("this can't happen if my code is correct"), never to validate user input, because `python -O` **removes all asserts**.

```python
def normalize(v):
    s = sum(v)
    if s == 0:
        raise ValueError("cannot normalise a zero vector")   # input validation: always on
    out = [x / s for x in v]
    assert abs(sum(out) - 1) < 1e-9, "internal invariant broken"   # sanity check: may be stripped
    return out

print(normalize([1, 1, 2]))
```

:::quiz single
Why shouldn't `assert` be used to validate function arguments from users?
- [ ] Assertions are slow
- [x] Running Python with `-O` strips assert statements, so the validation would disappear
- [ ] `assert` can only check booleans
- [ ] AssertionError cannot be caught
> Raise `ValueError` or `TypeError` explicitly for input validation.
:::

## 15.4 Unit testing with pytest

Tests are code that checks code. **pytest** is the de facto standard: write functions named `test_*` that use plain `assert`, and pytest discovers them, runs them, and shows rich failure diffs.

```python norun
# file: stats.py
def mean(xs):
    if not xs:
        raise ValueError("empty")
    return sum(xs) / len(xs)

# file: test_stats.py
import math
import pytest
from stats import mean

def test_mean_basic():
    assert mean([1, 2, 3]) == 2

def test_mean_float():
    assert mean([0.1, 0.2]) == pytest.approx(0.15)      # tolerance-aware comparison

def test_mean_empty_raises():
    with pytest.raises(ValueError, match="empty"):
        mean([])

@pytest.mark.parametrize("data, expected", [([5], 5), ([-1, 1], 0), ([2, 4, 6, 8], 5)])
def test_mean_param(data, expected):
    assert mean(data) == expected

@pytest.fixture
def big_sample():
    import random
    rng = random.Random(0)
    return [rng.gauss(10, 2) for _ in range(10_000)]

def test_mean_statistical(big_sample):                    # the fixture is injected by name
    assert math.isclose(mean(big_sample), 10, abs_tol=0.1)
```

Run with `python -m pytest -q`. Useful flags: `-x` (stop at the first failure), `-k name` (filter by name), `--pdb` (open a debugger on failure), `-q`/`-v`, and `--cov` (coverage, with pytest-cov).

You can run pytest from inside Python too. Here is a self-contained demo that writes the files to a temporary directory and runs them:

```python norun
import pathlib, subprocess, sys, tempfile, textwrap
d = pathlib.Path(tempfile.mkdtemp())
(d / "stats.py").write_text("def mean(xs):\n    if not xs: raise ValueError('empty')\n    return sum(xs)/len(xs)\n")
(d / "test_stats.py").write_text(textwrap.dedent("""
    import pytest
    from stats import mean
    def test_ok(): assert mean([1, 2, 3]) == 2
    def test_empty():
        with pytest.raises(ValueError): mean([])
    @pytest.mark.parametrize("x", [[1], [1, 1], [2, 2, 2]])
    def test_constant(x): assert mean(x) == x[0]
"""))
r = subprocess.run([sys.executable, "-m", "pytest", "-q", str(d)], capture_output=True, text=True, cwd=d)
print(r.stdout[-300:])
```

**What to test:**

1. Typical cases.
2. **Edge cases**: empty input, one element, zeros, negatives, NaN, huge values, Unicode.
3. **Error paths**: the right exception is raised.
4. **Invariants**: sorted output is sorted, and a permutation of the input.
5. **Regressions**: every bug you fix gets a test.
6. **Reference comparisons**: a numerical method against an analytic solution, within a tolerance.

:::quiz multi
Which pytest features are correctly described?
- [x] `pytest.approx` compares floats with a relative tolerance
- [x] `@pytest.mark.parametrize` runs one test function on several inputs
- [x] Fixtures are injected into tests by parameter name
- [ ] Test functions must be methods of a `unittest.TestCase` subclass
> pytest also runs unittest-style classes, but plain functions are the norm.
:::

## 15.5 Property-based and differential testing

Instead of hand-picking examples, **generate** many random inputs and check **properties** that must always hold. The `hypothesis` library does this with automatic shrinking to minimal failing cases. You can apply the idea with plain `random` too:

```python
import random

def my_sort(xs):                       # the implementation under test
    if len(xs) <= 1:
        return list(xs)
    p = xs[len(xs) // 2]
    return my_sort([x for x in xs if x < p]) + [x for x in xs if x == p] + my_sort([x for x in xs if x > p])

def check_properties(trials=2000, seed=0):
    rng = random.Random(seed)
    for t in range(trials):
        xs = [rng.randint(-5, 5) for _ in range(rng.randint(0, 12))]
        out = my_sort(xs)
        assert all(a <= b for a, b in zip(out, out[1:])), f"not sorted: {xs}"     # property 1: ordered
        assert sorted(xs) == out, f"not a permutation: {xs}"                      # property 2: differential vs a reference
        assert my_sort(out) == out                                                # property 3: idempotent
    return trials

print("passed", check_properties(), "random cases")
```

```python norun
# The same with hypothesis (pip install hypothesis):
from hypothesis import given, strategies as st

@given(st.lists(st.integers()))
def test_sort_properties(xs):
    out = my_sort(xs)
    assert out == sorted(xs)
```

:::quiz single
What is "differential testing"?
- [ ] Testing derivatives of numerical functions
- [x] Running the same random inputs through your implementation and a trusted reference, and asserting that they agree
- [ ] Testing only the differences between two git commits
- [ ] Measuring performance differences
> Module 9's LRU cache project used exactly this technique against `OrderedDict`.
:::

## 15.6 Logging and debugging

**Use `logging`, not `print`, for diagnostics.** It has levels, timestamps and per-module loggers, and its output can be configured without changing the code.

```python
import logging, io

stream = io.StringIO()
logging.basicConfig(stream=stream, level=logging.DEBUG, force=True,
                    format="%(asctime)s %(levelname)-7s %(name)s: %(message)s", datefmt="%H:%M:%S")
log = logging.getLogger("md.integrator")

def step(dt):
    log.debug("step with dt=%g", dt)          # lazy %-formatting: no cost if DEBUG is disabled
    if dt > 0.01:
        log.warning("large time step %g may be unstable", dt)
    return dt

step(0.001); step(0.05)
try:
    1 / 0
except ZeroDivisionError:
    log.exception("division failed")           # logs the traceback too
print(stream.getvalue())
```

**Debugging:**

- Put `breakpoint()` anywhere to drop into **pdb**: `n` (next line), `s` (step into), `c` (continue), `p expr` (print), `l` (list the source), `w` (where: the stack), `u`/`d` (move up/down the stack), `q` (quit).
- `python -m pdb script.py` runs a whole script under the debugger.
- `pytest --pdb` opens the debugger at the failing assertion.
- IDE debuggers (VS Code, PyCharm) give the same features with a GUI: breakpoints, watches, conditional breakpoints.
- After a crash in the REPL, `import pdb; pdb.pm()` opens a **post-mortem** session at the crash site.

:::tip Scientific debugging
State a hypothesis ("the energy drifts because dt is too large"), design the smallest experiment that can refute it, and check it. Bisect: halve the input or the code until the bug is isolated. `git bisect` does the same across commits.
:::

:::quiz single
Why is `log.debug("x=%s", x)` preferred over `log.debug(f"x={x}")`?
- [ ] f-strings are not allowed in logging
- [x] With %-style arguments, the message is only formatted if the DEBUG level is enabled, which saves work in hot code
- [ ] The output looks different
- [ ] It's required for thread safety
> Logging defers formatting until a handler actually emits the record.
:::

## 15.7 Static typing with mypy

Type hints document intent, enable autocompletion, and let **mypy** or **pyright** find bugs *without running the code*.

```python
from typing import TypedDict, Callable, Iterable, Iterator, TypeVar, Generic, Optional, Literal

T = TypeVar("T")

def first(items: Iterable[T]) -> T | None:          # a generic function: the return type follows the input
    for x in items:
        return x
    return None

class Stack(Generic[T]):                             # a generic class
    def __init__(self) -> None:
        self._items: list[T] = []
    def push(self, x: T) -> None:
        self._items.append(x)
    def pop(self) -> T:
        return self._items.pop()

class RunConfig(TypedDict):
    dt: float
    steps: int
    method: Literal["euler", "verlet"]

def apply(f: Callable[[float], float], xs: Iterable[float]) -> Iterator[float]:
    return (f(x) for x in xs)

s: Stack[int] = Stack()
s.push(3)
cfg: RunConfig = {"dt": 0.01, "steps": 100, "method": "verlet"}
print(first("abc"), s.pop(), list(apply(abs, [-1.5, 2])), cfg["method"])
```

Running `mypy` on `s.push("three")` reports `Argument 1 to "push" of "Stack" has incompatible type "str"; expected "int"` **before** the program runs. Adopt typing gradually: start with function signatures in core modules, and run mypy in CI with `--strict` on new code.

:::quiz multi
Which statements about Python type hints are true?
- [x] They are not enforced at run time by default
- [x] `list[int] | None` is valid syntax in Python 3.10+
- [x] A `TypeVar` lets a function's return type depend on its argument type
- [ ] mypy executes your program to find type errors
> mypy is a static analyser. It reads the code without running it.
:::

## Practice exercises (auto-graded)

Write the code in the editor and press **▶ Run tests**. The tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

:::exercise Validate and raise precise errors
Write `make_config(dt, steps, method)` that returns a dict but validates its inputs. `dt` must be a positive number (`TypeError` for a non-number, `ValueError` for ≤ 0). `steps` must be an int ≥ 1 (`bool` is rejected with `TypeError`). `method` must be one of `{"euler", "verlet"}` (`ValueError` listing the options).
```python starter
def make_config(dt, steps, method):
    return {"dt": dt, "steps": steps, "method": method}
```
```python solution
def make_config(dt, steps, method):
    if isinstance(dt, bool) or not isinstance(dt, (int, float)):
        raise TypeError(f"dt must be a number, got {type(dt).__name__}")
    if dt <= 0:
        raise ValueError("dt must be positive")
    if isinstance(steps, bool) or not isinstance(steps, int):
        raise TypeError("steps must be an int")
    if steps < 1:
        raise ValueError("steps must be >= 1")
    options = {"euler", "verlet"}
    if method not in options:
        raise ValueError(f"method must be one of {sorted(options)}, got {method!r}")
    return {"dt": float(dt), "steps": steps, "method": method}
```
```python tests
assert make_config(0.1, 10, "verlet") == {"dt": 0.1, "steps": 10, "method": "verlet"}
def raises(exc, *args):
    try:
        make_config(*args)
    except exc:
        return True
    return False
assert raises(TypeError, "0.1", 10, "euler")
assert raises(ValueError, -1, 10, "euler")
assert raises(TypeError, 0.1, True, "euler"), "bool is not a valid step count"
assert raises(ValueError, 0.1, 0, "euler")
assert raises(ValueError, 0.1, 5, "rk4")
```
:::

:::exercise Write the tests: a property checker
Write `check_sort(fn, trials=500)`. It tests a sorting function against random integer lists (seed 0), checking that the output is ordered **and** is a permutation of the input. It returns the first failing input list, or `None` if `fn` passes every trial.
```python starter
def check_sort(fn, trials=500):
    return None
```
```python solution
import random
from collections import Counter

def check_sort(fn, trials=500):
    rng = random.Random(0)
    for _ in range(trials):
        xs = [rng.randint(-5, 5) for _ in range(rng.randint(0, 8))]
        out = fn(list(xs))
        if any(a > b for a, b in zip(out, out[1:])) or Counter(out) != Counter(xs):
            return xs
    return None
```
```python tests
assert check_sort(sorted) is None
assert check_sort(lambda xs: sorted(set(xs))) is not None, "dropping duplicates must be caught"
assert check_sort(lambda xs: xs) is not None, "an identity 'sort' must be caught"
bad = check_sort(lambda xs: sorted(xs)[:-1] if len(xs) > 3 else sorted(xs))
assert bad is not None and len(bad) > 3
```
:::

## Module project: a fully tested numerical root finder

**Goal.** Implement `find_root(f, a, b, *, tol=1e-12, max_iter=100, method="brent-lite")` supporting `"bisection"` and `"newton"` (with a numerical derivative) and a hybrid `"brent-lite"` (a Newton step if it stays inside the bracket, otherwise bisection). Requirements: type hints, custom exceptions (`BracketError` when f(a) and f(b) have the same sign, `ConvergenceError`), logging at DEBUG level, and a **test suite** (plain functions using assert, runnable without pytest here) covering correctness, edge cases, error paths and a property test on random cubic polynomials.

:::answer Full solution with explanation
```python
from __future__ import annotations
import logging, math, random
from typing import Callable

log = logging.getLogger("rootfind")

class RootFindingError(Exception): ...
class BracketError(RootFindingError): ...
class ConvergenceError(RootFindingError): ...

def find_root(f: Callable[[float], float], a: float, b: float, *, tol: float = 1e-12,
              max_iter: int = 100, method: str = "brent-lite") -> float:
    fa, fb = f(a), f(b)
    if fa == 0: return a
    if fb == 0: return b
    if (fa > 0) == (fb > 0):
        raise BracketError(f"f(a)={fa:.3g} and f(b)={fb:.3g} have the same sign")
    x = (a + b) / 2
    for it in range(1, max_iter + 1):
        fx = f(x)
        if fx == 0 or (b - a) / 2 < tol:
            log.debug("converged after %d iterations at x=%r", it, x)
            return x
        if (fx > 0) == (fa > 0):
            a, fa = x, fx
        else:
            b, fb = x, fx
        if method == "bisection":
            new = (a + b) / 2
        else:
            h = 1e-7 * max(1.0, abs(x))
            dfx = (f(x + h) - f(x - h)) / (2 * h)
            newton = x - fx / dfx if dfx != 0 else None
            if method == "newton":
                if newton is None:
                    raise ConvergenceError("zero derivative")
                new = newton
            elif newton is not None and a < newton < b:
                new = newton
            else:
                new = (a + b) / 2
        if abs(new - x) < tol:
            log.debug("step below tol after %d iterations", it)
            return new
        x = new
    raise ConvergenceError(f"no convergence in {max_iter} iterations")

def test_known_roots():
    for m in ("bisection", "newton", "brent-lite"):
        assert math.isclose(find_root(lambda x: x * x - 2, 0, 2, method=m), math.sqrt(2), abs_tol=1e-10)
        assert math.isclose(find_root(math.cos, 0, 3, method=m), math.pi / 2, abs_tol=1e-10)

def test_endpoint_is_root():
    assert find_root(lambda x: x - 1, 1, 5) == 1

def test_bad_bracket():
    try:
        find_root(lambda x: x * x + 1, -1, 1)
    except BracketError:
        return
    raise AssertionError("BracketError not raised")

def test_iteration_limit():
    try:
        find_root(lambda x: x - 0.123456789, 0, 1, method="bisection", max_iter=5)
    except ConvergenceError:
        return
    raise AssertionError("ConvergenceError not raised")

def test_random_cubics(trials=300):
    rng = random.Random(1)
    for _ in range(trials):
        r = rng.uniform(-5, 5)
        c1, c2 = rng.uniform(0.1, 3), rng.uniform(-3, 3)
        f = lambda x: (x - r) * ((x - c2) ** 2 + c1)
        root = find_root(f, -10, 10)
        assert abs(root - r) < 1e-8, (r, root)

tests = [test_known_roots, test_endpoint_is_root, test_bad_bracket, test_iteration_limit, test_random_cubics]
for t in tests:
    t()
    print("PASS", t.__name__)
```

- **L1** `from __future__ import annotations` makes all annotations lazy strings: cheaper to evaluate, and they allow forward references.
- **L7–L9** An exception hierarchy: one package base class, plus specific subclasses that callers can catch selectively.
- **L11–L12** A fully annotated signature with keyword-only options.
- **L13–L15** Evaluate the endpoints once. An endpoint may already be a root.
- **L16–L17** Validate the precondition, the sign change, with a precise message.
- **L19–L23** Converge when the residual is exactly 0 or the bracket half-width is below the tolerance. The DEBUG log uses lazy %-formatting.
- **L24–L27** Shrink the bracket to keep the sign change. This invariant guarantees that the fallback (bisection) always converges.
- **L28–L29** Pure bisection halves the interval: linear convergence, about 40 iterations for 1e-12 on a width of 2.
- **L31–L33** A central-difference derivative with a step scaled to the magnitude of x, which balances truncation error against rounding error.
- **L34–L37** Pure Newton: quadratic convergence near the root, but it may leave the bracket or hit a zero derivative.
- **L38–L41** The hybrid: accept the Newton step only if it stays inside the current bracket, otherwise bisect. You get Newton's speed with bisection's guarantee. This is the idea behind Brent's method.
- **L42–L45** A second stopping rule: the step size fell below `tol`. Newton converges this way, because its iterates approach the root from one side and the bracket need not shrink on both ends.
- **L48–L51** Correctness against analytic roots (√2 and π/2), for all three methods.
- **L53–L54** An edge case: the root is exactly at an endpoint.
- **L56–L61** The error path. A plain-assert version of `pytest.raises`.
- **L63–L68** The iteration limit is enforced: 5 bisection steps cannot reach 1e-12.
- **L70–L77** A **property test**: random cubics with exactly one real root r (the quadratic factor is always positive), so the method must find r. It runs 300 random cases, reproducible through the seeded RNG.
- **L79–L82** A tiny test runner. With pytest installed, you would simply run `pytest` on this file.
:::

## Challenge problems

**Challenge 1: Retry only transient errors.** You call `fetch()`, which may raise `TimeoutError` (transient) or `PermissionError` (permanent). Write `robust_fetch(fetch, attempts=3)` that retries only timeouts, and finally raises an `ExceptionGroup` containing all the timeout errors if every attempt fails.

:::answer Solution
```python
def robust_fetch(fetch, attempts=3):
    errors = []
    for i in range(attempts):
        try:
            return fetch()
        except TimeoutError as e:
            errors.append(e)
    raise ExceptionGroup(f"all {attempts} attempts timed out", errors)

calls = iter([TimeoutError("t1"), TimeoutError("t2"), "data"])
def fetch():
    r = next(calls)
    if isinstance(r, Exception):
        raise r
    return r

print(robust_fetch(fetch))
try:
    robust_fetch(lambda: (_ for _ in ()).throw(TimeoutError("slow")), attempts=2)
except* TimeoutError as eg:
    print("group:", [str(e) for e in eg.exceptions])
try:
    robust_fetch(lambda: (_ for _ in ()).throw(PermissionError("denied")))
except PermissionError as e:
    print("permanent error propagated immediately:", e)
```
- **L4–L5** Success returns immediately.
- **L6–L7** Only `TimeoutError` is caught and recorded. Any other exception propagates on the first occurrence, because retrying a permanent error is pointless.
- **L8** After every attempt has failed, raise an `ExceptionGroup` with all the timeouts, so no diagnostic information is lost.
- **L10–L15** A scripted fake `fetch`: it fails twice, then succeeds. This is how you test retry logic deterministically, without a network.
- **L18–L21** `(_ for _ in ()).throw(E)` is a one-expression trick to raise inside a lambda. `except*` matches the timeouts inside the group.
- **L22–L25** The permanent error escapes on the first call.
:::

**Challenge 2: Find the bug with a test.** This function claims to compute the median, but has a bug. Write a property test against `statistics.median` that finds a failing input, then fix the function.

```python
def median(xs):
    s = sorted(xs)
    return s[len(s) // 2]
```

:::answer Solution
```python
import random, statistics

def median_buggy(xs):
    s = sorted(xs)
    return s[len(s) // 2]

def median(xs):
    if not xs:
        raise ValueError("median of empty data")
    s = sorted(xs)
    n, mid = len(s), len(s) // 2
    return s[mid] if n % 2 else (s[mid - 1] + s[mid]) / 2

def find_counterexample(func, trials=1000, seed=0):
    rng = random.Random(seed)
    for _ in range(trials):
        xs = [rng.randint(0, 9) for _ in range(rng.randint(1, 6))]
        if func(xs) != statistics.median(xs):
            return xs
    return None

print("buggy fails on:", find_counterexample(median_buggy))
print("fixed fails on:", find_counterexample(median))
```
- **L3–L5** The original. For an even count, it returns the *upper* middle element instead of the average of the two middle elements.
- **L8–L9** The fix also adds the empty-input check that the original lacked (it raised a confusing `IndexError`).
- **L11–L12** Odd n gives the middle element. Even n gives the mean of the two middle elements.
- **L14–L20** A differential property test against the standard library. It returns the first counterexample, which is typically a short even-length list such as `[3, 8]`.
- **L22–L23** The fixed version prints `None`: no counterexample in 1000 random cases.
:::

**Challenge 3: Make mypy-style errors visible at run time.** Without mypy, write `check_typed_dict(td_class, data)` that validates a plain dict against a `TypedDict` definition (the required keys and simple types), returning a list of error messages.

:::answer Solution
```python
from typing import TypedDict, get_type_hints

class RunConfig(TypedDict):
    dt: float
    steps: int
    label: str

def check_typed_dict(td, data):
    hints = get_type_hints(td)
    errors = [f"missing key {k!r}" for k in hints if k not in data]
    errors += [f"unexpected key {k!r}" for k in data if k not in hints]
    for k, t in hints.items():
        if k in data and isinstance(t, type) and not isinstance(data[k], t):
            if not (t is float and isinstance(data[k], int)):
                errors.append(f"{k!r}: expected {t.__name__}, got {type(data[k]).__name__}")
    return errors

print(check_typed_dict(RunConfig, {"dt": 1, "steps": 10, "label": "run1"}))
print(check_typed_dict(RunConfig, {"dt": "0.1", "steps": 2.5, "extra": True}))
```
- **L9** `get_type_hints` resolves the annotations, including string or forward references, into real type objects.
- **L10–L11** Report missing and unknown keys. Typos in configuration files are a classic silent bug.
- **L12–L15** Check the types of the present keys, allowing int where float is expected (the "numeric tower" convention, which mypy also accepts).
- **L18–L19** The first dict is valid, giving `[]`. The second reports a missing label, an unexpected key, a wrong dt type and a wrong steps type. In production, use `pydantic` or `msgspec` for this.
:::
