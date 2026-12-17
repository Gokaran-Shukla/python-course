---
title: Object-Oriented Python and the Data Model
part: Part III · Pythonic Programming (Advanced)
focus: ★★ Core
time: 8 h
summary: Classes, instances and attribute lookup; class vs instance attributes; methods and binding; inheritance, super() and the C3 MRO; the dunder protocols (repr, equality, ordering, arithmetic with NotImplemented, containers, callables); properties, class and static methods; dataclasses; ABCs and Protocols; composition.
---

Python's object model is uniform: **everything is an object**, and syntax such as `a + b`, `len(x)`, `x[i]`, `for v in x` and `f()` is translated into calls to special "dunder" methods. Implement the right dunders and your own types behave like built-ins. This is the **data model**.

## 13.1 Classes, instances and attribute lookup

```python viz
class Particle:
    count = 0                         # class attribute: shared by all instances

    def __init__(self, mass, x=0.0):
        self.mass = mass              # instance attributes live in the instance's __dict__
        self.x = x
        Particle.count += 1

    def move(self, dx):
        self.x += dx
        return self

p = Particle(1.0)
q = Particle(2.0, 5.0)
p.move(3)
print(p.x, q.x, Particle.count, p.__dict__)
```

- `class` creates a **class object**. Calling it, as in `Particle(1.0)`, creates an instance and runs `__init__` on it.
- `self` is just the conventional name of the first parameter: the instance.
- `p.move(3)` is shorthand for `Particle.move(p, 3)`. Accessing `p.move` creates a **bound method** that remembers `p`.

**Attribute lookup order for `obj.name`** (simplified): (1) data descriptors on the type, such as properties; (2) the instance's `__dict__`; (3) other attributes on the class and its bases, following the MRO; (4) `__getattr__`, if defined. Module 19 covers the full descriptor story.

:::warn Mutable class attributes are shared
```python
class Bad:
    items = []                   # ONE list shared by every instance
    def add(self, x): self.items.append(x)

a, b = Bad(), Bad()
a.add(1)
print(b.items)                   # [1]: surprise! Create per-instance state in __init__.
```
:::

:::quiz single
Given `class C: n = 0` and `c = C(); c.n += 1`, what are `c.n` and `C.n`?
- [x] 1 and 0
- [ ] 1 and 1
- [ ] 0 and 0
- [ ] AttributeError
> `c.n += 1` reads `C.n` (0) through the class, then **assigns** 1 to an instance attribute `c.n`, which shadows the class attribute. `C.n` is unchanged.
:::

:::quiz multi
Which statements are true?
- [x] `obj.method(1)` is equivalent to `type(obj).method(obj, 1)`
- [x] Instance attributes are usually stored in `obj.__dict__`
- [ ] `self` is a reserved keyword
- [x] A class attribute holding a list is shared by all instances unless shadowed
> `self` is only a convention. Any name works, but don't use another one.
:::

## 13.2 Inheritance, super() and the MRO

```python
class Shape:
    def __init__(self, name):
        self.name = name
    def area(self):
        raise NotImplementedError
    def describe(self):
        return f"{self.name} with area {self.area():.2f}"

class Rect(Shape):
    def __init__(self, w, h):
        super().__init__("rectangle")
        self.w, self.h = w, h
    def area(self):
        return self.w * self.h

class Square(Rect):
    def __init__(self, s):
        super().__init__(s, s)
        self.name = "square"

for s in [Rect(2, 3), Square(4)]:
    print(s.describe(), isinstance(s, Rect), type(s).__mro__)
```

With **multiple inheritance**, Python linearises the class hierarchy with the **C3 algorithm** into the **method resolution order** (MRO). `super()` means "the next class in the MRO of the *instance's* type", which is not necessarily the parent. This is what makes **cooperative** multiple inheritance work:

```python
class Base:
    def setup(self):
        print("Base.setup")

class Logging(Base):
    def setup(self):
        print("Logging.setup")
        super().setup()

class Caching(Base):
    def setup(self):
        print("Caching.setup")
        super().setup()

class Service(Logging, Caching):
    def setup(self):
        print("Service.setup")
        super().setup()

Service().setup()
print([c.__name__ for c in Service.__mro__])
```

Each `setup` runs **exactly once**, even though `Base` is reachable through two paths (the "diamond").

:::quiz single
For `class D(B, C)` where `B(A)` and `C(A)`, what is `D.__mro__`?
- [ ] D, B, A, C, A, object
- [x] D, B, C, A, object
- [ ] D, C, B, A, object
- [ ] D, A, B, C, object
> C3 keeps the local precedence order (B before C) and puts every class before its bases. So A comes after both B and C, and appears once.
:::

## 13.3 String representations and equality

- `__repr__`: an unambiguous, developer-facing representation, ideally valid Python that recreates the object. It is used by the REPL, containers and debuggers.
- `__str__`: a readable, user-facing form for `print`. It falls back to `__repr__`.
- `__eq__`: value equality. Defining it **disables the default hash** (Module 8). Also define `__hash__` if the objects are immutable.

```python
class Money:
    def __init__(self, amount, currency):
        self.amount, self.currency = amount, currency
    def __repr__(self):
        return f"Money({self.amount!r}, {self.currency!r})"
    def __str__(self):
        return f"{self.amount:.2f} {self.currency}"
    def __eq__(self, other):
        if not isinstance(other, Money):
            return NotImplemented
        return (self.amount, self.currency) == (other.amount, other.currency)
    def __hash__(self):
        return hash((self.amount, self.currency))

m = Money(9.5, "SAR")
print(m, repr(m), [m], m == Money(9.5, "SAR"), m == 9.5)
```

:::quiz single
Which method does `print([obj])` use to display `obj`?
- [ ] `__str__`
- [x] `__repr__`
- [ ] `__format__`
- [ ] `__doc__`
> Containers display their elements with `repr`, even when the container itself is printed with `str`.
:::

## 13.4 Operator overloading and NotImplemented

For `a + b`, Python calls `a.__add__(b)`. If that returns **`NotImplemented`** (or doesn't exist), Python tries the **reflected** method `b.__radd__(a)`. Return `NotImplemented`, don't raise, so that the other operand gets its chance.

```python
import math

class Vec:
    __slots__ = ("x", "y")
    def __init__(self, x, y): self.x, self.y = x, y
    def __repr__(self): return f"Vec({self.x}, {self.y})"
    def __add__(self, o):
        if isinstance(o, Vec): return Vec(self.x + o.x, self.y + o.y)
        return NotImplemented
    def __mul__(self, k):
        if isinstance(k, (int, float)): return Vec(self.x * k, self.y * k)
        return NotImplemented
    __rmul__ = __mul__                       # makes 3 * v work, not just v * 3
    def __matmul__(self, o): return self.x * o.x + self.y * o.y    # v @ w = dot product
    def __neg__(self): return Vec(-self.x, -self.y)
    def __abs__(self): return math.hypot(self.x, self.y)
    def __eq__(self, o): return isinstance(o, Vec) and (self.x, self.y) == (o.x, o.y)
    def __bool__(self): return bool(self.x or self.y)
    def __iter__(self): yield self.x; yield self.y      # enables unpacking: x, y = v

v, w = Vec(3, 4), Vec(1, 2)
print(v + w, 2 * v, v * 2, v @ w, -v, abs(v), bool(Vec(0, 0)), list(v))
x, y = v
print(x, y)
try:
    v + 1
except TypeError as e:
    print("TypeError:", e)
```

The common protocols:

| Syntax | Dunder | Syntax | Dunder |
|---|---|---|---|
| `a + b` / `b + a` | `__add__` / `__radd__` | `a += b` | `__iadd__` (falls back to `__add__`) |
| `a < b` | `__lt__` (reflected: `__gt__`) | `len(a)` | `__len__` |
| `a[k]` / `a[k] = v` | `__getitem__` / `__setitem__` | `k in a` | `__contains__` (falls back to iteration) |
| `for x in a` | `__iter__` (or `__getitem__` from 0) | `a(...)` | `__call__` |
| `bool(a)` | `__bool__` (falls back to `__len__`) | `with a:` | `__enter__` / `__exit__` |
| `hash(a)` | `__hash__` | `format(a, spec)` | `__format__` |

`functools.total_ordering` fills in the other comparisons from `__eq__` and one of `__lt__`, `__le__`, `__gt__` or `__ge__`.

:::quiz single
`v.__add__(1)` returns `NotImplemented` and `int.__radd__` cannot handle a Vec either. What happens?
- [ ] The result is `NotImplemented`
- [ ] The result is `None`
- [x] Python raises `TypeError: unsupported operand type(s)`
- [ ] Python returns `v` unchanged
> `NotImplemented` is a signal to the interpreter, not a result. When both sides decline, Python raises a TypeError.
:::

:::quiz multi
Which are true about making `2 * v` work when `v * 2` already works?
- [x] You need `__rmul__` on Vec's class
- [x] `int.__mul__(2, v)` returns `NotImplemented` first
- [ ] Python automatically swaps the operands of every operator
- [x] `__rmul__ = __mul__` is fine when the operation is commutative
> Reflection only happens after the left operand declines. For non-commutative operations, implement `__rmul__` carefully.
:::

## 13.5 Container protocols

Implement `__len__` and `__getitem__` and you get indexing, slicing, iteration, `in`, and `reversed` for free:

```python
class Polyline:
    def __init__(self, points):
        self._pts = list(points)
    def __len__(self):
        return len(self._pts)
    def __getitem__(self, i):
        if isinstance(i, slice):
            return Polyline(self._pts[i])     # slicing returns the same type
        return self._pts[i]
    def __repr__(self):
        return f"Polyline({self._pts})"

pl = Polyline([(0, 0), (1, 1), (2, 0), (3, 3)])
print(len(pl), pl[0], pl[-1], pl[1:3], (2, 0) in pl, list(reversed(pl))[0])
for p in pl:
    print(p, end=" ")
```

For full sequence or mapping behaviour, inherit from `collections.abc.Sequence` or `MutableMapping`. You implement a few abstract methods and get `index`, `count`, `get`, `items` and more as **mixin methods**.

```python
from collections.abc import MutableMapping

class LowerDict(MutableMapping):
    """A case-insensitive dict for element symbols."""
    def __init__(self, *args, **kw):
        self._d = {}
        self.update(*args, **kw)              # update is a free mixin method
    def __getitem__(self, k): return self._d[k.lower()]
    def __setitem__(self, k, v): self._d[k.lower()] = v
    def __delitem__(self, k): del self._d[k.lower()]
    def __iter__(self): return iter(self._d)
    def __len__(self): return len(self._d)

d = LowerDict(Fe=26, NI=28)
print(d["fe"], d.get("Ni"), "FE" in d, dict(d.items()))
```

:::quiz single
A class defines only `__len__` and `__getitem__` (integer indices from 0). Which of these does NOT work automatically?
- [ ] `for x in obj`
- [ ] `x in obj`
- [ ] `reversed(obj)`
- [x] `obj.index(x)`
> Iteration, membership and `reversed` fall back to the sequence protocol. `index` and `count` come from the `Sequence` ABC mixin, if you inherit from it.
:::

## 13.6 Properties, classmethods and staticmethods

```python
class Temperature:
    def __init__(self, kelvin):
        self.kelvin = kelvin                # goes through the property setter

    @property
    def kelvin(self):
        return self._k

    @kelvin.setter
    def kelvin(self, value):
        if value < 0:
            raise ValueError("below absolute zero")
        self._k = value

    @property
    def celsius(self):                      # computed, read-only
        return self._k - 273.15

    @classmethod
    def from_celsius(cls, c):               # alternative constructor; cls supports subclasses
        return cls(c + 273.15)

    @staticmethod
    def is_valid(kelvin):                   # utility: needs neither self nor cls
        return kelvin >= 0

t = Temperature.from_celsius(25)
print(t.kelvin, round(t.celsius, 2), Temperature.is_valid(-1))
try:
    t.kelvin = -5
except ValueError as e:
    print(e)
```

**Use properties** to add validation or computation later **without changing the public interface**. In Python you start with plain attributes and never write Java-style `get_x()`/`set_x()` boilerplate up front.

:::quiz single
Why use `cls(...)` instead of `Temperature(...)` inside a classmethod alternative constructor?
- [x] So that subclasses calling `Sub.from_celsius(...)` get a `Sub` instance
- [ ] Because `Temperature` is not defined inside its own class body
- [ ] It is faster
- [ ] There is no difference
> `cls` is whatever class the method was called on. That keeps alternative constructors inheritance-friendly.
:::

## 13.7 Dataclasses

`@dataclass` generates `__init__`, `__repr__` and `__eq__` (and optionally ordering, hashing, `__slots__` and immutability) from type-annotated fields:

```python
from dataclasses import dataclass, field, asdict, replace

@dataclass(frozen=True, slots=True, order=True)
class Atom:
    symbol: str
    position: tuple[float, float, float]
    charge: float = 0.0

@dataclass
class Structure:
    name: str
    atoms: list[Atom] = field(default_factory=list)    # NEVER `= []` (Module 4)
    def __post_init__(self):
        if not self.name:
            raise ValueError("name required")
    @property
    def formula(self):
        from collections import Counter
        return "".join(f"{s}{n if n > 1 else ''}" for s, n in sorted(Counter(a.symbol for a in self.atoms).items()))

s = Structure("water", [Atom("O", (0, 0, 0)), Atom("H", (0.76, 0.59, 0)), Atom("H", (-0.76, 0.59, 0))])
print(s.formula, s.atoms[0], asdict(s)["atoms"][1]["symbol"])
h2 = replace(s.atoms[1], charge=0.4)                    # a "modified copy" of a frozen instance
print(h2, h2 > s.atoms[0], hash(h2) is not None)
try:
    h2.charge = 1.0
except Exception as e:
    print(type(e).__name__)
```

| Option | Effect |
|---|---|
| `frozen=True` | assignments raise; generates `__hash__` (a safe dict key) |
| `slots=True` (3.10+) | uses `__slots__`: less memory, faster attribute access |
| `order=True` | `<`, `<=` and so on compare the fields as a tuple, in order |
| `kw_only=True` | all fields are keyword-only in `__init__` |
| `field(default_factory=…)` | a fresh mutable default per instance |

:::quiz multi
Which statements about `@dataclass` are true?
- [x] It generates `__init__`, `__repr__` and `__eq__` by default
- [x] `frozen=True` makes instances hashable (if all fields are hashable) and immutable
- [ ] `items: list = []` is a safe default
- [x] `__post_init__` runs after the generated `__init__`, which is useful for validation
> Dataclasses refuse a mutable default like `[]` with a ValueError. Use `field(default_factory=list)`.
:::

## 13.8 Abstract base classes, Protocols and composition

**ABCs** declare a required interface. A class cannot be instantiated until it implements every abstract method:

```python
from abc import ABC, abstractmethod

class Integrator(ABC):
    @abstractmethod
    def step(self, x, v, a, dt): ...
    def run(self, x, v, accel, dt, n):          # a template method using the abstract step
        for _ in range(n):
            x, v = self.step(x, v, accel(x), dt)
        return x, v

class Euler(Integrator):
    def step(self, x, v, a, dt):
        return x + v * dt, v + a * dt

class VelocityVerlet(Integrator):
    def __init__(self, accel): self.accel = accel
    def step(self, x, v, a, dt):
        x_new = x + v * dt + 0.5 * a * dt * dt
        return x_new, v + 0.5 * (a + self.accel(x_new)) * dt

spring = lambda x: -x                           # harmonic oscillator, ω = 1
for integ in [Euler(), VelocityVerlet(spring)]:
    x, v = integ.run(1.0, 0.0, spring, 0.01, 10_000)   # 100 time units
    print(type(integ).__name__, f"energy = {0.5 * v * v + 0.5 * x * x:.5f} (exact 0.5)")
try:
    Integrator()
except TypeError as e:
    print("TypeError:", e)
```

**Protocols** (`typing.Protocol`) give *structural* typing, i.e. static "duck typing": any class with the right methods qualifies, **without inheriting**. Type checkers verify this, and `@runtime_checkable` allows `isinstance` checks.

```python
from typing import Protocol, runtime_checkable

@runtime_checkable
class SupportsEnergy(Protocol):
    def energy(self) -> float: ...

class Spring:
    def __init__(self, k, x): self.k, self.x = k, x
    def energy(self): return 0.5 * self.k * self.x ** 2

def total_energy(parts: list[SupportsEnergy]) -> float:
    return sum(p.energy() for p in parts)

print(total_energy([Spring(2, 1), Spring(1, 3)]), isinstance(Spring(1, 1), SupportsEnergy))
```

**Composition over inheritance:** prefer "has-a" relationships (an object holding collaborators) to deep "is-a" hierarchies. Inheritance couples you to the parent's implementation. Composition lets you swap parts, as the `Integrator` strategy shows.

:::quiz single
Why does the Euler integrator's energy drift while velocity Verlet's stays near 0.5?
- [ ] Euler has a bug in the code
- [x] Velocity Verlet is symplectic and time-reversible, so it conserves a shadow energy; explicit Euler is not, and its energy grows systematically
- [ ] Verlet uses a smaller time step
- [ ] The ABC changes the numerics
> This is a key point in molecular dynamics: the choice of integrator matters more than the step size for long-time stability.
:::

## Practice exercises (auto-graded)

Write the code in the editor and press **▶ Run tests**. The tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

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

## Module project: a Polynomial class that behaves like a number

**Goal.** Implement `Polynomial` with coefficients stored lowest degree first. It needs: `__repr__`/`__str__` (pretty form like `3x^2 - x + 2`), `+ - *` with other polynomials **and** numbers on either side, `**` with a non-negative int, `==`, `__call__` (Horner evaluation), `derivative()`, `integral(c=0)`, `__len__` (degree + 1), `__getitem__` (coefficient), and `__hash__` (immutable). Verify by checking (p·q)′ = p′q + pq′.

:::answer Full solution with explanation
```python
from numbers import Number
from itertools import zip_longest

class Polynomial:
    __slots__ = ("_c",)

    def __init__(self, coeffs):
        c = list(coeffs)
        while len(c) > 1 and c[-1] == 0:
            c.pop()
        self._c = tuple(c) if c else (0,)

    @staticmethod
    def _wrap(o):
        if isinstance(o, Polynomial):
            return o
        if isinstance(o, Number):
            return Polynomial([o])
        return NotImplemented

    def __add__(self, o):
        o = self._wrap(o)
        if o is NotImplemented:
            return o
        return Polynomial(a + b for a, b in zip_longest(self._c, o._c, fillvalue=0))
    __radd__ = __add__

    def __neg__(self):
        return Polynomial(-a for a in self._c)

    def __sub__(self, o):
        o = self._wrap(o)
        return o if o is NotImplemented else self + (-o)

    def __rsub__(self, o):
        return (-self) + o

    def __mul__(self, o):
        o = self._wrap(o)
        if o is NotImplemented:
            return o
        out = [0] * (len(self._c) + len(o._c) - 1)
        for i, a in enumerate(self._c):
            for j, b in enumerate(o._c):
                out[i + j] += a * b
        return Polynomial(out)
    __rmul__ = __mul__

    def __pow__(self, n):
        if not isinstance(n, int) or n < 0:
            return NotImplemented
        result, base = Polynomial([1]), self
        while n:
            if n & 1:
                result = result * base
            base, n = base * base, n >> 1
        return result

    def __call__(self, x):
        acc = 0
        for a in reversed(self._c):
            acc = acc * x + a
        return acc

    def derivative(self):
        return Polynomial(i * a for i, a in enumerate(self._c) if i > 0)

    def integral(self, c=0):
        return Polynomial([c] + [a / (i + 1) for i, a in enumerate(self._c)])

    def __len__(self):
        return len(self._c)

    def __getitem__(self, i):
        return self._c[i] if i < len(self._c) else 0

    def __eq__(self, o):
        o = self._wrap(o)
        return NotImplemented if o is NotImplemented else self._c == o._c

    def __hash__(self):
        return hash(self._c)

    def __repr__(self):
        return f"Polynomial({list(self._c)})"

    def __str__(self):
        terms = []
        for i in range(len(self._c) - 1, -1, -1):
            a = self._c[i]
            if a == 0 and len(self._c) > 1:
                continue
            sign = "-" if a < 0 else "+"
            mag = abs(a)
            coef = "" if (mag == 1 and i > 0) else f"{mag:g}"
            var = "" if i == 0 else ("x" if i == 1 else f"x^{i}")
            terms.append((sign, coef + var))
        s = "".join(f" {sg} {t}" for sg, t in terms).strip()
        return s[2:] if s.startswith("+ ") else "-" + s[2:] if s.startswith("- ") else s

p = Polynomial([2, -1, 3])
q = Polynomial([0, 1])
print(p, "|", q ** 3 - 1, "|", 2 * p + 1, "|", p(2), p[2], len(p))
lhs = (p * q).derivative()
rhs = p.derivative() * q + p * q.derivative()
print(lhs == rhs, lhs, "| integral of p:", p.integral())
print({p: "cached"}[Polynomial([2, -1, 3, 0])], Polynomial([0]) == 0)
```

- **L5** `__slots__` with one field: small objects and no accidental attributes.
- **L7–L11** Normalise by trimming trailing zero coefficients, so that equal polynomials have identical tuples (needed for `==` and `hash`). Storing a **tuple** makes the object immutable, so hashing is safe.
- **L13–L19** `_wrap` lifts numbers to constant polynomials and returns `NotImplemented` for anything else. That one helper serves every operator.
- **L21–L25** Addition combines the coefficients pairwise. `zip_longest` pads the shorter one with 0. The constructor accepts a generator.
- **L26** Addition is commutative, so `__radd__ = __add__` makes `1 + p` work.
- **L31–L36** Subtraction is addition of the negation. `__rsub__` handles `5 - p`, which is (−p) + 5.
- **L38–L46** Convolution of coefficients: the term i of p times the term j of q contributes to degree i+j. That is O(nm).
- **L49–L57** **Exponentiation by squaring**: O(log n) multiplications instead of n. Non-integer or negative exponents return `NotImplemented`.
- **L59–L63** **Horner's rule** evaluates aₙxⁿ + … + a₀ as (((aₙ)x + aₙ₋₁)x + …), with n multiplications and no powers. It is also numerically better.
- **L65–L69** Calculus on coefficients: the derivative maps aᵢxⁱ to i·aᵢxⁱ⁻¹, and the integral shifts the coefficients up, dividing by i+1.
- **L71–L75** `__len__` and `__getitem__` (returning 0 beyond the degree) give sequence-like access.
- **L77–L82** Equality through `_wrap`, so `Polynomial([0]) == 0` is True. The hash matches the normalised tuple, consistent with `__eq__`.
- **L87–L99** Pretty printing: go from the highest degree down, skip zero terms, hide coefficients of 1 (except the constant), and fix the leading sign.
- **L101–L107** The checks: printing gives `3x^2 - x + 2`; (pq)′ = p′q + pq′ (the product rule) prints `True`; and equal polynomials work as the same dict key.
:::

## Challenge problems

**Challenge 1: Predict the MRO.** Given `class A: pass`, `class B(A): pass`, `class C(A): pass`, `class D(B, C): pass` and `class E(C, B): pass`, what are `D.__mro__` and `E.__mro__`? Why does `class F(D, E): pass` fail?

:::answer Solution
```python
class A: pass
class B(A): pass
class C(A): pass
class D(B, C): pass
class E(C, B): pass
print([k.__name__ for k in D.__mro__])
print([k.__name__ for k in E.__mro__])
try:
    class F(D, E): pass
except TypeError as err:
    print("TypeError:", err)
```
- **L1–L5** Two diamonds over A, but D lists B before C while E lists C before B.
- **L6** D's MRO is D, B, C, A, object. C3 merges the bases' MROs while preserving each list's order.
- **L7** E's MRO is E, C, B, A, object.
- **L8–L11** F would need B before C (from D) **and** C before B (from E). No linear order satisfies both constraints, so C3 fails and Python raises `TypeError: Cannot create a consistent method resolution order`. That is a feature: Python refuses ambiguous hierarchies at class-creation time.
:::

**Challenge 2: A matrix class with `@`.** Write a minimal `Matrix` (a list of rows) supporting `@` (matrix product), `==`, `.T` (transpose, as a property), `__repr__` and `Matrix.identity(n)` (a classmethod). Verify that (AB)ᵀ = BᵀAᵀ.

:::answer Solution
```python
class Matrix:
    def __init__(self, rows):
        self.rows = [list(r) for r in rows]
        if len({len(r) for r in self.rows}) > 1:
            raise ValueError("ragged rows")

    @classmethod
    def identity(cls, n):
        return cls([[1 if i == j else 0 for j in range(n)] for i in range(n)])

    @property
    def shape(self):
        return len(self.rows), len(self.rows[0]) if self.rows else 0

    @property
    def T(self):
        return Matrix(zip(*self.rows))

    def __matmul__(self, other):
        if not isinstance(other, Matrix):
            return NotImplemented
        if self.shape[1] != other.shape[0]:
            raise ValueError(f"shape mismatch {self.shape} @ {other.shape}")
        cols = list(zip(*other.rows))
        return Matrix([[sum(a * b for a, b in zip(r, c)) for c in cols] for r in self.rows])

    def __eq__(self, other):
        return isinstance(other, Matrix) and self.rows == other.rows

    def __repr__(self):
        return f"Matrix({self.rows})"

A = Matrix([[1, 2, 3], [4, 5, 6]])
B = Matrix([[1, 0], [2, 1], [0, 3]])
print(A @ B, (A @ B).T == B.T @ A.T, A @ Matrix.identity(3) == A)
```
- **L2–L5** Copy the rows (so we never alias the caller's lists, Module 5) and validate that they are rectangular. The set of row lengths must have size 1.
- **L7–L9** An alternative constructor, as a classmethod.
- **L11–L13** A computed `shape` property.
- **L15–L17** The transpose via `zip(*rows)`, read-only, as a property: `A.T` reads like the mathematics.
- **L19–L25** `@` dispatches to `__matmul__`. Precompute the columns once, then each entry is the dot product of a row and a column. That is O(n·m·p) in pure Python, fine for teaching. Use NumPy for real work.
- **L35** Prints the product, `True` for the transpose identity, and `True` for multiplying by the identity.
:::

**Challenge 3: A callable, comparable version string.** Implement `Version("1.10.2")` that compares correctly (`Version("1.10") > Version("1.9")`, while the strings compare the other way). Use `functools.total_ordering`, make it hashable, and let `Version("1.2")("major")` return 1.

:::answer Solution
```python
from functools import total_ordering

@total_ordering
class Version:
    def __init__(self, s):
        self.parts = tuple(int(p) for p in s.split("."))

    def _key(self):
        p = list(self.parts)
        while p and p[-1] == 0:
            p.pop()
        return tuple(p)

    def __eq__(self, o):
        return isinstance(o, Version) and self._key() == o._key()

    def __lt__(self, o):
        if not isinstance(o, Version):
            return NotImplemented
        return self._key() < o._key()

    def __hash__(self):
        return hash(self._key())

    def __call__(self, which):
        return self.parts[{"major": 0, "minor": 1, "patch": 2}[which]]

    def __repr__(self):
        return f"Version({'.'.join(map(str, self.parts))!r})"

print("1.10" > "1.9", Version("1.10") > Version("1.9"), Version("1.2") == Version("1.2.0"))
print(sorted(map(Version, ["1.10", "1.2.1", "1.9", "1.2"])), Version("3.12.1")("minor"))
```
- **L3** `total_ordering` derives `<=`, `>` and `>=` from `__eq__` and `__lt__`.
- **L6** Parse into a tuple of ints. Tuples compare lexicographically **as numbers**, so (1, 10) > (1, 9), whereas the strings compare character by character and "1.10" < "1.9".
- **L8–L12** Normalise trailing zeros so that 1.2 == 1.2.0.
- **L14–L20** Equality and ordering use the same key, which keeps them consistent.
- **L22–L23** The hash matches equality (the normalised key), so `{Version("1.2"), Version("1.2.0")}` has one element.
- **L25–L26** `__call__` makes instances callable like functions.
- **L31–L32** Prints `False True True`, the versions in correct order, and `12`.
:::
