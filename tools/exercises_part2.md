@@ 12
:::exercise A lazy batching generator
Write a generator `batched(iterable, n)`. It yields tuples of up to `n` items. It must be **lazy**: it must work on an infinite iterator, and it must never pull more items than it needs. Don't use `itertools.batched`.
```python starter
def batched(iterable, n):
    items = list(iterable)
    return [tuple(items[i:i + n]) for i in range(0, len(items), n)]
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

@@ 13
:::exercise A Fraction-like value class
Implement `Frac(num, den)`. It is stored in lowest terms with a positive denominator, and needs `+`, `*` and `==`, plus `__repr__` (`Frac(1, 2)`) and `__hash__`. It must also work with ints on either side (`1 + Frac(1, 2)`). Raise `ZeroDivisionError` for a zero denominator.
```python starter
class Frac:
    def __init__(self, num, den):
        self.num, self.den = num, den
```
```python solution
from math import gcd

class Frac:
    def __init__(self, num, den=1):
        if den == 0:
            raise ZeroDivisionError("zero denominator")
        if den < 0:
            num, den = -num, -den
        g = gcd(num, den) or 1
        self.num, self.den = num // g, den // g

    @staticmethod
    def _lift(o):
        if isinstance(o, Frac):
            return o
        if isinstance(o, int):
            return Frac(o, 1)
        return NotImplemented

    def __add__(self, o):
        o = self._lift(o)
        if o is NotImplemented:
            return o
        return Frac(self.num * o.den + o.num * self.den, self.den * o.den)
    __radd__ = __add__

    def __mul__(self, o):
        o = self._lift(o)
        if o is NotImplemented:
            return o
        return Frac(self.num * o.num, self.den * o.den)
    __rmul__ = __mul__

    def __eq__(self, o):
        o = self._lift(o)
        return NotImplemented if o is NotImplemented else (self.num, self.den) == (o.num, o.den)

    def __hash__(self):
        return hash((self.num, self.den))

    def __repr__(self):
        return f"Frac({self.num}, {self.den})"
```
```python tests
assert Frac(2, 4) == Frac(1, 2) and repr(Frac(2, -4)) == "Frac(-1, 2)"
assert Frac(1, 2) + Frac(1, 3) == Frac(5, 6)
assert 1 + Frac(1, 2) == Frac(3, 2) and Frac(1, 2) + 1 == Frac(3, 2)
assert 2 * Frac(3, 4) == Frac(3, 2)
assert len({Frac(1, 2), Frac(2, 4)}) == 1, "equal fractions must hash equally"
try:
    Frac(1, 0); assert False
except ZeroDivisionError:
    pass
```
:::

:::exercise A sequence that behaves like a list
Write `Ring(items)`, a read-only circular sequence. `len()` is the number of items. `r[i]` works for **any** integer, wrapping around (`r[len(r)]` is `r[0]`). Iteration yields each item once. `x in r` works. An empty Ring raises `IndexError` on indexing.
```python starter
class Ring:
    def __init__(self, items):
        self.items = list(items)
```
```python solution
class Ring:
    def __init__(self, items):
        self._items = tuple(items)
    def __len__(self):
        return len(self._items)
    def __getitem__(self, i):
        if not self._items:
            raise IndexError("empty ring")
        return self._items[i % len(self._items)]
    def __iter__(self):
        return iter(self._items)
    def __contains__(self, x):
        return x in self._items
```
```python tests
r = Ring("abc")
assert len(r) == 3 and r[0] == "a" and r[3] == "a" and r[-1] == "c" and r[100] == "b"
assert list(r) == ["a", "b", "c"], "iteration must stop after one lap"
assert "b" in r and "z" not in r
try:
    Ring([])[0]; assert False
except IndexError:
    pass
```
:::

@@ 14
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

assert fib(80) == 23416728348467685
assert fib.__name__ == "fib", "use functools.wraps"
assert fib.misses == 81 and fib.hits == 78, (fib.misses, fib.hits)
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

@@ 15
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

@@ 16
:::exercise Atomic JSON writer
Write `save_json(path, data)`. It writes JSON **atomically**: write to a temporary file in the same directory, then `os.replace` it over the target. If serialisation fails, the original file must be untouched and no temporary file may be left behind.
```python starter
import json

def save_json(path, data):
    with open(path, "w") as f:
        json.dump(data, f)
```
```python solution
import json, os, tempfile

def save_json(path, data):
    d = os.path.dirname(os.path.abspath(path))
    fd, tmp = tempfile.mkstemp(dir=d, suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f)
        os.replace(tmp, path)
    except BaseException:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise
```
```python tests
import os, json, tempfile
d = tempfile.mkdtemp(); p = os.path.join(d, "r.json")
save_json(p, {"a": 1})
assert json.load(open(p)) == {"a": 1}
try:
    save_json(p, {"bad": {1, 2}})
except TypeError:
    pass
assert json.load(open(p)) == {"a": 1}, "a failed save must not corrupt the existing file"
assert os.listdir(d) == ["r.json"], f"leftover files: {os.listdir(d)}"
```
:::

:::exercise Summarise a CSV with the csv module
Write `column_means(text)`. It takes CSV **text** with a header row, and returns a dict mapping each numeric column to its mean. A column counts as numeric if every non-empty value in it parses as a float. Ignore empty cells.
```python starter
def column_means(text):
    return {}
```
```python solution
import csv, io

def column_means(text):
    rows = list(csv.DictReader(io.StringIO(text)))
    out = {}
    for col in (rows[0].keys() if rows else []):
        vals = [r[col] for r in rows if r[col] not in ("", None)]
        try:
            nums = [float(v) for v in vals]
        except ValueError:
            continue
        if nums:
            out[col] = sum(nums) / len(nums)
    return out
```
```python tests
t = "name,T,E\na,300,-1.5\nb,310,\nc,320,-2.5\n"
assert column_means(t) == {"T": 310.0, "E": -2.0}
assert column_means("x,y\n") == {}
assert column_means('s,v\n"a,b",1\nc,3\n') == {"v": 2.0}, "quoted commas must be handled by csv"
```
:::

@@ 17
:::exercise Deep size, counting shared objects once
Write `deep_size(obj)`. It returns the total `sys.getsizeof` of `obj` and everything reachable through lists, tuples, sets, frozensets and dicts (keys and values), counting each object **once** by `id`, so it is safe on cycles.
```python starter
import sys

def deep_size(obj):
    return sys.getsizeof(obj)
```
```python solution
import sys

def deep_size(obj):
    seen, stack, total = set(), [obj], 0
    while stack:
        o = stack.pop()
        if id(o) in seen:
            continue
        seen.add(id(o))
        total += sys.getsizeof(o)
        if isinstance(o, dict):
            stack.extend(o.keys()); stack.extend(o.values())
        elif isinstance(o, (list, tuple, set, frozenset)):
            stack.extend(o)
    return total
```
```python tests
import sys
x = [1.5]
assert deep_size(x) == sys.getsizeof(x) + sys.getsizeof(1.5)
shared = [0.25] * 100
assert deep_size(shared) == sys.getsizeof(shared) + sys.getsizeof(0.25), "shared objects count once"
loop = []; loop.append(loop)
assert deep_size(loop) == sys.getsizeof(loop), "must survive cycles"
d = {"k": [1, 2]}
assert deep_size(d) > sys.getsizeof(d)
```
:::

:::exercise A cache that doesn't leak
Write `class Registry` with `get(name, factory)`. It returns the cached object for `name`, or calls `factory()` to create one and caches it. The cache must hold objects **weakly**, so an object nobody else uses disappears from the cache. Also provide `__len__`.
```python starter
class Registry:
    def __init__(self):
        self._cache = {}
    def get(self, name, factory):
        if name not in self._cache:
            self._cache[name] = factory()
        return self._cache[name]
    def __len__(self):
        return len(self._cache)
```
```python solution
import weakref

class Registry:
    def __init__(self):
        self._cache = weakref.WeakValueDictionary()
    def get(self, name, factory):
        obj = self._cache.get(name)
        if obj is None:
            obj = factory()
            self._cache[name] = obj
        return obj
    def __len__(self):
        return len(self._cache)
```
```python tests
import gc
class Thing: pass
reg = Registry()
a = reg.get("a", Thing); b = reg.get("a", Thing)
assert a is b and len(reg) == 1
del a, b; gc.collect()
assert len(reg) == 0, "unused objects must be released"
```
:::

@@ 18
:::exercise Count bytecode operations
Write `count_ops(func)`. It returns a dict mapping each **opcode name** to how many times it appears in the function's bytecode, ignoring `CACHE` and `RESUME`. Use `dis.get_instructions`.
```python starter
def count_ops(func):
    return {}
```
```python solution
import dis
from collections import Counter

def count_ops(func):
    return dict(Counter(i.opname for i in dis.get_instructions(func) if i.opname not in ("CACHE", "RESUME")))
```
```python tests
def f(a, b):
    return a + b
ops = count_ops(f)
assert ops.get("BINARY_OP") == 1, ops
assert "RESUME" not in ops and "CACHE" not in ops
assert sum(v for k, v in ops.items() if k.startswith("RETURN")) == 1
def g(x):
    return x * x + x * 2
assert count_ops(g).get("BINARY_OP") == 3
```
:::

:::exercise Evaluate arithmetic with the ast module (safely)
Write `safe_eval(expr)`. It evaluates arithmetic on number literals only: `+ - * / ** %`, unary minus and parentheses. Walk an `ast` tree yourself. Any other syntax (names, calls, attributes) raises `ValueError`. Never call `eval`.
```python starter
def safe_eval(expr):
    return eval(expr)
```
```python solution
import ast, operator

_BIN = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul,
        ast.Div: operator.truediv, ast.Pow: operator.pow, ast.Mod: operator.mod}

def safe_eval(expr):
    def ev(node):
        if isinstance(node, ast.Expression):
            return ev(node.body)
        if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)) and not isinstance(node.value, bool):
            return node.value
        if isinstance(node, ast.BinOp) and type(node.op) in _BIN:
            return _BIN[type(node.op)](ev(node.left), ev(node.right))
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.USub, ast.UAdd)):
            v = ev(node.operand)
            return -v if isinstance(node.op, ast.USub) else v
        raise ValueError(f"unsupported syntax: {type(node).__name__}")
    return ev(ast.parse(expr, mode="eval"))
```
```python tests
assert safe_eval("2 + 3 * 4") == 14
assert safe_eval("-(2 ** 3) / 4 % 3") == (-(2 ** 3) / 4) % 3
for bad in ["__import__('os')", "x + 1", "len([1])", "(1).real"]:
    try:
        safe_eval(bad); assert False, f"{bad!r} must be rejected"
    except ValueError:
        pass
assert "eval(" not in __SOURCE__.replace("safe_eval(", "").replace("literal_eval(", ""), "do not call eval"
```
:::

@@ 19
:::exercise A typed attribute descriptor
Write a descriptor `Typed(type_)` that stores values per instance and raises `TypeError` when you assign a value of the wrong type. It learns its attribute name through `__set_name__`. Accessed on the class, it returns itself.
```python starter
class Typed:
    def __init__(self, type_):
        self.type_ = type_
```
```python solution
class Typed:
    def __init__(self, type_):
        self.type_ = type_
    def __set_name__(self, owner, name):
        self.name = name
    def __get__(self, obj, objtype=None):
        if obj is None:
            return self
        return obj.__dict__[self.name]
    def __set__(self, obj, value):
        if not isinstance(value, self.type_):
            raise TypeError(f"{self.name} must be {self.type_.__name__}, got {type(value).__name__}")
        obj.__dict__[self.name] = value
```
```python tests
class Atom:
    symbol = Typed(str)
    z = Typed(int)
    def __init__(self, symbol, z):
        self.symbol, self.z = symbol, z
a = Atom("Fe", 26)
assert (a.symbol, a.z) == ("Fe", 26)
assert isinstance(Atom.z, Typed), "class access returns the descriptor"
try:
    a.z = "26"; assert False
except TypeError as e:
    assert "z" in str(e)
b = Atom("Ni", 28)
assert a.z == 26 and b.z == 28, "values are stored per instance"
```
:::

:::exercise Auto-registering plugins
Write a base class `Plugin` that uses `__init_subclass__` to register every subclass in `Plugin.registry` under its `name` class attribute, which is required (raise `TypeError` if a subclass lacks it). Also write `Plugin.create(name)`, which instantiates the plugin with that name.
```python starter
class Plugin:
    registry = {}
```
```python solution
class Plugin:
    registry = {}
    def __init_subclass__(cls, **kw):
        super().__init_subclass__(**kw)
        name = cls.__dict__.get("name")
        if not isinstance(name, str):
            raise TypeError(f"{cls.__name__} must define a 'name' string")
        Plugin.registry[name] = cls
    @classmethod
    def create(cls, name):
        return cls.registry[name]()
```
```python tests
class CSVReader(Plugin):
    name = "csv"
class JSONReader(Plugin):
    name = "json"
assert set(Plugin.registry) >= {"csv", "json"}
assert isinstance(Plugin.create("json"), JSONReader)
try:
    class Nameless(Plugin):
        pass
    assert False, "a subclass without name must raise TypeError"
except TypeError:
    pass
```
:::

@@ 20
:::exercise Concurrent async fetches with a limit
Write `async def fetch_all(urls, fetch, limit)`. It calls the async function `fetch(url)` for every URL, with at most `limit` running at once. It returns the results **in input order**. Use `asyncio.Semaphore` and `asyncio.gather`.
```python starter
import asyncio

async def fetch_all(urls, fetch, limit):
    return [await fetch(u) for u in urls]
```
```python solution
import asyncio

async def fetch_all(urls, fetch, limit):
    sem = asyncio.Semaphore(limit)
    async def one(u):
        async with sem:
            return await fetch(u)
    return await asyncio.gather(*(one(u) for u in urls))
```
```python tests
import asyncio, time
active = peak = 0
async def fake_fetch(u):
    global active, peak
    active += 1; peak = max(peak, active)
    await asyncio.sleep(0.05)
    active -= 1
    return u.upper()
t0 = time.perf_counter()
out = asyncio.run(fetch_all(["a", "b", "c", "d", "e", "f"], fake_fetch, 3))
elapsed = time.perf_counter() - t0
assert out == ["A", "B", "C", "D", "E", "F"], "results must keep input order"
assert peak == 3, f"at most 3 concurrent fetches (peak was {peak})"
assert elapsed < 0.25, f"should run concurrently (took {elapsed:.2f}s)"
```
:::

:::exercise Amdahl's law in reverse
Write `parallel_fraction(speedup, n)`. Given a measured speed-up on `n` workers, return the parallel fraction `p` implied by Amdahl's law, S = 1/((1−p) + p/n). Then write `max_speedup(p)`, the limit as n → ∞.
```python starter
def parallel_fraction(speedup, n):
    return 0.0

def max_speedup(p):
    return 0.0
```
```python solution
def parallel_fraction(speedup, n):
    return (1 - 1 / speedup) / (1 - 1 / n)

def max_speedup(p):
    return float("inf") if p >= 1 else 1 / (1 - p)
```
```python tests
assert abs(parallel_fraction(1 / (0.1 + 0.9 / 8), 8) - 0.9) < 1e-12
assert abs(max_speedup(0.95) - 20) < 1e-9
assert max_speedup(1.0) == float("inf")
assert abs(parallel_fraction(1.0, 4)) < 1e-12, "no speed-up means p = 0"
```
:::

@@ 21
:::exercise Vectorise a pairwise computation
Write `pair_energy(pos, eps=1.0, sigma=1.0)`. It returns the total Lennard-Jones energy Σ_{i<j} 4ε[(σ/r)¹² − (σ/r)⁶] for an (N, 3) NumPy array, **with no Python loops** (no `for` or `while`). Use broadcasting.
```python starter
import numpy as np

def pair_energy(pos, eps=1.0, sigma=1.0):
    e = 0.0
    for i in range(len(pos)):
        for j in range(i + 1, len(pos)):
            r = np.linalg.norm(pos[i] - pos[j])
            e += 4 * eps * ((sigma / r) ** 12 - (sigma / r) ** 6)
    return e
```
```python solution
import numpy as np

def pair_energy(pos, eps=1.0, sigma=1.0):
    d = pos[:, None, :] - pos[None, :, :]
    r2 = np.einsum("ijk,ijk->ij", d, d)
    iu = np.triu_indices(len(pos), k=1)
    s6 = (sigma * sigma / r2[iu]) ** 3
    return float(np.sum(4 * eps * (s6 * s6 - s6)))
```
```python tests
import numpy as np
two = np.array([[0.0, 0, 0], [2 ** (1 / 6), 0, 0]])
assert abs(pair_energy(two) + 1.0) < 1e-12, "the LJ minimum is -eps at r = 2^(1/6) sigma"
rng = np.random.default_rng(0)
p = rng.random((30, 3)) * 5
ref = sum(4 * ((1 / np.linalg.norm(p[i] - p[j])) ** 12 - (1 / np.linalg.norm(p[i] - p[j])) ** 6)
          for i in range(30) for j in range(i + 1, 30))
assert abs(pair_energy(p) - ref) < 1e-9 * max(1, abs(ref))
assert "for " not in __SOURCE__ and "while" not in __SOURCE__, "no Python loops allowed"
```
:::

:::exercise Views, not copies
Write `every_other_row_view(a)`. It returns a **view** of every other row of a 2-D array (rows 0, 2, 4…), so that writing to the result changes `a`. Then write `standardise_inplace(a)`, which subtracts each column's mean and divides by its standard deviation **in place** (it returns None and allocates no new array of a's size for the result).
```python starter
import numpy as np

def every_other_row_view(a):
    return a[[i for i in range(0, len(a), 2)]]

def standardise_inplace(a):
    return (a - a.mean(0)) / a.std(0)
```
```python solution
import numpy as np

def every_other_row_view(a):
    return a[::2]

def standardise_inplace(a):
    a -= a.mean(axis=0)
    a /= a.std(axis=0)
```
```python tests
import numpy as np
a = np.arange(12.0).reshape(6, 2)
v = every_other_row_view(a)
assert np.shares_memory(a, v) and v.shape == (3, 2)
v[0, 0] = -1
assert a[0, 0] == -1
b = np.random.default_rng(1).normal(5, 3, (100, 4))
ident = id(b)
assert standardise_inplace(b) is None and id(b) == ident
assert np.allclose(b.mean(0), 0) and np.allclose(b.std(0), 1)
```
:::

@@ 22
:::exercise Observed convergence order
Write `observed_order(errors, hs)`. It estimates the convergence order p from pairs of consecutive (error, step size) values, using p = log(e₁/e₂)/log(h₁/h₂). It returns the list of estimates rounded to 2 decimals.
```python starter
def observed_order(errors, hs):
    return []
```
```python solution
import math

def observed_order(errors, hs):
    return [round(math.log(errors[i] / errors[i + 1]) / math.log(hs[i] / hs[i + 1]), 2)
            for i in range(len(errors) - 1)]
```
```python tests
hs = [0.1, 0.05, 0.025]
assert observed_order([h ** 2 for h in hs], hs) == [2.0, 2.0]
assert observed_order([3 * h ** 4 for h in hs], hs) == [4.0, 4.0]
assert observed_order([1e-3, 5e-4], [0.2, 0.1]) == [1.0]
```
:::

:::exercise Reproducible random streams
Write `make_streams(seed, n)`. It returns `n` independent NumPy `Generator` objects derived from one seed, using `np.random.SeedSequence(seed).spawn(n)`. Calling it again with the same seed must reproduce exactly the same streams, and different streams must differ.
```python starter
import numpy as np

def make_streams(seed, n):
    return [np.random.default_rng() for _ in range(n)]
```
```python solution
import numpy as np

def make_streams(seed, n):
    return [np.random.default_rng(s) for s in np.random.SeedSequence(seed).spawn(n)]
```
```python tests
import numpy as np
a = [g.random(3) for g in make_streams(42, 4)]
b = [g.random(3) for g in make_streams(42, 4)]
assert all(np.array_equal(x, y) for x, y in zip(a, b)), "same seed must reproduce the streams"
assert not np.array_equal(a[0], a[1]), "streams must differ from each other"
assert len(make_streams(1, 7)) == 7
```
:::
