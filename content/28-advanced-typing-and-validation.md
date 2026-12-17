---
title: Advanced Typing & Data Validation
part: Part V · Scientific Python in Practice
focus: ★★ Important
time: 6 h
summary: Why static types pay off in research code; generics with type parameters (PEP 695), bounds and constraints; Protocols for structural typing; TypedDict, Literal, Final, NewType for units and IDs; overload and ParamSpec for decorators that keep signatures; typing NumPy arrays; running mypy/pyright; runtime validation with dataclass checks and pydantic models for configs and APIs.
---

Modules 4 and 15 introduced annotations. This module goes to the level used in serious libraries: types that **catch real bugs before you run a 3-day job**, and runtime validation that **rejects a bad config file in the first millisecond** instead of at hour 40.

:::note Static vs runtime
Annotations are **not enforced** by Python at runtime. A *static checker* (mypy, pyright) reads them and reports inconsistencies without running code. *Runtime validators* (pydantic, your own checks) inspect actual values as the program runs. Research code benefits from both.
:::

```python
def area(r: float) -> float:
    return 3.14159 * r * r

print(area("2" * 1) if False else area(2.0))   # fine
try:
    area("2")                                  # annotations don't stop this...
except TypeError as e:
    print("runtime error only when executed:", e)
print(area.__annotations__)
```

:::quiz single
What does Python do at runtime with `def f(x: int) -> str`?
- [ ] Converts `x` to int automatically
- [ ] Raises TypeError if `x` is not an int
- [x] Stores the annotations in `f.__annotations__`; nothing is checked
- [ ] Refuses to compile if the body returns an int
> Enforcement comes from tools (mypy/pyright) or libraries (pydantic, beartype) — not the interpreter.
:::

## 28.1 Generics: type parameters

A generic function or class works for many types while preserving the relation between them.

```python
from collections.abc import Sequence, Callable

def first[T](items: Sequence[T]) -> T:          # PEP 695 syntax (Python 3.12+)
    return items[0]

def argbest[T, K](items: Sequence[T], key: Callable[[T], K]) -> T:
    return min(items, key=key)

class Stack[T]:
    def __init__(self) -> None:
        self._items: list[T] = []
    def push(self, x: T) -> None:
        self._items.append(x)
    def pop(self) -> T:
        return self._items.pop()

s = Stack[int]()
s.push(3); s.push(4)
print(first(["Fe", "Ni"]), argbest([(1, -8.3), (2, -9.1)], key=lambda r: r[1]), s.pop())
print(Stack.__type_params__)
```

A checker now knows `first(["Fe"])` is a `str` and `s.pop()` is an `int` — and flags `s.push("x")`.

**Bounds and constraints:**

```python
from typing import SupportsFloat

def total[N: (int, float)](xs: list[N]) -> N:          # constrained: exactly int OR float
    return sum(xs[1:], xs[0])

def mean_of[T: SupportsFloat](xs: list[T]) -> float:   # bounded: anything convertible to float
    return sum(float(x) for x in xs) / len(xs)

print(total([1, 2, 3]), total([0.5, 0.25]), mean_of([1, 2.5, True]))
```

Before 3.12 you write `T = TypeVar("T")` and `class Stack(Generic[T])` — you will see both styles.

:::quiz single
For `def first[T](items: Sequence[T]) -> T`, what does a type checker infer for `first([1.0, 2.0])`?
- [ ] `Sequence[float]`
- [x] `float`
- [ ] `Any`
- [ ] `object`
> T is bound to `float` from the argument, so the return type is `float`.
:::

## 28.2 Protocols: structural ("duck") typing

A `Protocol` describes *what an object can do*. Any class with matching methods satisfies it — no inheritance needed (Module 13's duck typing, now checkable).

```python
from typing import Protocol, runtime_checkable
import numpy as np

@runtime_checkable
class Hamiltonian(Protocol):
    n_orbitals: int
    def h_k(self, k: np.ndarray) -> np.ndarray: ...

class Chain:
    n_orbitals = 1
    def __init__(self, t: float) -> None:
        self.t = t
    def h_k(self, k: np.ndarray) -> np.ndarray:
        return np.array([[-2 * self.t * np.cos(k[0])]])

class Graphene:
    n_orbitals = 2
    def h_k(self, k: np.ndarray) -> np.ndarray:
        f = 1 + np.exp(1j * k[0]) + np.exp(1j * k[1])
        return np.array([[0, -f], [-np.conj(f), 0]])

def bands(model: Hamiltonian, ks: np.ndarray) -> np.ndarray:
    return np.array([np.linalg.eigvalsh(model.h_k(k)) for k in ks])

ks = np.array([[0.0, 0.0], [np.pi, 0.0]])
for m in (Chain(1.0), Graphene()):
    print(type(m).__name__, isinstance(m, Hamiltonian), bands(m, ks).round(3).tolist())
print(isinstance("not a model", Hamiltonian))
```

- Protocols decouple your algorithms from concrete classes — great for plug-in models, solvers, file readers.
- `@runtime_checkable` allows `isinstance` checks, but those only test that the attributes **exist**, not their signatures.

:::quiz multi
Which statements about `typing.Protocol` are true?
- [x] A class satisfies a protocol by having matching members — it need not inherit from it
- [x] Static checkers verify method signatures against the protocol
- [ ] `isinstance` with a runtime-checkable protocol verifies argument types
- [x] Protocols are well suited to "anything that has an `h_k(k)` method" style interfaces
> Runtime `isinstance` with a protocol checks presence only.
:::

## 28.3 Precise types: Literal, TypedDict, Final, NewType, Annotated

```python
from typing import Literal, TypedDict, NotRequired, Final, NewType, Annotated

Method = Literal["PBE", "SCAN", "HSE06"]

class RunConfig(TypedDict):
    material: str
    method: Method
    ecut_eV: float
    kgrid: tuple[int, int, int]
    spin_orbit: NotRequired[bool]

MAX_ECUT_EV: Final = 2000.0                        # checker flags reassignment

Kelvin = NewType("Kelvin", float)                  # distinct type for the checker, a plain float at runtime
Celsius = NewType("Celsius", float)
def to_kelvin(c: Celsius) -> Kelvin:
    return Kelvin(c + 273.15)

Energy = Annotated[float, "unit:eV"]               # metadata for tools (pydantic, docs) — ignored by checkers

cfg: RunConfig = {"material": "Fe", "method": "PBE", "ecut_eV": 520.0, "kgrid": (12, 12, 12)}
print(cfg["method"], to_kelvin(Celsius(25.0)), type(to_kelvin(Celsius(0.0))).__name__)
print(RunConfig.__required_keys__, RunConfig.__optional_keys__)
```

`NewType` is a cheap way to make the checker catch *unit* and *ID* mix-ups (passing a `Celsius` where a `Kelvin` is expected, a `SampleId` where a `RunId` is expected) with zero runtime cost.

:::quiz single
`Kelvin = NewType("Kelvin", float)`. What does `type(Kelvin(300.0))` return at runtime?
- [ ] `Kelvin`
- [x] `float`
- [ ] `NewType`
- [ ] `str`
> NewType exists only for the type checker; at runtime it is the identity function.
:::

:::quiz multi
Which mistakes would a type checker catch with the declarations above?
- [x] `cfg = {"material": "Fe", "method": "PBE0", ...}` (not an allowed Literal)
- [x] Omitting the required key `kgrid`
- [x] `to_kelvin(Kelvin(300.0))`
- [ ] `ecut_eV` being negative
> Value constraints (positivity, ranges) need runtime validation (§28.6).
:::

## 28.4 overload, ParamSpec and typed decorators

`@overload` describes functions whose return type depends on argument types:

```python
from typing import overload
import numpy as np

@overload
def ev_to_nm(e: float) -> float: ...
@overload
def ev_to_nm(e: np.ndarray) -> np.ndarray: ...
def ev_to_nm(e):
    return 1239.841984 / e

print(round(ev_to_nm(2.0), 3), ev_to_nm(np.array([1.0, 3.1])).round(1))
```

`ParamSpec` lets a decorator preserve the wrapped function's full signature (Module 14's decorators lose it under `Callable[..., Any]`):

```python
import functools, time
from collections.abc import Callable

def timed[**P, R](fn: Callable[P, R]) -> Callable[P, R]:
    @functools.wraps(fn)
    def wrapper(*args: P.args, **kwargs: P.kwargs) -> R:
        t0 = time.perf_counter()
        try:
            return fn(*args, **kwargs)
        finally:
            print(f"{fn.__name__} took {1e3 * (time.perf_counter() - t0):.2f} ms")
    return wrapper

@timed
def relax(structure: str, fmax: float = 0.01) -> float:
    return -8.31 if structure == "Fe" else -5.57

print(relax("Fe", fmax=0.02), relax.__name__)
```

A checker now flags `relax(3)` or `relax("Fe", fmx=0.1)` through the decorator, and knows the result is a `float`.

:::quiz single
Why annotate a decorator as `Callable[P, R] -> Callable[P, R]` with a ParamSpec `P`?
- [ ] It makes the decorator faster
- [x] The decorated function keeps its exact parameter list and return type for the type checker
- [ ] It is required for `functools.wraps`
- [ ] It enforces argument types at runtime
> Without it, decorated functions appear as `(...) -> Any` and lose all checking.
:::

## 28.5 Typing NumPy code and running a checker

```python
import numpy as np
import numpy.typing as npt

FloatArray = npt.NDArray[np.float64]

def normalize(v: FloatArray) -> FloatArray:
    return v / np.linalg.norm(v)

def as_array(x: npt.ArrayLike) -> FloatArray:            # accepts lists, tuples, arrays, scalars
    return np.asarray(x, dtype=np.float64)

print(normalize(as_array([3, 4])), FloatArray)
```

Shapes are not (yet) checked statically; document them in names or docstrings, or assert at runtime (`assert v.ndim == 1`).

Running a checker in a project:

```bash
pip install mypy            # or: pip install pyright
mypy src/                   # report type errors
mypy --strict src/mylib/    # maximal checking for a new, well-typed package
```

```toml
# pyproject.toml
[tool.mypy]
python_version = "3.12"
warn_unused_ignores = true
disallow_untyped_defs = true
plugins = ["pydantic.mypy"]
```

Adopt gradually: annotate public functions first, run the checker in CI (Module 22), tighten over time. Use `# type: ignore[code]` sparingly and specifically.

:::quiz single
What does `npt.ArrayLike` express in a function signature?
- [ ] Only `np.ndarray`
- [x] Anything NumPy can convert to an array (lists, tuples, scalars, arrays…)
- [ ] An array of a fixed shape
- [ ] A pandas DataFrame only
> Accept `ArrayLike` at the boundary, convert once with `np.asarray`, and return a precise `NDArray[...]`.
:::

## 28.6 Runtime validation with pydantic

Configs come from files, users and other programs — untyped by nature. **pydantic** turns type hints into a validator and parser: wrong types, missing fields and violated constraints raise a clear error immediately.

```python
from typing import Literal, Annotated
from pydantic import BaseModel, Field, field_validator, model_validator, ValidationError

PositiveFloat = Annotated[float, Field(gt=0)]

class KGrid(BaseModel):
    nk: tuple[int, int, int]
    shift: tuple[float, float, float] = (0.0, 0.0, 0.0)

    @field_validator("nk")
    @classmethod
    def positive(cls, v):
        if min(v) < 1:
            raise ValueError("all k-grid divisions must be >= 1")
        return v

class DFTConfig(BaseModel, extra="forbid"):               # unknown keys are errors (typos!)
    material: str = Field(min_length=1)
    method: Literal["PBE", "SCAN", "HSE06"] = "PBE"
    ecut_eV: PositiveFloat = 520.0
    smearing_eV: PositiveFloat = 0.05
    kgrid: KGrid
    spin_polarized: bool = False
    magmom: list[float] | None = None

    @model_validator(mode="after")
    def magmom_needs_spin(self):
        if self.magmom is not None and not self.spin_polarized:
            raise ValueError("magmom given but spin_polarized is False")
        return self

raw = {"material": "Fe", "ecut_eV": "600", "kgrid": {"nk": [12, 12, 12]}, "spin_polarized": True, "magmom": [2.2]}
cfg = DFTConfig.model_validate(raw)
print(cfg.ecut_eV, type(cfg.ecut_eV).__name__, cfg.kgrid.nk, cfg.method)
print(cfg.model_dump_json())

bad = {"material": "Fe", "ecut_eV": -10, "kgrid": {"nk": [12, 0, 12]}, "magmon": [2.2]}
try:
    DFTConfig.model_validate(bad)
except ValidationError as e:
    for err in e.errors():
        print(".".join(map(str, err["loc"])), "->", err["msg"])
```

- pydantic **coerces** compatible input (`"600"` → `600.0`) in its default lax mode; use `strict=True` (per model or field) to refuse.
- `extra="forbid"` catches typos like `magmon` — invaluable for config files.
- `model_json_schema()` produces a JSON Schema for documentation and editors.
- For lightweight cases, a `@dataclass` with checks in `__post_init__` (Module 13) is enough.

:::quiz multi
Validating the `bad` dict above reports errors for…
- [x] `ecut_eV` (must be > 0)
- [x] `kgrid.nk` (a zero division)
- [x] `magmon` (extra field not permitted)
- [ ] `material`
> pydantic collects *all* errors in one pass, each with its location — much better than failing on the first.
:::

:::quiz single
With default settings, what does pydantic do with `"ecut_eV": "600"` for a `float` field?
- [ ] Raises a ValidationError
- [x] Converts it to `600.0`
- [ ] Keeps the string
- [ ] Converts it to `600` (int)
> Lax mode parses numeric strings. Strict mode would reject them.
:::

## Practice exercises (auto-graded)

Write code in the editor and press **▶ Run tests** — tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

:::exercise A typed LRU cache class
Write a generic `class LRU[K, V]` with `__init__(self, capacity: int)`, `get(self, key: K) -> V | None` (marks the key as recently used) and `put(self, key: K, value: V) -> None` (evicts the least-recently used item when over capacity), plus `__len__`. Use `collections.OrderedDict` and PEP 695 syntax.
```python starter
class LRU:
    def __init__(self, capacity):
        self.d = {}
    def get(self, key):
        return self.d.get(key)
    def put(self, key, value):
        self.d[key] = value
    def __len__(self):
        return len(self.d)
```
```python solution
from collections import OrderedDict

class LRU[K, V]:
    def __init__(self, capacity: int) -> None:
        self.capacity = capacity
        self._d: OrderedDict[K, V] = OrderedDict()
    def get(self, key: K) -> V | None:
        if key not in self._d:
            return None
        self._d.move_to_end(key)
        return self._d[key]
    def put(self, key: K, value: V) -> None:
        self._d[key] = value
        self._d.move_to_end(key)
        if len(self._d) > self.capacity:
            self._d.popitem(last=False)
    def __len__(self) -> int:
        return len(self._d)
```
```python tests
c = LRU(2)
c.put("a", 1); c.put("b", 2)
assert c.get("a") == 1
c.put("c", 3)
assert c.get("b") is None, "b was least recently used and must be evicted"
assert c.get("a") == 1 and c.get("c") == 3 and len(c) == 2
c.put("a", 10)
c.put("d", 4)
assert c.get("c") is None and c.get("a") == 10
assert len(LRU.__type_params__) == 2, "use class LRU[K, V]"
```
:::

:::exercise Validate a simulation config
Define a pydantic model `MDConfig` with: `temperature_K` (float, > 0), `timestep_fs` (float, > 0 and ≤ 5), `steps` (int, ≥ 1), `ensemble` (one of `"NVE"`, `"NVT"`, `"NPT"`, default `"NVT"`), `thermostat_tau_fs` (optional float > 0). Forbid extra fields, and add a model validator: NVE must **not** have `thermostat_tau_fs`; NVT/NPT **must** have it.
```python starter
from pydantic import BaseModel

class MDConfig(BaseModel):
    temperature_K: float
    timestep_fs: float
    steps: int
```
```python solution
from typing import Literal
from pydantic import BaseModel, Field, model_validator

class MDConfig(BaseModel, extra="forbid"):
    temperature_K: float = Field(gt=0)
    timestep_fs: float = Field(gt=0, le=5)
    steps: int = Field(ge=1)
    ensemble: Literal["NVE", "NVT", "NPT"] = "NVT"
    thermostat_tau_fs: float | None = Field(default=None, gt=0)

    @model_validator(mode="after")
    def check_thermostat(self):
        if self.ensemble == "NVE" and self.thermostat_tau_fs is not None:
            raise ValueError("NVE must not have a thermostat")
        if self.ensemble != "NVE" and self.thermostat_tau_fs is None:
            raise ValueError(f"{self.ensemble} requires thermostat_tau_fs")
        return self
```
```python tests
from pydantic import ValidationError
ok = MDConfig(temperature_K=300, timestep_fs=1.0, steps=1000, thermostat_tau_fs=100)
assert ok.ensemble == "NVT" and ok.temperature_K == 300.0
assert MDConfig(temperature_K=300, timestep_fs=2, steps=5, ensemble="NVE").thermostat_tau_fs is None
def rejects(**kw):
    try:
        MDConfig(**kw)
    except ValidationError:
        return True
    return False
assert rejects(temperature_K=-1, timestep_fs=1, steps=1, thermostat_tau_fs=10), "temperature must be > 0"
assert rejects(temperature_K=300, timestep_fs=10, steps=1, thermostat_tau_fs=10), "timestep must be <= 5"
assert rejects(temperature_K=300, timestep_fs=1, steps=1, ensemble="NVE", thermostat_tau_fs=10)
assert rejects(temperature_K=300, timestep_fs=1, steps=1, ensemble="NPT")
assert rejects(temperature_K=300, timestep_fs=1, steps=1, thermostat_tau_fs=10, stpes=5), "extra fields must be forbidden"
```
:::

## Module project: a typed, validated plug-in pipeline

**Goal.** Build a mini analysis pipeline where (1) analysis steps are plug-ins satisfying a `Step` protocol with a typed `run` method; (2) a registry maps names to step classes via a decorator that preserves types; (3) the pipeline is configured by a pydantic model (list of steps with their parameters, validated per step); and (4) running it on data returns typed results. Unknown step names and bad parameters must fail at config-load time.

:::answer Full solution with explanation
```python
from typing import Protocol, Any, ClassVar
import numpy as np
from pydantic import BaseModel, Field, field_validator, ValidationError

class Step(Protocol):
    Params: ClassVar[type[BaseModel]]
    def __init__(self, p: Any) -> None: ...
    def run(self, x: np.ndarray) -> np.ndarray: ...

REGISTRY: dict[str, type[Step]] = {}

def register(name: str):
    def deco[S: Step](cls: type[S]) -> type[S]:
        REGISTRY[name] = cls
        return cls
    return deco

@register("detrend")
class Detrend:
    class Params(BaseModel, extra="forbid"):
        order: int = Field(1, ge=0, le=5)
    def __init__(self, p: "Detrend.Params") -> None:
        self.p = p
    def run(self, x: np.ndarray) -> np.ndarray:
        t = np.arange(x.size)
        return x - np.polyval(np.polyfit(t, x, self.p.order), t)

@register("smooth")
class Smooth:
    class Params(BaseModel, extra="forbid"):
        window: int = Field(5, ge=1)
        @field_validator("window")
        @classmethod
        def odd(cls, w: int) -> int:
            if w % 2 == 0:
                raise ValueError("window must be odd")
            return w
    def __init__(self, p: "Smooth.Params") -> None:
        self.p = p
    def run(self, x: np.ndarray) -> np.ndarray:
        k = np.ones(self.p.window) / self.p.window
        return np.convolve(x, k, mode="same")

class StepSpec(BaseModel):
    name: str
    params: dict[str, Any] = {}
    @field_validator("name")
    @classmethod
    def known(cls, n: str) -> str:
        if n not in REGISTRY:
            raise ValueError(f"unknown step {n!r}; available: {sorted(REGISTRY)}")
        return n

class PipelineConfig(BaseModel, extra="forbid"):
    steps: list[StepSpec] = Field(min_length=1)

def build(cfg: PipelineConfig) -> list[Step]:
    out: list[Step] = []
    for spec in cfg.steps:
        cls = REGISTRY[spec.name]
        out.append(cls(cls.Params.model_validate(spec.params)))
    return out

def run(steps: list[Step], x: np.ndarray) -> np.ndarray:
    for s in steps:
        x = s.run(x)
    return x

rng = np.random.default_rng(0)
signal = 0.05 * np.arange(200) + np.sin(np.arange(200) / 8) + rng.normal(0, 0.3, 200)
cfg = PipelineConfig.model_validate({"steps": [{"name": "detrend", "params": {"order": 1}},
                                               {"name": "smooth", "params": {"window": 9}}]})
out = run(build(cfg), signal)
print(out.shape, f"residual trend slope: {np.polyfit(np.arange(200), out, 1)[0]:.1e}")

for bad in ({"steps": [{"name": "fourier"}]},
            {"steps": [{"name": "smooth", "params": {"window": 4}}]},
            {"steps": [{"name": "detrend", "params": {"ordr": 2}}]}):
    try:
        build(PipelineConfig.model_validate(bad))
    except ValidationError as e:
        print("rejected:", e.errors()[0]["msg"])
```

- **L5–L8** The `Step` protocol: every plug-in has a nested pydantic `Params` model (a class variable), a constructor taking its validated parameters, and a `run(x) -> x` method.
- **L10** Registry from name to class, typed so a checker knows its values satisfy `Step`.
- **L12–L16** A decorator *factory*: `register("detrend")` returns `deco`, which stores the class and returns it **unchanged** — `deco` is generic with a bounded type parameter (`S: Step`), so a checker verifies that each decorated class satisfies the protocol and keeps its precise type. (The type parameter must sit on `deco`, the function that actually receives the class — on the outer factory it would never be bound.)
- **L18–L26** `Detrend`: parameters (polynomial order 0–5, extra keys forbidden) and a run method subtracting a fitted polynomial.
- **L28–L42** `Smooth`: a moving average whose window must be a positive **odd** integer (custom field validator) so the kernel is centred.
- **L44–L52** `StepSpec` validates the *name* against the registry at load time, listing the available steps in the error message.
- **L54–L55** The whole config: at least one step, no extra keys.
- **L57–L62** `build` validates each step's parameters with **that step's own** `Params` model — parameter errors are caught before any computation.
- **L64–L67** Run the steps in order.
- **L69–L74** A drifting noisy sine wave; after detrending and smoothing, the fitted residual slope is ~10⁻⁵ or smaller — the trend is gone.
- **L76–L82** Three bad configs are rejected with precise messages: unknown step `fourier`; even window; a typo `ordr` (extra field). In a real project this happens the moment the config file is loaded.
:::

## Challenge problems

**Challenge 1 — A protocol with a generic.** Define a generic protocol `Reader[T]` with `def read(self, path: str) -> T`, implement two readers (returning `dict[str, float]` and `list[str]`), and write `load_all[T](reader: Reader[T], paths: list[str]) -> list[T]`.

:::answer Solution
```python
from typing import Protocol

class Reader[T](Protocol):
    def read(self, path: str) -> T: ...

class EnergyReader:
    def read(self, path: str) -> dict[str, float]:
        return {"E_total": -float(len(path)), "E_fermi": 5.2}

class LinesReader:
    def read(self, path: str) -> list[str]:
        return [f"{path}:line{i}" for i in range(2)]

def load_all[T](reader: Reader[T], paths: list[str]) -> list[T]:
    return [reader.read(p) for p in paths]

print(load_all(EnergyReader(), ["OUTCAR", "run2/OUTCAR"]))
print(load_all(LinesReader(), ["a.txt"]))
```
- **L3–L4** A protocol can be generic: a reader of `T` has `read(path) -> T`.
- **L6–L12** Two structurally compatible classes — no inheritance. A checker infers `EnergyReader` is a `Reader[dict[str, float]]`.
- **L14–L15** The generic function ties the element type of the result to the reader: `load_all(EnergyReader(), …)` is `list[dict[str, float]]`.
- **L17–L18** Each call works with its own result type (the energy reader here fakes values from the path length for the demo).
:::

**Challenge 2 — Units with NewType arithmetic pitfalls.** Show that `Kelvin(300) + Kelvin(10)` is a plain `float` at both runtime *and* for the checker, and design a tiny frozen dataclass `Quantity` with a unit string that refuses to add mismatched units at runtime.

:::answer Solution
```python
from dataclasses import dataclass
from typing import NewType

Kelvin = NewType("Kelvin", float)
s = Kelvin(300.0) + Kelvin(10.0)
print(type(s).__name__)

@dataclass(frozen=True)
class Quantity:
    value: float
    unit: str
    def __add__(self, other: "Quantity") -> "Quantity":
        if not isinstance(other, Quantity) or other.unit != self.unit:
            raise TypeError(f"cannot add {self.unit} and {getattr(other, 'unit', type(other).__name__)}")
        return Quantity(self.value + other.value, self.unit)

print(Quantity(300, "K") + Quantity(10, "K"))
try:
    Quantity(300, "K") + Quantity(1, "eV")
except TypeError as e:
    print("refused:", e)
```
- **L4–L6** `NewType` values degrade to the base type under arithmetic: `float + float` → `float` (the checker agrees). NewType protects *function boundaries*, not computations.
- **L8–L15** A frozen dataclass carrying its unit; `__add__` checks unit compatibility at runtime and returns a new value (immutable).
- **L17–L21** Same units add; mismatched units raise immediately. For real work use a units library (`pint`, `astropy.units`) that also handles conversions and multiplication.
:::

**Challenge 3 — Strict versus lax.** Show the difference between lax and strict pydantic models on the input `{"n": "3", "x": 1}` for fields `n: int`, `x: float`, and explain when each is appropriate.

:::answer Solution
```python
from pydantic import BaseModel, ConfigDict, ValidationError

class Lax(BaseModel):
    n: int
    x: float

class Strict(BaseModel):
    model_config = ConfigDict(strict=True)
    n: int
    x: float

data = {"n": "3", "x": 1}
print(Lax.model_validate(data))
try:
    Strict.model_validate(data)
except ValidationError as e:
    print([(err["loc"][0], err["type"]) for err in e.errors()])
```
- **L3–L5** Default (lax) model.
- **L7–L10** Strict mode: no type coercion.
- **L13** Lax parses `"3"` → `3` and `1` → `1.0` — convenient for human-edited config files and query strings.
- **L14–L17** Strict rejects the string for `n` (`int_type`). Note `x=1` is still accepted in strict mode: an int is a valid float in pydantic's strict rules. Strict suits machine-to-machine data where a wrong type signals a bug upstream.
:::
