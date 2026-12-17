---
title: Names, Objects and the Memory Model
part: Part II · Core Data Structures & Memory (Intermediate)
focus: ★★★ Core focus
time: 8 h
summary: The single most important mental model in Python. Names are references to objects; identity vs equality; mutability; aliasing; how arguments are passed; shallow vs deep copy; the += puzzle; interning and caches; a first look at reference counting.
---

If you remember one module from this course, make it this one. Almost every "weird" Python behaviour comes from one fact: **Python variables are names bound to objects, not boxes that contain values.** Use the **🧠 Visualize memory** button on every example here and watch the arrows.

## 5.1 Names, objects and binding

Every object has three things:

1. an **identity**: a unique, constant integer, `id(obj)`, which in CPython is its memory address;
2. a **type**: `type(obj)`, also constant;
3. a **value**: which may or may not change, depending on whether the type is mutable.

A **name** (a variable) is just a label in a namespace (a dict-like table) that **refers** to an object. Assignment `x = expr` never copies anything. It evaluates `expr` to an object and **binds** the name `x` to that object.

```python viz
a = [1, 2, 3]
b = a          # bind b to the SAME object; no copy
b.append(4)
print(a)       # [1, 2, 3, 4]: there is only one list
print(id(a) == id(b), a is b)
```

Rebinding a name never affects the object or other names:

```python viz
a = [1, 2, 3]
b = a
b = [9, 9]     # b now refers to a NEW list; a is untouched
print(a, b)
```

:::note Mental model: labels, not boxes
In C, `int x = 5;` reserves a box named x and puts 5 in it. In Python, `x = 5` takes the label "x" and ties it to an int object 5 that lives elsewhere. Two labels can be tied to one object. An object with no labels or references left can be reclaimed.
:::

:::quiz single
After `a = [1]; b = a; a = a + [2]`, what is `b`?
- [x] `[1]`
- [ ] `[1, 2]`
- [ ] `[2]`
- [ ] NameError
> `a + [2]` builds a **new** list and rebinds `a` to it. `b` still refers to the original `[1]`. (Compare `a += [2]` in §5.5, which mutates in place!)
:::

:::quiz multi
Which statements about `id()` are true in CPython?
- [x] `id(x)` is constant for the lifetime of the object
- [x] Two objects that exist at the same time never share an id
- [ ] Two objects with equal values always have the same id
- [x] An id can be reused after the object is destroyed
> The id is the object's address. A new object may later be allocated at a freed address, so ids are unique only among *simultaneously alive* objects.
:::

## 5.2 Identity (`is`) versus equality (`==`)

- `a is b` asks: **are these the same object?** It compares ids, cannot be overridden, and is O(1).
- `a == b` asks: **do these have equal values?** It calls `a.__eq__(b)`, which each type defines (Module 13).

```python
x = [1, 2, 3]
y = [1, 2, 3]
print(x == y, x is y)   # equal values, different objects
z = x
print(x == z, x is z)   # same object
```

**Use `is` only for singletons**: `None`, `True`, `False`, `Ellipsis` and your own sentinel objects. Use `==` for everything else.

```python
_MISSING = object()            # a unique sentinel: no other object is it
def get(d, key, default=_MISSING):
    if key in d:
        return d[key]
    if default is _MISSING:    # distinguishes "no default" from default=None
        raise KeyError(key)
    return default

print(get({"a": 1}, "b", None))
```

:::deep Containers check identity first
`x in container`, `list.index`, `list.count` and `==` between containers use `PyObject_RichCompare` with an **identity shortcut**: if two elements *are* the same object, they count as equal without calling `__eq__`. That is why `nan = float("nan"); nan in [nan]` is `True` even though `nan == nan` is `False`.
:::

```python
nan = float("nan")
print(nan == nan, nan in [nan], [nan] == [nan], [float("nan")] == [float("nan")])
```

:::quiz single
Which comparison is the idiomatic way to test whether `result` is None?
- [ ] `result == None`
- [x] `result is None`
- [ ] `not result`
- [ ] `type(result) == None`
> `None` is a singleton, so identity is exact and fast. `== None` can be fooled by a custom `__eq__`, and `not result` is also True for 0, `""` and `[]`.
:::

:::quiz multi
Given `a = [1, 2]; b = [1, 2]; c = a`, which are `True`?
- [x] `a == b`
- [ ] `a is b`
- [x] `a is c`
- [x] `a == c`
> `a` and `b` are distinct but equal lists. `c` is another name for `a`'s object.
:::

## 5.3 Mutable and immutable types

| Immutable (value can never change) | Mutable (can change in place) |
|---|---|
| `int`, `float`, `complex`, `bool`, `str`, `bytes`, `tuple`, `frozenset`, `range`, `None` | `list`, `dict`, `set`, `bytearray`, most user-defined class instances |

"Changing" an immutable object always produces a **new** object:

```python viz
s = "hello"
t = s
s = s + " world"      # new str object; t still refers to the old one
n = 10
m = n
n += 1                # ints are immutable: n is rebound to a new int 11
print(t, s, m, n)
```

:::warn An immutable container can hold mutable objects
A tuple's **references** can't change, but the objects they refer to can:
```python
t = ([1, 2], "x")
t[0].append(3)        # allowed: we mutate the list, not the tuple
print(t)
```
So "immutable" means "the container's own slots never change". It is *not* "deeply frozen". This is why such a tuple is **not hashable** (Module 8).
:::

:::quiz multi
Which types are immutable?
- [x] `tuple`
- [x] `frozenset`
- [ ] `bytearray`
- [x] `str`
- [ ] `dict`
> `bytearray` is the mutable twin of `bytes`. `frozenset` is the immutable twin of `set`.
:::

## 5.4 How arguments are passed: call by sharing

Python is neither "call by value" nor "call by reference" in the C++ sense. It is **call by object reference** (also called *call by sharing*): the parameter becomes **a new name bound to the same object** the caller passed.

- If the function **mutates** that object, the caller sees the change.
- If the function **rebinds** its parameter, the caller is unaffected.

```python viz
def mutate(lst):
    lst.append(99)        # changes the shared object

def rebind(lst):
    lst = [0, 0]          # only the local name moves

data = [1, 2]
mutate(data)
rebind(data)
print(data)               # [1, 2, 99]
```

**Design rule:** a function should either mutate its argument and return `None` (like `list.sort()`), or leave it alone and return a new object (like `sorted()`). Doing both confuses callers.

:::quiz single
What is printed?
```python norun
def f(n, items):
    n += 1
    items += [n]

x, ys = 1, [1]
f(x, ys)
print(x, ys)
```
- [ ] `2 [1, 2]`
- [x] `1 [1, 2]`
- [ ] `1 [1]`
- [ ] `2 [1]`
> `n += 1` rebinds the local `n` to a new int, so the caller's `x` is unchanged. `items += [n]` **mutates** the shared list in place (lists implement `+=` as `extend`, §5.5).
:::

## 5.5 Augmented assignment and the famous tuple puzzle

`x += y` is **not** just shorthand for `x = x + y`. Python first tries the in-place method `x.__iadd__(y)`:

- **Mutable** types (list, set, dict `|=`, bytearray) implement `__iadd__` by **modifying the object** and returning it. Every alias sees the change.
- **Immutable** types have no `__iadd__`, so Python falls back to `x = x + y`, which makes a **new** object.

```python viz
a = [1]
b = a
a += [2]       # in place: b sees it
c = (1,)
d = c
c += (2,)      # new tuple: d unchanged
print(a, b, c, d)
```

Now the puzzle. What does this do?

```python error
t = ([1, 2], 3)
t[0] += [4]
```

```python
t = ([1, 2], 3)
try:
    t[0] += [4]
except TypeError as e:
    print("TypeError:", e)
print(t)   # ([1, 2, 4], 3): it raised AND it mutated!
```

The explanation is in the bytecode. `t[0] += [4]` compiles to (1) load `t[0]`, (2) call `__iadd__` on that list, **which mutates it** and succeeds, then (3) store the result back into `t[0]`. Step 3 is a tuple item assignment, which fails. The mutation has already happened.

```python
import dis
dis.dis("t[0] += [4]")
```

:::quiz single
After `a = [1, 2]; b = a; a = a + [3]`, what are `a` and `b`?
- [x] `a = [1, 2, 3]`, `b = [1, 2]`
- [ ] Both `[1, 2, 3]`
- [ ] Both `[1, 2]`
- [ ] `a = [1, 2]`, `b = [1, 2, 3]`
> `a + [3]` creates a new list and rebinds `a`. With `a += [3]`, both names would see `[1, 2, 3]`.
:::

:::quiz multi
Which statements about `t = ([1], 2); t[0] += [5]` are true?
- [x] It raises `TypeError`
- [x] Afterwards `t[0]` is `[1, 5]`
- [ ] Afterwards `t` is unchanged
- [ ] It succeeds silently
> The list's `__iadd__` mutates it, and then storing back into the tuple raises. The effect is visible after the exception. The lesson: never apply augmented assignment to mutable elements of a tuple. Call `t[0].extend([5])` instead.
:::

## 5.6 Copying: shallow vs deep

| Operation | What you get |
|---|---|
| `b = a` | the same object (an alias) |
| `a[:]`, `list(a)`, `a.copy()`, `copy.copy(a)` | **shallow copy**: a new outer container whose elements are the **same** inner objects |
| `copy.deepcopy(a)` | **deep copy**: recursively new containers all the way down |

```python viz
import copy
grid = [[1, 2], [3, 4]]
shallow = grid.copy()
deep = copy.deepcopy(grid)
grid[0][0] = 99         # mutate an inner list
grid.append([5, 6])     # mutate the outer list
print(shallow)          # sees 99 (shared inner list), not [5, 6]
print(deep)             # completely independent
```

:::deep How deepcopy handles cycles and sharing
`deepcopy` keeps a `memo` dict mapping `id(original) → copy`. If an object appears twice, or refers to itself, the copy reproduces the same sharing and the same cycle instead of recursing forever. Classes can customise the behaviour with `__copy__` and `__deepcopy__`.
:::

```python
import copy
a = [1]
pair = [a, a]          # the same inner list twice
pair2 = copy.deepcopy(pair)
print(pair2[0] is pair2[1])    # True: sharing preserved
loop = []
loop.append(loop)               # a list that contains itself
print(loop, copy.deepcopy(loop)[0][0] is not loop)
```

**The list-multiplication trap.** `*` on a list copies **references**:

```python viz
bad = [[0] * 3] * 3      # three references to ONE row
bad[0][0] = 1
good = [[0] * 3 for _ in range(3)]   # three distinct rows
good[0][0] = 1
print(bad)
print(good)
```

`[0] * 3` is fine because ints are immutable, so sharing them is harmless. Sharing a mutable row is the bug.

:::quiz single
`m = [[0] * 2] * 2; m[1][1] = 7`. What is `m`?
- [ ] `[[0, 0], [0, 7]]`
- [x] `[[0, 7], [0, 7]]`
- [ ] `[[7, 7], [7, 7]]`
- [ ] IndexError
> Both rows are the same list object, so the change appears in "both". Build grids with a comprehension.
:::

:::quiz multi
Given `import copy; a = [[1], [2]]`, which create an object where `x[0] is a[0]` is `True`?
- [x] `x = a[:]`
- [x] `x = list(a)`
- [x] `x = copy.copy(a)`
- [ ] `x = copy.deepcopy(a)`
- [x] `x = a`
> Every shallow copy (and the alias itself) shares the inner lists. Only `deepcopy` makes new inner objects.
:::

## 5.7 Interning, the small-int cache and why `is` "sometimes works"

CPython **pre-allocates** the integers from −5 to 256 and reuses them. It also **interns** some strings: identifier-like literals, and anything you pass to `sys.intern`. So `is` *seems* to work for small values:

```python
a = 256
b = 256
print(a is b)                         # True: cached singleton
a = int("257")
b = int("257")
print(a is b)                         # False: two separate objects
s1 = "hello_world"
s2 = "hello_world"
print(s1 is s2)                       # often True: compile-time constant, interned
s3 = "".join(["hello", "_world"])
print(s1 == s3, s1 is s3)             # equal, but a different object built at run time
import sys
print(sys.intern(s3) is s1)           # intern() returns the canonical copy
```

:::warn Never use `is` to compare numbers or strings
These caches are **implementation details**. They differ between CPython versions, PyPy, the REPL and scripts (the compiler folds constants within one code object). Python 3.8+ even emits `SyntaxWarning: "is" with a literal`. Use `==`.
:::

**Why intern at all?** Attribute names, dict keys and identifiers are compared constantly. If two strings are the same object, comparing them is a single pointer check. `sys.intern` is also a real memory optimisation when you load millions of repeated strings, such as element symbols in a large structure file.

:::quiz single
Why can `x = 1000; y = 1000; x is y` print different results in different contexts?
- [x] Whether the two 1000s are the same object depends on compiler constant-folding and caching, which are implementation details
- [ ] Python randomly decides whether ints are equal
- [ ] `is` compares values for numbers above 256
- [ ] Because 1000 is not a valid int literal
> Within one compiled code block, equal constants may be merged into one object. Across separate REPL lines they are not. Only the range −5..256 is reliably cached in CPython.
:::

## 5.8 First look at reference counting and object lifetime

Every CPython object stores a **reference count**: the number of references to it (from names, containers, frames and so on). When it drops to **zero**, the object is destroyed **immediately**. `del name` removes a *name*; it does not directly destroy an object.

```python
import sys
x = []
print(sys.getrefcount(x))   # at least 2: `x` plus the temporary argument reference
y = x
lst = [x, x]
print(sys.getrefcount(x))   # +1 for y, +2 for the list slots
del y
lst.clear()
print(sys.getrefcount(x))
```

```python
class Noisy:
    def __init__(self, name):
        self.name = name
    def __del__(self):
        print(f"{self.name} destroyed")

a = Noisy("A")
b = a
del a
print("after del a: still alive via b")
b = None
print("after b = None")
```

Reference counting cannot free **cycles** (A refers to B, and B refers to A). CPython's cyclic garbage collector handles those. Module 17 dissects both mechanisms, along with memory leaks, `weakref`, arenas and `tracemalloc`.

:::quiz single
What does `del x` do?
- [ ] Immediately frees the object `x` refers to
- [x] Removes the name `x`; the object is freed only if no other references remain
- [ ] Sets `x` to None
- [ ] Marks the object for the next garbage-collection cycle
> `del` unbinds a name (or a container slot). Destruction happens when the reference count reaches zero, possibly immediately, possibly never if the object is still referenced elsewhere.
:::

:::quiz multi
Which of these increase the reference count of the object `obj`?
- [x] `alias = obj`
- [x] `container.append(obj)`
- [x] Passing `obj` as an argument to a function (during the call)
- [ ] `copy.deepcopy(obj)`
> A deep copy creates *new* objects that refer to new things. The original gains no references from the copy (only temporarily from the call argument itself).
:::

## Practice exercises (auto-graded)

Write the code in the editor and press **▶ Run tests**. The tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

:::exercise Independent grid
`make_grid(rows, cols, fill)` must return a list of lists in which **no two rows are the same object**. The tests check identity, not just values.
```python starter
def make_grid(rows, cols, fill=0):
    return [[fill] * cols] * rows
```
```python solution
def make_grid(rows, cols, fill=0):
    return [[fill] * cols for _ in range(rows)]
```
```python tests
g = make_grid(3, 4)
assert g == [[0] * 4] * 3
assert len({id(r) for r in g}) == 3, "rows must be distinct objects"
g[0][0] = 9
assert g[1][0] == 0, "changing one row must not change another"
```
:::

:::exercise Who is aliased?
Write `aliases(names)`, where `names` is a dict mapping a variable name to an object. Return a sorted list of sorted tuples of the names that refer to the **same object** (only groups of 2 or more). Use identity, not equality.
```python starter
def aliases(names):
    return []
```
```python solution
def aliases(names):
    groups = {}
    for name, obj in names.items():
        groups.setdefault(id(obj), []).append(name)
    return sorted(tuple(sorted(g)) for g in groups.values() if len(g) > 1)
```
```python tests
a = [1]; b = a; c = [1]; d = c; e = {}
assert aliases({"a": a, "b": b, "c": c, "d": d, "e": e}) == [("a", "b"), ("c", "d")]
assert aliases({"x": [1], "y": [1]}) == [], "equal but distinct objects are not aliases"
s = "shared"
assert aliases({"p": s, "q": s, "r": s}) == [("p", "q", "r")]
```
:::

## Module project: write `deep_equal` and `my_deepcopy`

**Goal.** Without using the `copy` module:

1. `my_deepcopy(obj)` handles `list`, `dict`, `tuple`, `set` and immutable scalars. It must **preserve shared references and cycles** (use a memo dict keyed by `id`).
2. `share_report(obj)` lists every mutable object that is reachable through more than one path, i.e. the aliasing bugs waiting to happen.

Test it on `a = [1]; data = {"x": a, "y": [a, (a,)]}; data["self"] = data`.

:::answer Full solution with explanation
```python
def my_deepcopy(obj, memo=None):
    if memo is None:
        memo = {}
    oid = id(obj)
    if oid in memo:
        return memo[oid]
    if isinstance(obj, list):
        new = []
        memo[oid] = new
        new.extend(my_deepcopy(x, memo) for x in obj)
    elif isinstance(obj, dict):
        new = {}
        memo[oid] = new
        for k, v in obj.items():
            new[my_deepcopy(k, memo)] = my_deepcopy(v, memo)
    elif isinstance(obj, set):
        new = set()
        memo[oid] = new
        new.update(my_deepcopy(x, memo) for x in obj)
    elif isinstance(obj, tuple):
        items = [my_deepcopy(x, memo) for x in obj]
        if oid in memo:
            return memo[oid]
        new = tuple(items)
        memo[oid] = new
    else:
        new = obj
    return new

def share_report(obj, path="root", seen=None):
    if seen is None:
        seen = {}
    if not isinstance(obj, (list, dict, set, tuple)):
        return seen
    seen.setdefault(id(obj), []).append(path)
    if len(seen[id(obj)]) > 1:
        return seen
    items = obj.items() if isinstance(obj, dict) else enumerate(obj)
    for k, v in items:
        share_report(v, f"{path}[{k!r}]", seen)
    return seen

a = [1]
data = {"x": a, "y": [a, (a,)]}
data["self"] = data
c = my_deepcopy(data)
print(c["x"] is c["y"][0] is c["y"][1][0], c["x"] is not a, c["self"] is c)
for paths in share_report(data).values():
    if len(paths) > 1:
        print("shared:", paths)
```

- **L2–L3** Create the memo lazily. **Never** write `memo={}` as a default (§4.3)!
- **L4–L6** If we have already copied this object, return the existing copy. This keeps sharing intact and stops infinite recursion on cycles.
- **L7–L10** For a list: create the empty copy, **register it in the memo before recursing**, then fill it. Registering first is what makes cycles work: a child that points back finds the half-built copy.
- **L11–L15** Dicts are handled the same way. Keys are hashable and usually immutable, but we copy them through the same function for uniformity.
- **L16–L19** Sets work like lists.
- **L20–L25** Tuples are immutable, so we cannot create one first and fill it later. We copy the children first. If a child cycle created this tuple's copy in the meantime, we reuse it (L22–L23). Otherwise we build and register it.
- **L26–L27** Immutable scalars (int, str, None…) can be shared safely. "Copying" them returns the same object, exactly as `copy.deepcopy` does.
- **L30–L41** `share_report` walks the object graph, recording every path at which each container is found (`setdefault` creates the list on the first visit).
- **L35–L37** Record the path. If we have been here before, stop descending (this also handles cycles).
- **L38–L40** Dicts are walked by key, sequences and sets by position. `!r` shows string keys with quotes.
- **L47** Prints `True True True`: the three references to `a` still point to *one* new list, the copy is independent, and the cycle is reproduced.
- **L48–L50** The report shows that `a` is reachable via `root['x']`, `root['y'][0]` and `root['y'][1][0]`, and that `data` is reachable through itself.
:::

## Challenge problems

**Challenge 1: Predict, then visualize.** Work out the final values of `a`, `b` and `c` by hand, then check with the visualizer.

```python viz
a = [1, 2, 3]
b = a
c = a[:]
a[0] = 100
b += [4]
c = c + [5]
a = [7]
print(a, b, c)
```

:::answer Solution, line by line
```python
a = [1, 2, 3]
b = a
c = a[:]
a[0] = 100
b += [4]
c = c + [5]
a = [7]
print(a, b, c)
```
- **L1** List object **L₁** = [1,2,3]; `a → L₁`.
- **L2** `b → L₁` (alias).
- **L3** Slicing builds a new list **L₂** = [1,2,3]; `c → L₂`.
- **L4** Item assignment mutates L₁, which becomes [100,2,3]. Both `a` and `b` see it; `c` doesn't.
- **L5** `+=` on a list calls `extend` **in place**, so L₁ = [100,2,3,4].
- **L6** `c + [5]` creates a third list **L₃** = [1,2,3,5] and rebinds `c`. L₂ is now unreferenced and freed at once.
- **L7** `a` is rebound to a new list [7]. L₁ survives because `b` still refers to it.
- **L8** Prints `[7] [100, 2, 3, 4] [1, 2, 3, 5]`.
:::

**Challenge 2: Immutable but not frozen.** Write `is_deeply_immutable(obj)` that returns True only if obj and everything reachable from it is immutable (int, float, complex, bool, str, bytes, None, or tuples/frozensets of such). Explain how this relates to hashability.

:::answer Solution
```python
SCALARS = (int, float, complex, bool, str, bytes, type(None))

def is_deeply_immutable(obj):
    if isinstance(obj, SCALARS):
        return True
    if isinstance(obj, (tuple, frozenset)):
        return all(is_deeply_immutable(x) for x in obj)
    return False

for obj in [(1, "a"), (1, [2]), frozenset({(1, 2)}), ([],), "text"]:
    try:
        hash(obj)
        hashable = True
    except TypeError:
        hashable = False
    print(repr(obj).ljust(22), is_deeply_immutable(obj), hashable)
```
- **L1** The atomic immutable types. `bool` is included for clarity, even though it is a subclass of int.
- **L4–L5** Scalars are immutable by definition.
- **L6–L7** A tuple or frozenset is deeply immutable only if **all** its elements are. `all` short-circuits on the first failure.
- **L8** Anything else (list, dict, set, or an arbitrary object) is treated as mutable. That is conservative and safe.
- **L11–L15** `hash()` of a tuple hashes each element, so it fails exactly when some element is unhashable. That is why `(1, [2])` is immutable as a tuple but **not hashable**. The two columns agree for built-in types. User-defined classes are hashable by identity unless they define `__eq__` (Module 13).
:::

**Challenge 3: The rebinding-in-a-loop bug.** A colleague writes the code below to normalise each row of a matrix in place, but the matrix does not change. Explain why, and give two fixes.

```python
matrix = [[1.0, 3.0], [2.0, 2.0]]
for row in matrix:
    total = sum(row)
    row = [x / total for x in row]
print(matrix)
```

:::answer Solution
```python
matrix = [[1.0, 3.0], [2.0, 2.0]]
for row in matrix:
    total = sum(row)
    row[:] = [x / total for x in row]
print(matrix)

matrix = [[1.0, 3.0], [2.0, 2.0]]
matrix = [[x / sum(row) for x in row] for row in matrix]
print(matrix)
```
- **The bug:** in the original, `row = [...]` only **rebinds the loop variable** to a new list. The matrix still refers to the old row objects, so nothing changes.
- **L2** `row` is bound in turn to each inner list object, which is the same object the matrix holds.
- **L4** **Fix 1:** slice assignment `row[:] = …` **mutates** that list object, replacing its contents. Every reference to it, including the matrix slot, sees the new values.
- **L5** Prints `[[0.25, 0.75], [0.5, 0.5]]`.
- **L7–L8** **Fix 2:** build a new matrix and rebind the name. This is cleaner and side-effect-free, but other aliases of the old matrix won't see the change. (Note that `sum(row)` is recomputed for each `x` here. Hoist it for large rows.)
:::
