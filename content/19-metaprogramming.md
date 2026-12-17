---
title: Metaprogramming: Descriptors, Metaclasses and AST
part: Part IV · Expert & Research Level
focus: ★★ Expert
time: 6 h
summary: The full attribute-lookup algorithm, the descriptor protocol (how property, methods, classmethod and __slots__ really work), __set_name__, __getattr__ vs __getattribute__, __init_subclass__, how classes are created (type, __prepare__, metaclasses), and transforming code with the ast module.
---

Metaprogramming is code that manipulates code: classes that customise attribute access, classes that build other classes, functions that rewrite syntax trees. Frameworks such as Django, SQLAlchemy, pydantic, dataclasses and pytest are built on the tools in this module. Use them sparingly in application code, but understand them completely.

## 19.1 The descriptor protocol

A **descriptor** is any object whose class defines `__get__`, and optionally `__set__` and/or `__delete__`, and which is stored as a **class attribute**. When you access `obj.attr`, Python finds `attr` on the class and, if it is a descriptor, calls its `__get__(obj, type(obj))` instead of returning it.

- A **data descriptor** defines `__set__` or `__delete__`. It takes priority over the instance `__dict__`.
- A **non-data descriptor** defines only `__get__` (functions are the example). The instance `__dict__` wins over it.

**The full lookup algorithm for `obj.name`** (`object.__getattribute__`):

1. Find `name` on `type(obj)`, following its MRO, and call the result `attr`.
2. If `attr` is a **data descriptor**, return `attr.__get__(obj, type(obj))`.
3. Else, if `name` is in `obj.__dict__`, return that.
4. Else, if `attr` is a non-data descriptor, return `attr.__get__(obj, type(obj))`.
5. Else, if `attr` was found, return it as is.
6. Else, call `type(obj).__getattr__(obj, name)` if it is defined, otherwise raise `AttributeError`.

```python
class Positive:
    """A reusable validated attribute: the core idea behind ORMs and pydantic."""
    def __set_name__(self, owner, name):          # called at class creation with the attribute name
        self.public, self.private = name, "_" + name
    def __get__(self, obj, objtype=None):
        if obj is None:
            return self                           # accessed on the class itself
        return getattr(obj, self.private)
    def __set__(self, obj, value):
        if not (isinstance(value, (int, float)) and value > 0):
            raise ValueError(f"{self.public} must be a positive number, got {value!r}")
        setattr(obj, self.private, value)

class Cell:
    a = Positive()
    b = Positive()
    c = Positive()
    def __init__(self, a, b, c):
        self.a, self.b, self.c = a, b, c          # each assignment goes through Positive.__set__
    @property
    def volume(self):
        return self.a * self.b * self.c

cell = Cell(5.43, 5.43, 5.43)
print(round(cell.volume, 3), vars(cell), Cell.a)
try:
    cell.b = -1
except ValueError as e:
    print(e)
```

**Functions are descriptors.** That is how methods get bound:

```python
class K:
    def f(self): return "called with self"

k = K()
print(K.__dict__["f"])                       # a plain function stored on the class
print(K.__dict__["f"].__get__(k, K))         # __get__ produces a bound method
print(k.f() == K.__dict__["f"].__get__(k, K)())
print(type(K.__dict__["f"]).__get__, hasattr(property, "__set__"))
```

`property`, `classmethod`, `staticmethod`, `functools.cached_property` and `__slots__` members are **all descriptors**.

:::quiz single
Why does a `property` take priority over an instance attribute with the same name, while a method can be shadowed by one?
- [x] `property` is a data descriptor (it defines `__set__`), which beats the instance `__dict__`; functions are non-data descriptors, which lose to it
- [ ] Properties are stored in the instance dict
- [ ] Methods are not descriptors
- [ ] Python checks properties last
> This precedence rule is the heart of the lookup algorithm.
:::

:::quiz multi
Which are descriptors?
- [x] `property(...)` objects
- [x] Plain functions defined in a class body
- [x] `classmethod` objects
- [ ] An `int` stored as a class attribute
> Any object with `__get__` stored on a class is a descriptor. An int has no `__get__`.
:::

## 19.2 `__getattr__`, `__getattribute__`, `__setattr__`

- `__getattr__(self, name)` is called **only when normal lookup fails**. It is safe and common: proxies, lazy loading, delegation.
- `__getattribute__(self, name)` is called for **every** attribute access. It is powerful but easy to make recursive; always use `super().__getattribute__`.
- `__setattr__(self, name, value)` intercepts **all** assignments, including those in `__init__`.

```python
class LazyRecord:
    """Loads expensive fields only when first accessed, then caches them as normal attributes."""
    _loaders = {"spectrum": lambda: [i * i for i in range(5)], "metadata": lambda: {"source": "sim"}}

    def __getattr__(self, name):
        loader = type(self)._loaders.get(name)
        if loader is None:
            raise AttributeError(f"{type(self).__name__!r} has no attribute {name!r}")
        print(f"  loading {name}...")
        value = loader()
        setattr(self, name, value)          # next access finds it in __dict__: __getattr__ isn't called again
        return value

class Frozen:
    def __init__(self, **kw):
        for k, v in kw.items():
            object.__setattr__(self, k, v)  # bypass our own guard during construction
    def __setattr__(self, name, value):
        raise AttributeError(f"{type(self).__name__} is immutable")

r = LazyRecord()
print(r.spectrum, r.spectrum)
f = Frozen(x=1)
try:
    f.x = 2
except AttributeError as e:
    print(e, f.x)
```

:::quiz single
When is `__getattr__` invoked?
- [ ] On every attribute access
- [x] Only after normal attribute lookup fails to find the name
- [ ] Only for private attributes
- [ ] When an attribute is assigned
> That makes it cheap and safe for fallbacks. `__getattribute__` is the one that intercepts every access.
:::

:::quiz single
Which method is called **only** when normal attribute lookup fails?
- [x] `__getattr__`
- [ ] `__getattribute__`
- [ ] `__setattr__`
- [ ] `__get__`
> `__getattribute__` runs for every lookup; `__getattr__` is the fallback after an AttributeError.
:::

## 19.3 `__init_subclass__` and class decorators

`__init_subclass__` lets a base class run code whenever it is **subclassed**. It covers most of the plugin-registration and validation use cases that once needed metaclasses:

```python
class Potential:
    registry = {}
    def __init_subclass__(cls, /, name=None, **kwargs):
        super().__init_subclass__(**kwargs)
        key = name or cls.__name__.lower()
        if not hasattr(cls, "energy"):
            raise TypeError(f"{cls.__name__} must define energy(r)")
        Potential.registry[key] = cls

class LennardJones(Potential, name="lj"):
    def __init__(self, eps=1.0, sigma=1.0): self.eps, self.sigma = eps, sigma
    def energy(self, r):
        sr6 = (self.sigma / r) ** 6
        return 4 * self.eps * (sr6 * sr6 - sr6)

class Morse(Potential):
    def __init__(self, D=1.0, a=1.0, r0=1.0): self.D, self.a, self.r0 = D, a, r0
    def energy(self, r):
        import math
        return self.D * (1 - math.exp(-self.a * (r - self.r0))) ** 2 - self.D

print(sorted(Potential.registry))
pot = Potential.registry["lj"]()
print(round(pot.energy(2 ** (1 / 6)), 6))     # the minimum of LJ is -eps at r = 2^(1/6) sigma
try:
    class Broken(Potential): pass
except TypeError as e:
    print("TypeError:", e)
```

:::quiz single
`class LennardJones(Potential, name="lj")`: where does `name="lj"` go?
- [ ] To `LennardJones.__init__`
- [x] To `Potential.__init_subclass__` (or the metaclass), as a class keyword argument
- [ ] It sets `LennardJones.__name__`
- [ ] It is a syntax error
> Keyword arguments in a class statement are passed to `__init_subclass__` (and to the metaclass).
:::

:::quiz multi
What can `__init_subclass__` do?
- [x] Register every subclass in a registry when the subclass is defined
- [x] Validate that subclasses define required attributes, raising at class-definition time
- [x] Accept keyword arguments given in the class statement, e.g. `class A(Base, tag="x")`
- [ ] Run once per instance creation
> It runs once per subclass definition — a lightweight alternative to most metaclass uses.
:::

## 19.4 How a class is created; metaclasses

The `class` statement is executed at run time:

1. Determine the **metaclass**: the explicit `metaclass=`, or else the most derived metaclass of the bases (normally `type`).
2. `namespace = metaclass.__prepare__(name, bases)`, a dict (or a custom mapping).
3. Execute the **class body** in that namespace.
4. `cls = metaclass(name, bases, namespace)`, which calls `type.__new__` and `type.__init__`.
5. Call `__set_name__` on the descriptors and `__init_subclass__` on the parent, then apply the class decorators.

`type` itself can create classes dynamically:

```python
def area(self): return self.w * self.h
Rect = type("Rect", (object,), {"__init__": lambda self, w, h: setattr(self, "w", w) or setattr(self, "h", h), "area": area})
r = Rect(3, 4)
print(r.area(), type(Rect), type(type))      # classes are instances of type; type is an instance of itself
```

A **metaclass** is the class of a class. It customises class creation and the behaviour of the class object itself:

```python
class UnitsMeta(type):
    """Records field order and enforces lower-case unit annotations on every model class."""
    @classmethod
    def __prepare__(mcls, name, bases, **kw):
        return {}                              # an ordinary (ordered) dict namespace
    def __new__(mcls, name, bases, ns, **kw):
        units = {k: v for k, v in ns.get("__annotations__", {}).items()}
        for field, unit in units.items():
            if not isinstance(unit, str) or unit != unit.lower():
                raise TypeError(f"{name}.{field}: unit must be a lower-case string, got {unit!r}")
        cls = super().__new__(mcls, name, bases, ns)
        cls._units = units
        return cls
    def __repr__(cls):                         # customises how the CLASS object prints
        return f"<model {cls.__name__} {cls._units}>"

class Measurement(metaclass=UnitsMeta):
    temperature: "kelvin"
    pressure: "pascal"

print(Measurement, Measurement._units)
try:
    class Bad(metaclass=UnitsMeta):
        length: "Metre"
except TypeError as e:
    print("TypeError:", e)
```

:::tip "Metaclasses are deeper magic than 99% of users should ever worry about." (Tim Peters)
Reach for, in order: plain functions → class decorators → `__init_subclass__` → descriptors → metaclasses. Metaclasses also complicate multiple inheritance (metaclass conflicts).
:::

:::quiz multi
Which statements about Python classes and metaclasses are true?
- [x] `type(int)` is `type`
- [x] A class body is executed like a function body to fill a namespace
- [x] `type(name, bases, ns)` creates a class dynamically
- [ ] A metaclass is the same as a base class
> A base class is in the class's MRO. A metaclass is the class's **type**, and controls how the class object is built and behaves.
:::

:::quiz single
When Python executes a `class` statement, which happens **first**?
- [x] The metaclass's `__prepare__` creates the namespace, then the class body executes inside it
- [ ] `type.__call__` creates an instance
- [ ] `__init_subclass__` of the new class runs
- [ ] The class body runs after the class object is created
> Order: determine metaclass → `__prepare__` → execute body → `metaclass(name, bases, ns)` → `__init_subclass__` of the parent → class decorators.
:::

## 19.5 Transforming code with the `ast` module

You can parse source into a tree, **transform** it with `ast.NodeTransformer`, and compile the result. Uses include instrumentation, domain-specific languages, linters (ruff and flake8 work on the AST), and pytest's assert rewriting (which is how pytest shows the values of the sub-expressions in failed asserts).

```python
import ast

class SafeDivide(ast.NodeTransformer):
    """Rewrite every a / b into _safe_div(a, b), returning nan on division by zero."""
    def visit_BinOp(self, node):
        self.generic_visit(node)                       # transform the children first
        if isinstance(node.op, ast.Div):
            return ast.copy_location(
                ast.Call(func=ast.Name("_safe_div", ast.Load()), args=[node.left, node.right], keywords=[]),
                node)
        return node

def _safe_div(a, b):
    return a / b if b != 0 else float("nan")

src = "ratios = [x / y for x, y in [(1, 2), (3, 0), (5, 4)]]"
tree = SafeDivide().visit(ast.parse(src))
ast.fix_missing_locations(tree)
print(ast.unparse(tree))
ns = {"_safe_div": _safe_div}
exec(compile(tree, "<transformed>", "exec"), ns)
print(ns["ratios"])
```

:::warn eval/exec and security
Never `eval` or `exec` untrusted strings. They can run arbitrary code. For safely parsing literals, use `ast.literal_eval("[1, 2, {'a': 3}]")`, which accepts only literal syntax.
:::

```python
import ast
print(ast.literal_eval("{'dt': 1e-3, 'steps': [10, 20]}"))
try:
    ast.literal_eval("__import__('os').system('echo hacked')")
except ValueError as e:
    print("refused:", type(e).__name__)
```

:::quiz single
Which function safely converts the string `"[1, 2.5, 'x']"` from an untrusted file into a list?
- [ ] `eval`
- [ ] `exec`
- [x] `ast.literal_eval`
- [ ] `compile`
> `literal_eval` accepts only literals: strings, numbers, tuples, lists, dicts, sets, booleans and None.
:::

:::quiz multi
Which statements about the `ast` module are correct?
- [x] `ast.parse` turns source into a tree without executing it
- [x] `ast.literal_eval` safely evaluates literals only, unlike `eval`
- [x] An `ast.NodeTransformer` can rewrite a tree, which you then `compile` and run
- [ ] Comments are preserved as nodes in the AST
> Comments are discarded by the parser; use `tokenize` if you need them.
:::

## Practice exercises (auto-graded)

Write the code in the editor and press **▶ Run tests**. The tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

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

## Module project: a declarative, validated, unit-aware configuration model

**Goal.** Build a tiny pydantic-like framework with descriptors, `__set_name__` and `__init_subclass__`:

```python norun
class MDConfig(Model):
    temperature = Field(float, unit="K", ge=0)
    timestep = Field(float, unit="fs", gt=0, le=10, default=1.0)
    steps = Field(int, ge=1)
    ensemble = Field(str, choices={"NVE", "NVT", "NPT"}, default="NVT")
```

`Model` must provide a generated `__init__(**kwargs)` (with required and optional fields), validation on assignment, `__repr__`, `to_dict()`, `from_dict()` (rejecting unknown keys), and a `describe()` class method that prints the schema.

:::answer Full solution with explanation
```python
_MISSING = object()

class Field:
    def __init__(self, typ, *, unit="", default=_MISSING, ge=None, gt=None, le=None, choices=None):
        self.typ, self.unit, self.default = typ, unit, default
        self.ge, self.gt, self.le, self.choices = ge, gt, le, choices

    def __set_name__(self, owner, name):
        self.name, self.slot = name, "_f_" + name

    def __get__(self, obj, objtype=None):
        if obj is None:
            return self
        return getattr(obj, self.slot)

    def __set__(self, obj, value):
        if self.typ is float and isinstance(value, int) and not isinstance(value, bool):
            value = float(value)
        if not isinstance(value, self.typ):
            raise TypeError(f"{self.name}: expected {self.typ.__name__}, got {type(value).__name__}")
        checks = [(self.ge, lambda v: v >= self.ge, ">="), (self.gt, lambda v: v > self.gt, ">"),
                  (self.le, lambda v: v <= self.le, "<=")]
        for bound, ok, sym in checks:
            if bound is not None and not ok(value):
                raise ValueError(f"{self.name}={value} violates {sym} {bound} {self.unit}".rstrip())
        if self.choices is not None and value not in self.choices:
            raise ValueError(f"{self.name}={value!r} not in {sorted(self.choices)}")
        setattr(obj, self.slot, value)

class Model:
    _fields: dict

    def __init_subclass__(cls, **kw):
        super().__init_subclass__(**kw)
        cls._fields = {}
        for klass in reversed(cls.__mro__):
            cls._fields.update({k: v for k, v in vars(klass).items() if isinstance(v, Field)})

    def __init__(self, **kwargs):
        unknown = set(kwargs) - set(self._fields)
        if unknown:
            raise TypeError(f"unknown field(s): {sorted(unknown)}")
        for name, f in self._fields.items():
            if name in kwargs:
                setattr(self, name, kwargs[name])
            elif f.default is not _MISSING:
                setattr(self, name, f.default)
            else:
                raise TypeError(f"missing required field {name!r}")

    def to_dict(self):
        return {name: getattr(self, name) for name in self._fields}

    @classmethod
    def from_dict(cls, d):
        return cls(**d)

    def __repr__(self):
        body = ", ".join(f"{k}={v!r}" for k, v in self.to_dict().items())
        return f"{type(self).__name__}({body})"

    @classmethod
    def describe(cls):
        for name, f in cls._fields.items():
            req = "required" if f.default is _MISSING else f"default={f.default!r}"
            rules = [f"{s}{b}" for b, s in ((f.ge, ">="), (f.gt, ">"), (f.le, "<=")) if b is not None]
            if f.choices: rules.append(f"in {sorted(f.choices)}")
            print(f"  {name:12} {f.typ.__name__:6} [{f.unit or '-':>2}] {req:16} {' '.join(rules)}")

class MDConfig(Model):
    temperature = Field(float, unit="K", ge=0)
    timestep = Field(float, unit="fs", gt=0, le=10, default=1.0)
    steps = Field(int, ge=1)
    ensemble = Field(str, choices={"NVE", "NVT", "NPT"}, default="NVT")

MDConfig.describe()
cfg = MDConfig(temperature=300, steps=10_000)
print(cfg)
cfg.timestep = 0.5
print(MDConfig.from_dict(cfg.to_dict()).to_dict() == cfg.to_dict())
for bad in [dict(temperature=-5, steps=1), dict(temperature=300), dict(temperature=300, steps=1, ensemble="NPH"),
            dict(temperature="hot", steps=1), dict(temperature=1, steps=1, timestp=2.0)]:
    try:
        MDConfig(**bad)
    except (TypeError, ValueError) as e:
        print(f"{type(e).__name__}: {e}")
```

- **L1** A sentinel to distinguish "no default" from `default=None` (Module 5).
- **L3–L6** A `Field` is a **data descriptor** storing its type, unit, default and constraints.
- **L8–L9** `__set_name__` receives the attribute name automatically when the class is created. No need to repeat `"temperature"` as a string.
- **L11–L14** Reading on the class returns the Field itself, which `describe()` and introspection use. Reading on an instance returns the stored value from a private slot.
- **L16–L18** A friendly coercion: an int is accepted for a float field (but bool is excluded, even though it is a subclass of int).
- **L19–L20** The type check.
- **L21–L25** Each bound is a (bound value, predicate, symbol) triple. This table-driven approach avoids repeated if-blocks, and the error messages include the units.
- **L26–L27** Validate the allowed choices.
- **L28** Store the validated value. Because `Field` defines `__set__`, **every** assignment, in `__init__` or later, is validated.
- **L33–L37** `__init_subclass__` runs once per model class and collects the fields from the whole MRO (base classes first), so model inheritance works.
- **L39–L49** The generated-style `__init__`: reject unknown keys (catching typos like `timestp`), then set each field from the kwargs or its default, or raise for missing required fields.
- **L51–L56** Serialisation round trip. `from_dict` reuses the validating constructor.
- **L62–L68** `describe` prints the schema by introspecting the Field descriptors on the class.
- **L70–L74** The user-facing declaration is pure, readable data.
- **L76–L86** The demo shows the schema, a valid config, validation on later assignment, a lossless round trip, and five distinct, precise error messages.
:::

## Challenge problems

**Challenge 1: Implement `property` yourself.** Write a descriptor class `my_property` supporting `@my_property` and `@x.setter`, so that it is a drop-in replacement for the built-in in simple cases.

:::answer Solution
```python
class my_property:
    def __init__(self, fget=None, fset=None):
        self.fget, self.fset = fget, fset
        self.__doc__ = getattr(fget, "__doc__", None)

    def __get__(self, obj, objtype=None):
        if obj is None:
            return self
        return self.fget(obj)

    def __set__(self, obj, value):
        if self.fset is None:
            raise AttributeError("can't set attribute")
        self.fset(obj, value)

    def setter(self, fset):
        return type(self)(self.fget, fset)

class Circle:
    def __init__(self, r): self._r = r
    @my_property
    def radius(self):
        "The radius."
        return self._r
    @radius.setter
    def radius(self, v):
        if v < 0: raise ValueError("negative radius")
        self._r = v

c = Circle(2)
c.radius = 3
print(c.radius, Circle.radius.__doc__)
try:
    c.radius = -1
except ValueError as e:
    print(e)
```
- **L2–L4** Store the getter and setter. Copy the docstring so `help()` works.
- **L6–L9** Accessed on the class, return the descriptor itself. On an instance, call the getter.
- **L11–L14** Defining `__set__` makes this a **data descriptor**, so it overrides the instance `__dict__`, just like the real property. A read-only property raises on assignment.
- **L16–L17** `setter` returns a **new** descriptor with both functions. The decorated `def radius` then rebinds the class attribute `radius` to it. That is why the setter function must reuse the same name.
:::

**Challenge 2: `cached_property` and why it is a *non-data* descriptor.** Implement `cached` that computes on the first access and stores the result in the instance `__dict__`, so later accesses bypass the descriptor entirely.

:::answer Solution
```python
class cached:
    def __init__(self, func):
        self.func = func

    def __set_name__(self, owner, name):
        self.name = name

    def __get__(self, obj, objtype=None):
        if obj is None:
            return self
        value = self.func(obj)
        obj.__dict__[self.name] = value
        return value

class Crystal:
    def __init__(self, n): self.n = n
    @cached
    def neighbour_list(self):
        print("  computing neighbour list...")
        return [(i, (i + 1) % self.n) for i in range(self.n)]

x = Crystal(4)
print(len(x.neighbour_list), len(x.neighbour_list), "neighbour_list" in vars(x))
del x.neighbour_list
print(len(x.neighbour_list))
```
- **L5–L6** Remember the attribute name. It is used as the instance dict key.
- **L8–L13** Only `__get__` is defined, so this is a **non-data descriptor**. On the first access the instance dict is empty for this name, so the descriptor runs, computes the value, and stores it under the **same name** in `obj.__dict__`.
- **L23** The second access finds the name in the instance `__dict__` **first** (step 3 of the lookup beats a non-data descriptor), so there is no call overhead at all. "computing" prints once.
- **L24–L25** Deleting the instance attribute invalidates the cache, and the next access recomputes. This is exactly how `functools.cached_property` works.
:::

**Challenge 3: An AST instrumenter.** Write a `NodeTransformer` that inserts `print("enter <name>")` as the first statement of every function definition in a source string, then run the transformed code.

:::answer Solution
```python
import ast

class TraceCalls(ast.NodeTransformer):
    def visit_FunctionDef(self, node):
        self.generic_visit(node)
        log = ast.parse(f'print("enter {node.name}")').body[0]
        node.body.insert(0, log)
        return node

src = '''
def area(r):
    return 3.14159 * r * r

def ring(r1, r2):
    return area(r2) - area(r1)

print(round(ring(1, 2), 3))
'''
tree = ast.fix_missing_locations(TraceCalls().visit(ast.parse(src)))
exec(compile(tree, "<traced>", "exec"), {})
```
- **L4** The visitor method for every `def` (`AsyncFunctionDef` would need its own method).
- **L5** Visit the children first, so nested functions are instrumented too.
- **L6** The easiest way to build a statement node is to **parse a snippet** and take its first statement.
- **L7** Insert it at the top of the function body.
- **L19** `fix_missing_locations` fills in the line numbers for the new nodes, which `compile` requires.
- **L20** Running it prints `enter ring`, `enter area`, `enter area`, then `9.425`.
:::
