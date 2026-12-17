---
title: Memory Management Deep Dive
part: Part IV · Expert & Research Level
focus: ★★★ Core focus
time: 10 h
summary: What an object costs (headers, sys.getsizeof vs deep size), reference counting in detail, the cyclic garbage collector and the gc module, finalizers and weakref, __slots__, CPython's pymalloc allocator (arenas, pools, blocks, free lists), why memory is not returned to the OS, tracemalloc, and a catalogue of real-world leaks and their fixes.
---

Python frees you from `malloc`/`free`, but not from **memory**. Researchers hit memory walls constantly: a list of a billion particles, a cache that never shrinks, a graph that keeps a whole simulation alive. This module explains exactly how CPython manages memory, so you can predict, measure and fix memory usage.

## 17.1 What does an object cost?

Every CPython object begins with a header: `ob_refcnt` (8 bytes) and `ob_type` (8 bytes). Variable-size objects add `ob_size` (8 bytes). Objects tracked by the cyclic GC (containers) carry an **extra GC header** *before* the object (16 bytes in modern versions).

```python
import sys
samples = {
    "None": None, "True": True, "int 0": 0, "int 1": 1, "int 2**30": 2**30, "int 2**100": 2**100,
    "float": 1.0, "complex": 1j, "str ''": "", "str 'a'": "a", "str 'π'": "π", "bytes b''": b"",
    "tuple ()": (), "tuple (1,)": (1,), "list []": [], "list [1]": [1], "dict {}": {}, "set()": set(),
    "object()": object(), "function": (lambda: 0),
}
for name, obj in samples.items():
    print(f"{name:12} {sys.getsizeof(obj):5} bytes")
```

`sys.getsizeof` is **shallow**: it counts the object and the buffers it owns, but not the objects it refers to. For the true footprint of a data structure, traverse it, and count shared objects **once**:

```python
import sys
from collections import deque

def deep_sizeof(obj):
    seen, total, todo = set(), 0, deque([obj])
    while todo:
        o = todo.pop()
        if id(o) in seen:
            continue
        seen.add(id(o))
        total += sys.getsizeof(o)
        if isinstance(o, dict):
            todo.extend(o.keys()); todo.extend(o.values())
        elif isinstance(o, (list, tuple, set, frozenset, deque)):
            todo.extend(o)
        elif hasattr(o, "__dict__"):
            todo.append(o.__dict__)
        if hasattr(type(o), "__slots__"):
            todo.extend(getattr(o, s) for s in type(o).__slots__ if hasattr(o, s))
    return total

data = {"positions": [[float(i), 0.0, 0.0] for i in range(1000)], "name": "chain"}
print("shallow:", sys.getsizeof(data), "bytes   deep:", deep_sizeof(data), "bytes")
shared = [0.5] * 1000                       # 1000 references to ONE float
print("shared floats deep size:", deep_sizeof(shared))
```

:::quiz single
`sys.getsizeof([[0] * 1000 for _ in range(1000)])` reports about 8 KB. Why is that misleading?
- [ ] getsizeof is broken for nested lists
- [x] It only counts the outer list and its pointer array, not the 1000 inner lists (≈8 KB each)
- [ ] It counts in kilobits
- [ ] Lists don't store their elements
> The true size is about 8 MB. Always measure the deep size, or use tracemalloc, for whole data structures.
:::

:::quiz multi
Which statements about CPython object overhead are true (64-bit build)?
- [x] Every object has at least a refcount and a type pointer (16 bytes)
- [x] A float object takes 24 bytes even though the double itself needs 8
- [ ] Small ints take 4 bytes like C ints
- [x] Container objects tracked by the GC carry an extra hidden header
> The int `1` takes 28 bytes. That boxing overhead is why NumPy arrays are 3–4× smaller than lists of numbers.
:::

## 17.2 Reference counting in depth

Each object's `ob_refcnt` is incremented (`Py_INCREF`) whenever a new reference is created, and decremented (`Py_DECREF`) when one is destroyed. When it reaches zero, the type's deallocator runs **immediately**. That decrements everything the object refers to, which may cascade.

Things that create references: binding a name, storing into a container or an attribute, passing an argument (for the duration of the call), the interpreter's value stack, and closure cells.

```python
import sys

class Tracked:
    def __init__(self, name): self.name = name
    def __del__(self): print(f"  freed {self.name}")

def demo():
    a = Tracked("A")
    lst = [a]
    print("refcount A:", sys.getrefcount(a) - 1)    # subtract getrefcount's own argument reference
    del a
    print("after del a (still in list)")
    lst.pop()
    print("after pop (freed immediately, above)")
    outer = [Tracked("B")]
    holder = {"x": outer}
    print("dropping holder and outer...")
    del holder, outer                              # cascade: dict -> list -> B
    print("end of demo")

demo()
```

**Why refcounting is great:** memory is reclaimed deterministically and immediately, which gives predictable resource release (files close as soon as they are unreferenced) and low pauses. **Its costs:** every reference operation writes to memory (cache traffic, and atomic operations under free-threading), and it **cannot reclaim cycles**.

:::deep Immortal objects (PEP 683, Python 3.12+)
`None`, `True`, small ints and other interned singletons are now *immortal*: their refcount is fixed at a huge value and never changes. This avoids constant cache-line writes on very hot objects, and it is essential for sharing objects between sub-interpreters and for the free-threaded build. That is why `sys.getrefcount(None)` returns an absurdly large constant.
:::

:::quiz single
When is an object with no reference cycles freed in CPython?
- [ ] At the next garbage-collection run
- [x] Immediately, when its reference count drops to zero
- [ ] When the program exits
- [ ] When memory runs low
> Refcounting frees acyclic garbage deterministically. The cyclic GC exists only for objects in reference cycles.
:::

## 17.3 Reference cycles and the cyclic garbage collector

```python
import gc

class Node:
    def __init__(self, name):
        self.name, self.other = name, None

gc.collect()
gc.disable()                       # pause automatic collection to watch what happens
a, b = Node("a"), Node("b")
a.other, b.other = b, a            # a cycle: a -> b -> a
del a, b                           # refcounts never reach 0: each node is still referenced by the other
print("unreachable objects found:", gc.collect())   # the cycle detector frees them
gc.enable()
```

**How the cycle detector works** (`Modules/gcmodule.c`, simplified):

1. Only **container** objects that can participate in cycles are tracked (lists, dicts, instances, …). Ints and strings are never tracked.
2. For each tracked object in the generation being collected, copy its refcount into `gc_refs`.
3. For every reference *between* objects of that set, decrement the target's `gc_refs`. Afterwards, `gc_refs > 0` means the object is referenced **from outside** the set: it is reachable.
4. Everything reachable from those externally referenced objects is alive. The rest is cyclic garbage: clear it (break the references) and free it.

**Generations.** Most objects die young, so newly created containers are scanned most often, and survivors are promoted to older, rarely scanned generations. Collection is triggered by **allocation counts**, not time or memory pressure:

```python
import gc
print("thresholds:", gc.get_threshold())     # (allocations before gen0 runs, gen0 runs before gen1, ...)
print("current counts:", gc.get_count())
print("generation stats:", [s["collections"] for s in gc.get_stats()])
```

The generational scheme was redesigned in recent CPython versions (3.14 introduced an incremental collector), so read `gc.get_stats()` instead of assuming three fixed generations.

:::tip GC tuning for performance-critical code
Allocation-heavy code that creates no cycles, such as building a large list of tuples, can spend noticeable time in gen-0 scans. You can wrap it in `gc.disable()` … `gc.enable()`, or call **`gc.freeze()`** after start-up to move all existing objects into a permanent generation that is never scanned. Instagram used `gc.freeze()` to keep pre-fork memory pages shared (copy-on-write) across worker processes.
:::

:::quiz multi
Which statements about CPython's cyclic GC are true?
- [x] It only tracks container objects that could form cycles
- [x] It finds garbage by subtracting internal references and keeping what is referenced from outside
- [ ] It is needed to free every object
- [x] It is triggered by counts of allocations minus deallocations
- [ ] It uses a tracing mark-and-sweep of the whole heap every second
> Most objects are freed by refcounting alone. The cycle detector runs incrementally, by generation.
:::

## 17.4 Finalizers, __del__ and weak references

`__del__` runs when an object is about to be destroyed. It is a **poor** tool for cleanup: the timing is undefined for cyclic garbage, exceptions inside it are only printed as warnings, and at interpreter shutdown globals may already be gone. Prefer **context managers** (Module 14) or **`weakref.finalize`**, which is reliable and runs at most once.

A **weak reference** refers to an object **without increasing its refcount**. When the object dies, the weak reference returns `None`. Use weak references for caches, observer lists and back-pointers (child → parent) that must not keep things alive.

```python
import weakref, gc

class Structure:
    def __init__(self, name): self.name = name

s = Structure("bulk Si")
r = weakref.ref(s)
print(r(), r() is s)
fin = weakref.finalize(s, print, "finalizer: Structure collected")
del s
gc.collect()
print("weakref now:", r())

cache = weakref.WeakValueDictionary()        # entries vanish when the values die
def load(name):
    obj = cache.get(name)
    if obj is None:
        obj = Structure(name)
        cache[name] = obj
        print("  (loaded", name + ")")
    return obj

a = load("Fe bcc"); b = load("Fe bcc")       # second call is a cache hit
print(a is b, len(cache))
del a, b
gc.collect()
print("after release:", len(cache))
```

:::quiz single
Why use `WeakValueDictionary` for an object cache instead of a normal dict?
- [ ] It is faster
- [x] The cache doesn't keep objects alive: when nothing else uses an object, it is freed and its entry disappears automatically
- [ ] It can store unhashable values
- [ ] It persists to disk
> A normal dict cache holds strong references forever, which is a classic memory leak.
:::

:::quiz multi
Which objects can be weakly referenced directly?
- [x] Instances of ordinary user-defined classes
- [x] Functions
- [ ] `int` and `tuple` objects
- [ ] Instances of a class with `__slots__` that does not include `"__weakref__"`
> Built-in ints, tuples, lists and dicts don't support weak references (subclasses can). Slotted classes need an explicit `__weakref__` slot.
:::

## 17.5 `__slots__`: shrinking millions of objects

By default, each instance has a `__dict__`, a hash table that costs about 100+ bytes even for a few attributes. `__slots__` replaces it with fixed **descriptor slots** stored inline in the object, like a C struct.

```python
import sys, tracemalloc

class PDict:
    def __init__(self, x, y, z): self.x, self.y, self.z = x, y, z

class PSlots:
    __slots__ = ("x", "y", "z")
    def __init__(self, x, y, z): self.x, self.y, self.z = x, y, z

def measure(cls, n=100_000):
    tracemalloc.start()
    objs = [cls(i, i, i) for i in range(n)]
    size, peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    return size / n

for cls in (PDict, PSlots):
    print(f"{cls.__name__:6}: {measure(cls):6.1f} bytes per object (incl. list slot)")
p = PSlots(1, 2, 3)
try:
    p.w = 4
except AttributeError as e:
    print("AttributeError:", e)
```

Trade-offs: no dynamic attributes, no `__dict__` (unless listed), no weak references (unless `"__weakref__"` is in the slots), and each class in a hierarchy must declare its own slots to keep the saving. `@dataclass(slots=True)` generates slots for you.

:::quiz single
What is the main benefit of `__slots__`?
- [ ] It makes attributes private
- [x] It removes the per-instance `__dict__`, cutting memory and making attribute access slightly faster
- [ ] It allows unlimited attributes
- [ ] It enables multiple inheritance
> Slots store the attributes at fixed offsets, like a C struct, through descriptors on the class.
:::

## 17.6 The allocator: pymalloc, arenas, pools and free lists

Calling the system `malloc` for every tiny object would be slow and fragmenting. CPython's **pymalloc** handles requests of **≤ 512 bytes**. Larger requests go to the system malloc.

```text
 Arena (1 MiB since Python 3.10; 256 KiB before), obtained with mmap
 ├── Pool (16 KiB since 3.10; 4 KiB before), serving ONE size class
 │     ├── block ─ block ─ block ...   (all 32 bytes, for example)
 ├── Pool (size class 48)
 └── ...
 Size classes: multiples of 16 bytes (8 on some builds): 16, 32, 48, ..., 512
```

- An allocation rounds the request up to its size class and takes a free block from a pool of that class. That is O(1), with no system call.
- Freeing returns the block to its pool's free list.
- An **arena is returned to the OS only when every block in it is free**. One surviving object pins its whole arena.

**Free lists.** Several types keep recently freed objects for reuse, such as floats and tuples of small sizes. That makes "create–destroy–create" cycles very cheap.

```python
x = 1.5 * 2
addr = id(x)
del x
y = 2.5 * 3          # likely reuses the same freed float memory
print(id(y) == addr)
```

**Why doesn't my process shrink after I delete a big list?** Because of (1) fragmentation: a few live objects scattered across many arenas keep them all allocated; (2) the free lists keep memory for reuse; and (3) the system `malloc` may not return memory to the kernel either. The memory *is* reused by later Python allocations. To truly release it, process big batches in a **subprocess** that exits, or use NumPy arrays, whose single large buffers go straight to `malloc`/`mmap` and are returned on free.

```python norun
# Inspect allocator internals (prints a long report to stderr):
import sys
sys._debugmallocstats()
# Environment variable to bypass pymalloc (for valgrind/ASan debugging):
#   PYTHONMALLOC=malloc python script.py
```

:::quiz single
Which allocation requests does pymalloc handle?
- [x] Requests of 512 bytes or less
- [ ] All requests
- [ ] Only requests above 1 MiB
- [ ] Only NumPy arrays
> Small objects dominate Python programs. Large buffers, such as big lists' pointer arrays or NumPy data, go to the system allocator.
:::

:::quiz multi
Why might the resident memory of a Python process stay high after `del big_list`?
- [x] Surviving objects scattered across arenas prevent those arenas from being released
- [x] Freed blocks are kept by pymalloc and free lists for reuse
- [ ] `del` never frees anything
- [x] The C library allocator may keep freed memory instead of returning it to the OS
> The memory is reusable by Python. It just isn't handed back to the operating system.
:::

## 17.7 Measuring memory with tracemalloc

`tracemalloc` records the **Python source line** that allocated each block. Compare two snapshots to find what grew:

```python
import tracemalloc

def build_index(n):
    return {f"key{i}": [i] * 10 for i in range(n)}

tracemalloc.start(10)                         # keep 10 frames of traceback per allocation
snap1 = tracemalloc.take_snapshot()
index = build_index(20_000)
junk = [str(i) * 5 for i in range(50_000)]
snap2 = tracemalloc.take_snapshot()
for stat in snap2.compare_to(snap1, "lineno")[:4]:
    print(stat)
cur, peak = tracemalloc.get_traced_memory()
print(f"current {cur/1e6:.1f} MB, peak {peak/1e6:.1f} MB")
tracemalloc.stop()
```

Other tools: `resource.getrusage(...).ru_maxrss` (the peak RSS of the process), `psutil.Process().memory_info()`, `memray` (a native-aware profiler with flame graphs), `objgraph` (drawing reference graphs), and `gc.get_referrers(obj)` ("who keeps this alive?").

:::quiz single
`snapshot2.compare_to(snapshot1, "lineno")` tells you…
- [ ] The CPU time per line
- [x] Which source lines allocated memory that is still alive, and how much it grew between the snapshots
- [ ] The number of garbage collections
- [ ] The refcount of every object
> This is the standard way to localise leaks: take snapshots before and after a suspicious operation, repeated several times.
:::

## 17.8 A catalogue of real memory leaks

| Leak | Why it leaks | Fix |
|---|---|---|
| Unbounded cache: dict, `@cache`, `lru_cache(maxsize=None)` | entries are never evicted | bound it (`maxsize=`), use `WeakValueDictionary`, or add TTLs |
| `@lru_cache` on a method | `self` is part of the key, so every instance stays alive | `functools.cached_property`, or a per-instance cache |
| Accumulating results "for debugging" | e.g. `history.append(state)` each step | keep summaries, ring buffers (`deque(maxlen=)`), or stream to disk |
| Closures capturing big objects | an inner function keeps the whole enclosing scope's variable alive | capture only what you need, or `del` it before returning the closure |
| Stored exceptions and tracebacks | a traceback references every frame, with all their locals | don't store `sys.exc_info()`; keep `str(e)` |
| Observer/callback lists | a subject strongly references every listener | `weakref.WeakSet`, `weakref.WeakMethod` |
| Global registries | class-level lists of all instances | weak collections |
| C extensions / ctypes | memory outside Python's view | `tracemalloc` won't see it; check the RSS, use `memray --native` |

Python itself helps with one of these: **the `as` target of an `except` clause is deleted at the end of the block**. Otherwise, the traceback would create a frame → exception → traceback → frame cycle that keeps every local variable alive:

```python
try:
    1 / 0
except ZeroDivisionError as err:
    message = str(err)
print(message)
try:
    err
except NameError:
    print("`err` was deleted automatically at the end of the except block")
```

:::quiz multi
Which patterns can leak memory in a long-running Python process?
- [x] `@functools.cache` on a function called with ever-new arguments
- [x] Appending every intermediate state to a module-level list
- [x] Keeping strong references to callbacks in a global registry
- [ ] Using local variables inside a function that returns normally
> Locals die with the frame when the function returns (unless captured by closures, generators or tracebacks).
:::

## Practice exercises (auto-graded)

Write the code in the editor and press **▶ Run tests**. The tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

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

## Module project: a memory-diet for a particle simulation

**Goal.** A naive simulation stores 200 000 particles as instances with a `__dict__` and a history list of every step's positions. Measure it with `tracemalloc`, then apply three optimisations and measure each:

1. `__slots__`,
2. a structure-of-arrays layout (`array('d')` per coordinate) instead of an array of objects,
3. replace the full history with a bounded ring buffer of the last 5 states plus streaming statistics (Module 12).

Report the bytes per particle at each stage.

:::answer Full solution with explanation
```python
import tracemalloc, random
from array import array
from collections import deque

N, STEPS = 200_000, 5

class ParticleDict:
    def __init__(self, x, y, z):
        self.x, self.y, self.z = x, y, z

class ParticleSlots:
    __slots__ = ("x", "y", "z")
    def __init__(self, x, y, z):
        self.x, self.y, self.z = x, y, z

def run_objects(cls, keep_history):
    rng = random.Random(0)
    parts = [cls(rng.random(), rng.random(), rng.random()) for _ in range(N)]
    history = []
    for _ in range(STEPS):
        for p in parts:
            p.x += 0.01
        if keep_history:
            history.append([(p.x, p.y, p.z) for p in parts])
    return parts, history

def run_soa(keep):
    rng = random.Random(0)
    xs = array("d", (rng.random() for _ in range(N)))
    ys = array("d", (rng.random() for _ in range(N)))
    zs = array("d", (rng.random() for _ in range(N)))
    recent = deque(maxlen=keep)
    mean_x = 0.0
    for step in range(STEPS):
        for i in range(N):
            xs[i] += 0.01
        recent.append(array("d", xs[:100]))
        mean_x = sum(xs) / N
    return (xs, ys, zs), recent, mean_x

def measure(label, fn, *args):
    tracemalloc.start()
    result = fn(*args)
    current, peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()
    print(f"{label:38} live {current / N:7.1f} B/particle   peak {peak / N:7.1f} B/particle")
    return result

measure("1. objects + __dict__ + full history", run_objects, ParticleDict, True)
measure("2. objects + __slots__ + full history", run_objects, ParticleSlots, True)
measure("3. __slots__, no history", run_objects, ParticleSlots, False)
measure("4. struct-of-arrays + ring buffer", run_soa, 5)
```

- **L5** The problem size. The pure-Python loops keep it at a few seconds.
- **L7–L14** The same particle as an ordinary class (with a per-instance `__dict__`) and as a slotted class.
- **L16–L25** The naive simulation: a list of particle objects. With history enabled, each step **copies every position** into new tuples. That is 5 × N tuples of 3 floats, often the dominant cost, and very common in real research code.
- **L20** Note that `p.x += 0.01` creates a **new float object** each time: floats are immutable (Module 5).
- **L27–L39** Structure-of-arrays: three packed `array('d')` buffers, 8 bytes per coordinate with no object headers, so 24 bytes per particle. The "history" is now a bounded deque of the last 5 small snapshots, plus a streaming statistic (`mean_x`) instead of stored states.
- **L34–L35** In-place updates write raw doubles into the buffer. No new objects are created per element (values are boxed only temporarily, for the addition).
- **L41–L47** `tracemalloc` measures the Python allocations made during each run. *current* is what is still alive when the function returns; *peak* is the high-water mark.
- **L49–L52** Typical output: stage 1 is around 600 bytes per particle (instances, dicts, float objects, history tuples). `__slots__` saves 40–100 B depending on the version: 3.11+ already stores instance attributes compactly, so the saving is smaller than it used to be. Dropping the history removes the largest block (about 450 B). SoA brings the live memory down to about **25 B per particle**, a ~25× reduction. In real code, use NumPy, which gives the same SoA layout plus vectorised loops that are about 100× faster (Module 21).
:::

## Challenge problems

**Challenge 1: Who is keeping it alive?** A `Simulation` object should be freed, but it isn't. Use `gc.get_referrers` to find the culprit in this code, and fix it with a weak reference.

```python
class Simulation:
    registry = []
    def __init__(self):
        Simulation.registry.append(self.on_step)   # register a bound-method callback
    def on_step(self): pass
```

:::answer Solution
```python
import gc, weakref

class Simulation:
    registry = []
    def __init__(self):
        Simulation.registry.append(self.on_step)
    def on_step(self):
        pass

sim = Simulation()
r = weakref.ref(sim)
del sim
gc.collect()
print("still alive?", r() is not None)
for ref in gc.get_referrers(r()):
    if hasattr(ref, "__self__"):
        print("held by bound method:", ref, "-> stored in Simulation.registry:", ref in Simulation.registry)

class FixedSimulation:
    registry = []
    def __init__(self):
        FixedSimulation.registry.append(weakref.WeakMethod(self.on_step))
    def on_step(self):
        return "stepping"

fs = FixedSimulation()
print(FixedSimulation.registry[0]()())
r2 = weakref.ref(fs)
del fs
gc.collect()
print("fixed version freed?", r2() is None, "| dead callback returns:", FixedSimulation.registry[0]())
```
- **L6** `self.on_step` creates a **bound method** object that holds a strong reference to `self` in its `__self__`. Storing it in a class-level list keeps every Simulation alive forever.
- **L11–L14** A weak reference lets us observe the object without keeping it alive. After `del` and a GC run it is *still alive*: a leak.
- **L15–L17** `gc.get_referrers` lists the objects that refer to the simulation. The bound method is one of them, and it lives in the registry.
- **L22** **Fix:** `weakref.WeakMethod` stores weak references to both the instance and the function. Calling it returns the live bound method, or `None` once the instance has died.
- **L27** Dereference, then call: `registry[0]()` gives the bound method, and the trailing `()` invokes it.
- **L28–L31** The fixed instance is freed, and the dead callback returns `None`, so the subject should prune those entries.
:::

**Challenge 2: Refcount trace.** Predict `sys.getrefcount(x) - 1` at each print, then verify. Explain each change.

```python
import sys
x = object()
print(sys.getrefcount(x) - 1)
lst = [x, x]
print(sys.getrefcount(x) - 1)
d = {"k": x}
f = lambda: x
print(sys.getrefcount(x) - 1)
del lst
print(sys.getrefcount(x) - 1)
```

:::answer Solution
```python
import sys
x = object()
print(sys.getrefcount(x) - 1)
lst = [x, x]
print(sys.getrefcount(x) - 1)
d = {"k": x}
f = lambda: x
print(sys.getrefcount(x) - 1)
del lst
print(sys.getrefcount(x) - 1)
```
- **L2–L3** Only the global name `x` refers to the object, so the count is **1**. `getrefcount` itself adds a temporary reference for its argument, which is why we subtract 1.
- **L4–L5** Two list slots add 2, giving **3**.
- **L6** The dict value adds 1.
- **L7** The lambda does **not** add a reference: `x` is a *global* here, looked up by name when the lambda is called, not captured in a closure cell. So L8 prints **4**.
- **L9–L10** Deleting the list frees it, which decrements the object twice, giving **2** (the name `x` and the dict value).
:::

**Challenge 3: Generators and frames.** Show that an un-exhausted generator keeps its frame's locals alive (for example, a 50 MB list), and that `close()` or exhausting it frees them. Measure with tracemalloc.

:::answer Solution
```python
import tracemalloc

def big_gen():
    data = [0.0] * 6_000_000
    yield len(data)
    yield sum(data)

tracemalloc.start()
g = big_gen()
print("first value:", next(g))
print(f"suspended generator holds {tracemalloc.get_traced_memory()[0] / 1e6:.0f} MB")
g.close()
print(f"after close():            {tracemalloc.get_traced_memory()[0] / 1e6:.0f} MB")
tracemalloc.stop()
```
- **L4** A local list of 6 million pointers to the single cached `0.0` float, so its size is about 48 MB of pointer storage.
- **L9–L11** After the first `next`, the generator is **suspended at the yield**. Its frame, including `data`, stays alive as long as the generator object exists, even if you never resume it.
- **L12–L13** `close()` raises `GeneratorExit` inside the frame, which finishes it. The frame's locals are released, so the memory drops to nearly 0.
- **Lesson:** forgotten, half-consumed generators (for example, `next(gen)` to peek at the first item) can pin large data. Exhaust them, close them, or let them go out of scope.
:::
