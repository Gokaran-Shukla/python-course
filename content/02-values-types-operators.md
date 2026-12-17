---
title: Values, Types and Operators
part: Part I · Foundations (Beginner)
focus: Foundation
time: 5 h
summary: Numbers (arbitrary-precision ints, IEEE-754 floats, Decimal, Fraction), booleans and truthiness, None, operators and precedence, and the float pitfalls every scientist must know.
---

Every value in Python is an **object**, and every object has a **type** that decides what it can do. This module covers the built-in scalar types and the operators that combine them. We are careful about the details that bite scientists: float rounding, integer division, and comparison chains.

## 2.1 Objects, types and `type()`

```python
for value in [42, 3.14, 2 + 3j, True, None, "hi", b"hi"]:
    print(repr(value).ljust(8), type(value).__name__)
```

| Type | Literal examples | Mutable? | Notes |
|---|---|---|---|
| `int` | `0`, `-7`, `1_000_000`, `0xFF`, `0b1010`, `0o17` | no | unlimited precision |
| `float` | `3.14`, `1e-9`, `float("inf")`, `float("nan")` | no | 64-bit IEEE-754 double |
| `complex` | `2+3j`, `1j` | no | pair of floats |
| `bool` | `True`, `False` | no | subclass of `int` |
| `NoneType` | `None` | no | the single "no value" object |
| `str` | `"abc"`, `'abc'` | no | Unicode text (Module 6) |

Use `isinstance(x, T)` to test types. It respects inheritance, which is why `isinstance(True, int)` is `True`.

```python
print(isinstance(True, int), True + True, True * 10)   # bool IS an int: True == 1
print(isinstance(3, (int, float)))                     # a tuple of types = "any of"
print(type(3) is int, type(True) is int)               # exact type check
```

:::quiz single
What does `True + True + False` evaluate to?
- [ ] `True`
- [x] `2`
- [ ] `TypeError`
- [ ] `"TrueTrueFalse"`
> `bool` is a subclass of `int`, with `True == 1` and `False == 0`. So the sum is the integer 2. This is handy: `sum(x > 0 for x in data)` counts the positive values.
:::

## 2.2 Integers: unlimited precision

Python integers never overflow. They grow to use as many machine words as needed:

```python
big = 2 ** 200
print(big)
print(big.bit_length(), "bits")
import math
print(math.factorial(30))
print(10 ** 18 + 1 - 10 ** 18)     # exact; no rounding ever
```

:::deep How does CPython store a big int?
An `int` object holds an array of 30-bit "digits" (on 64-bit builds) plus a sign and size. Arithmetic on big numbers is grade-school arithmetic on those digits. Multiplication switches to the Karatsuba algorithm for very large operands. So a bigger number means a bigger object and slower operations. Module 17 measures this with `sys.getsizeof`.
:::

**Division has three flavours:**

```python
print(7 / 2)     # true division  -> 3.5 (always a float)
print(7 // 2)    # floor division -> 3
print(7 % 2)     # modulo         -> 1
print(-7 // 2)   # floors toward -infinity -> -4 (NOT -3 like C)
print(-7 % 2)    # result takes the sign of the divisor -> 1
print(divmod(-7, 2))   # both at once: (-4, 1)
```

Python guarantees the identity `a == (a // b) * b + a % b`. Because `//` rounds toward −∞, `%` has the sign of `b`. That makes `i % n` always a valid index in `range(n)`, even for negative `i`. It is very useful for periodic boundary conditions in simulations.

```python
N = 5
for i in [-2, -1, 0, 4, 5, 6]:
    print(i, "->", i % N)     # wraps onto 0..4: periodic lattice indexing
```

Other operators: `**` (power), `abs()`, `round()`, `pow(a, b, m)` (fast modular exponentiation), and the bitwise operators `& | ^ ~ << >>`.

```python
print(pow(3, 10**6, 1_000_007))   # instant even with a huge exponent
print(0b1100 & 0b1010, 0b1100 | 0b1010, 0b1100 ^ 0b1010, 1 << 10)
```

:::quiz single
What is `-7 // 2` in Python?
- [ ] `-3`
- [x] `-4`
- [ ] `-3.5`
- [ ] `3`
> `//` is *floor* division: it rounds toward negative infinity, so −3.5 becomes −4. C and Java truncate toward zero and give −3. Remember this when porting numerical code.
:::

:::quiz multi
Which expressions are guaranteed to be `True` for any ints `a` and non-zero `b`?
- [x] `a == (a // b) * b + a % b`
- [x] `0 <= a % b < b` when `b > 0`
- [ ] `a // b == int(a / b)`
- [ ] `a % b >= 0` for every non-zero `b`
> The first is the defining identity. With a positive divisor, the remainder is in `[0, b)`. `int(a / b)` truncates toward zero (and goes through a float, which can lose precision for huge ints), so it differs for negatives. With a negative `b`, `a % b` is ≤ 0.
:::

## 2.3 Floats: IEEE-754 and why 0.1 + 0.2 ≠ 0.3

A `float` is a 64-bit binary floating-point number: 1 sign bit, 11 exponent bits and 52 fraction bits. That gives about **15–17 significant decimal digits**. Most decimal fractions such as 0.1 **cannot be represented exactly in binary**, just as 1/3 cannot be written exactly in decimal.

```python
print(0.1 + 0.2)
print(0.1 + 0.2 == 0.3)
print(f"{0.1:.20f}")                 # what is actually stored
import sys
print(sys.float_info.epsilon)        # gap between 1.0 and the next float
print(sys.float_info.max, sys.float_info.min)
```

**Never compare floats with `==`** after arithmetic. Use a tolerance:

```python
import math
a, b = 0.1 + 0.2, 0.3
print(math.isclose(a, b))                          # relative tolerance 1e-9 by default
print(math.isclose(1e-12, 0.0))                    # False! relative tol fails near zero
print(math.isclose(1e-12, 0.0, abs_tol=1e-9))      # True: add an absolute tolerance
```

**Special values:**

```python
import math
inf, nan = float("inf"), float("nan")
print(inf > 1e308, -inf < 0, inf - inf)
print(nan == nan, math.isnan(nan))     # NaN is not equal to anything, even itself
print(1e308 * 10)                      # overflow -> inf (no exception)
print(5e-324 / 2)                      # underflow -> 0.0
```

**Catastrophic cancellation.** Subtracting two nearly equal floats destroys significant digits. Compare two ways of computing `1 - cos(x)` for small `x`:

```python
import math
x = 1e-8
naive = 1 - math.cos(x)                 # cos(x) is so close to 1 that the difference is lost
stable = 2 * math.sin(x / 2) ** 2       # algebraically identical, numerically stable
print(naive, stable, x**2 / 2)          # true value is about x^2/2 = 5e-17
```

**Summing many floats.** Rounding errors accumulate. Use `math.fsum` for an exactly rounded sum:

```python
import math
vals = [0.1] * 10
print(sum(vals), math.fsum(vals))
print(sum([1e16, 1.0, -1e16]), math.fsum([1e16, 1.0, -1e16]))
```

:::warn Research hazard
Order of summation changes floating-point results. Parallel reductions with MPI, OpenMP or GPUs can therefore give slightly different answers from run to run. Compare results with tolerances, and use `fsum` or Kahan summation when accuracy matters (Module 21).
:::

:::quiz single
Why is `0.1 + 0.2 == 0.3` `False`?
- [ ] Python has a bug in float addition
- [x] 0.1, 0.2 and 0.3 have no exact binary representation, so the rounded sum differs from the rounded 0.3
- [ ] Floats only keep 2 decimal digits
- [ ] `==` compares object identity for floats
> Binary floating point stores the nearest representable value. The tiny representation errors do not cancel out. Every IEEE-754 language (C, Java, JavaScript…) behaves the same way.
:::

:::quiz multi
Which statements about `nan = float("nan")` are true?
- [x] `nan == nan` is `False`
- [x] `math.isnan(nan)` is `True`
- [ ] `nan is nan` is `False`
- [x] `nan != nan` is `True`
> IEEE-754 says NaN compares unequal to everything, itself included. But `is` checks *identity*: the same object is identical to itself, so `nan is nan` is `True`. Containers check identity before equality, which is why `nan in [nan]` is `True` (Module 5).
:::

## 2.4 Exact alternatives: Decimal and Fraction

For money, use `decimal.Decimal`, which does base-10 arithmetic with configurable precision. For exact rational arithmetic, use `fractions.Fraction`.

```python
from decimal import Decimal, getcontext
from fractions import Fraction

print(Decimal("0.1") + Decimal("0.2") == Decimal("0.3"))   # True
print(Decimal(0.1))              # built from a float: inherits the float's error!
getcontext().prec = 50
print(Decimal(1) / Decimal(7))   # 50 significant digits

print(Fraction(1, 3) + Fraction(1, 6))     # exact: 1/2
print(Fraction(0.1))                       # the exact value of the float 0.1
print(Fraction("0.1"))                     # exactly 1/10
```

| Type | Speed | Exact for | Use it for |
|---|---|---|---|
| `float` | fastest (hardware) | dyadic rationals only | science, engineering, ML |
| `Decimal` | ~10–100× slower | decimal fractions | money, accounting |
| `Fraction` | slow, and grows | all rationals | symbolic or exact maths |

:::quiz single
Which expression gives exactly the decimal value 0.1?
- [ ] `Decimal(0.1)`
- [x] `Decimal("0.1")`
- [ ] `float("0.1")`
- [ ] `round(0.1, 1)`
> Constructing from a float captures the float's binary error (`0.1000000000000000055…`). Construct a `Decimal` from a string to get the exact decimal value.
:::

## 2.5 Booleans, truthiness and None

Every object has a **truth value**. These are *falsy*: `False`, `None`, `0`, `0.0`, `0j`, `""`, `[]`, `()`, `{}`, `set()`, `range(0)`, and objects whose `__bool__` returns False or whose `__len__` returns 0. **Everything else is truthy.**

```python
for v in [0, 1, -1, "", "0", [], [0], None, 0.0, float("nan")]:
    print(repr(v).ljust(6), bool(v))
```

**`and` / `or` return one of their operands, not necessarily a bool**, and they *short-circuit*:

```python
print(0 or "default")        # 'default': or returns the first truthy operand
print("x" and "y")           # 'y': and returns the first falsy operand, else the last
print(None and 1/0)          # None: right side never evaluated (no ZeroDivisionError)
name = ""
display = name or "anonymous"
print(display)
```

**`None`** is the single object meaning "no value". It is what a function returns if it has no `return` statement. Test it with **`is None`**, never `== None`: a class can override `==`, but `is` checks identity and `None` is a singleton.

:::warn The `or` default trap
`count = user_count or 10` silently replaces a legitimate `0` with 10, because 0 is falsy. When 0 or `""` are valid values, write `count = 10 if user_count is None else user_count`.
:::

:::quiz multi
Which values are *falsy*?
- [x] `0.0`
- [ ] `"0"`
- [ ] `[0]`
- [x] `{}`
- [ ] `float("nan")`
> `"0"` is a non-empty string, and `[0]` is a non-empty list. NaN is a non-zero float, so it is truthy. Empty containers and numeric zeros are falsy.
:::

:::quiz single
What is the value of `[] or 0 or "" or None`?
- [ ] `[]`
- [ ] `False`
- [x] `None`
- [ ] `""`
> `or` returns the first truthy operand. If none exists, it returns the **last** operand, here `None`.
:::

## 2.6 Operators, precedence and comparison chains

From highest to lowest precedence (abridged): `**` → unary `-x`, `~x` → `* / // %` → `+ -` → `<< >>` → `&` → `^` → `|` → comparisons (`< <= == != > >= is in`) → `not` → `and` → `or` → conditional expression `a if c else b` → `lambda`.

```python
print(-2 ** 2)          # -4: ** binds tighter than unary minus
print((-2) ** 2)        # 4
print(2 ** 3 ** 2)      # 512: ** is right-associative, i.e. 2 ** 9
print(not 1 == 2)       # True: == happens before not
```

**Comparison chaining:** `a < b < c` means `a < b and b < c`, with `b` evaluated only once.

```python
x = 5
print(1 < x < 10)               # True
print(1 < x > 3)                # legal: (1 < x) and (x > 3)
print(1 == 1.0 == True)         # True: numeric equality across int/float/bool
```

**Augmented assignment** (`+=`, `*=`, …) is covered properly in Module 5, because for mutable objects it modifies *in place*, which has surprising aliasing effects.

**Conditional expression** (ternary): `value_if_true if condition else value_if_false`.

```python
temp = 300
phase = "gas" if temp > 373 else "liquid" if temp > 273 else "solid"
print(phase)
```

:::tip When unsure, add parentheses
Readability beats memorising the precedence table. `(a and b) or c` is clearer than `a and b or c`, even though they are identical.
:::

:::quiz single
What does `2 ** -1 ** 2` evaluate to?
- [ ] `0.25`
- [x] `0.5`
- [ ] `4`
- [ ] `-0.5`
> `**` is right-associative and binds tighter than unary minus on its left, but a unary minus on its *right* applies to the exponent. So we have `2 ** (-(1 ** 2))`, which is `2 ** -1`, which is `0.5`.
:::

:::quiz multi
Which expressions evaluate to `True`?
- [x] `1 < 2 < 3`
- [x] `3 > 2 == 2`
- [ ] `1 < 3 < 2`
- [x] `(1 < 3) < 2`
> `(1 < 3) < 2` is `True < 2`, which is `1 < 2`, which is `True`. Without the parentheses, `1 < 3 < 2` is a chain: `1<3 and 3<2`, which is `False`. `3 > 2 == 2` chains to `3>2 and 2==2`, which is `True`.
:::

## Practice exercises (auto-graded)

Write the code in the editor and press **▶ Run tests**. The tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

:::exercise Safe float comparison
Write `nearly_equal(a, b, rel=1e-9, abs_tol=1e-12)`. It returns True when two floats are equal within a relative **or** absolute tolerance. Don't use `math.isclose`: implement the formula `|a-b| <= max(rel*max(|a|,|b|), abs_tol)`.
```python starter
def nearly_equal(a, b, rel=1e-9, abs_tol=1e-12):
    return a == b
```
```python solution
def nearly_equal(a, b, rel=1e-9, abs_tol=1e-12):
    return abs(a - b) <= max(rel * max(abs(a), abs(b)), abs_tol)
```
```python tests
assert nearly_equal(0.1 + 0.2, 0.3)
assert not nearly_equal(1.0, 1.001)
assert nearly_equal(1e-15, 0.0), "absolute tolerance should handle values near zero"
assert nearly_equal(1e20, 1e20 + 1e5)
assert not nearly_equal(1e-6, 2e-6)
```
:::

:::exercise Periodic wrap
In a periodic box of length `L`, return the coordinate wrapped into `[0, L)`: `wrap(x, L)`. Then write `min_image(dx, L)`, which returns the displacement wrapped into `[-L/2, L/2)`. Both work for floats and negatives. Hint: use `%`.
```python starter
def wrap(x, L):
    ...

def min_image(dx, L):
    ...
```
```python solution
def wrap(x, L):
    return x % L

def min_image(dx, L):
    return (dx + L / 2) % L - L / 2
```
```python tests
assert wrap(12.5, 10) == 2.5
assert wrap(-1.0, 10) == 9.0
assert wrap(10, 10) == 0
assert abs(min_image(9.0, 10) - (-1.0)) < 1e-12
assert abs(min_image(-6.0, 10) - 4.0) < 1e-12
assert abs(min_image(3.0, 10) - 3.0) < 1e-12
```
:::

## Module project: a numerically careful statistics calculator

**Goal.** Implement `stats(values)` without libraries. It returns the count, mean, sample variance, standard deviation, minimum and maximum, and it must stay accurate for data with a huge offset, such as `[1e9 + 4, 1e9 + 7, 1e9 + 13, 1e9 + 16]`.

**Why it is hard.** The textbook formula `var = (Σx² − (Σx)²/n)/(n−1)` subtracts two huge, nearly equal numbers: catastrophic cancellation (§2.3). Use **Welford's online algorithm** instead. It is stable and single-pass.

**Steps:** (1) Implement the naive formula and show that it fails. (2) Implement Welford. (3) Compare both with `statistics.variance` from the standard library.

:::answer Full solution with explanation
```python
import math, statistics

def naive_var(xs):
    n = len(xs)
    s, s2 = sum(xs), sum(x * x for x in xs)
    return (s2 - s * s / n) / (n - 1)

def welford(xs):
    n, mean, m2 = 0, 0.0, 0.0
    for x in xs:
        n += 1
        delta = x - mean
        mean += delta / n
        m2 += delta * (x - mean)
    var = m2 / (n - 1) if n > 1 else float("nan")
    return {"n": n, "mean": mean, "var": var, "std": math.sqrt(var),
            "min": min(xs), "max": max(xs)}

data = [1e9 + 4, 1e9 + 7, 1e9 + 13, 1e9 + 16]
print("naive    :", naive_var(data))
print("welford  :", welford(data)["var"])
print("reference:", statistics.variance(data))
```

- **L3–L6** The naive formula. With values around 1e9, `x*x` is about 1e18. Float spacing near 1e18 is 128, so the true difference (≈90) is drowned in rounding error. You may even get a negative variance.
- **L9** Welford keeps three running quantities: the count `n`, the current `mean`, and `m2`, the sum of squared deviations from the current mean.
- **L11** Increment the count first, because the update formulas use the new `n`.
- **L12** `delta` is the deviation from the *old* mean. It is a small number, so there is no cancellation.
- **L13** Update the mean incrementally: new mean = old mean + delta/n.
- **L14** `delta * (x - mean)` multiplies the deviation from the old mean by the deviation from the new mean. This is the exact incremental update of the sum of squares.
- **L15** The sample variance divides by `n − 1` (Bessel's correction). We guard `n ≤ 1`, where the variance is undefined.
- **L16–L17** Return a dict of results. `min`/`max` are separate passes for clarity; you could track them in the loop too.
- **L19–L22** The naive answer is badly wrong, while Welford matches `statistics.variance` (which uses exact fractions internally) to full precision. Expect a variance of 30.
:::

## Challenge problems

**Challenge 1: Machine epsilon by experiment.** Without `sys.float_info`, find the smallest power of two `eps` such that `1.0 + eps != 1.0`. Explain why the answer is 2⁻⁵².

:::answer Solution
```python
eps = 1.0
while 1.0 + eps / 2 != 1.0:
    eps /= 2
print(eps, eps == 2 ** -52)
import sys
print(eps == sys.float_info.epsilon)
```
- **L1** Start with `eps = 1`.
- **L2** Keep halving while adding *half* of eps still changes 1.0. We test `eps/2` so the loop stops at the last eps that still makes a difference.
- **L3** Halving a float is exact (it only decrements the exponent), so no rounding error enters the loop itself.
- **L4** Prints `2.220446049250313e-16`, which is `2**-52`.
- **Why:** a double has 52 explicit fraction bits. Near 1.0, the next representable number is `1 + 2**-52`. Adding anything below half of that rounds back to 1.0 (round-half-to-even).
:::

**Challenge 2: Integer square root without floats.** `int(math.sqrt(n))` is wrong for huge `n` (try `n = (10**20 + 1)**2`). Write `isqrt(n)` using Newton's method on integers and check it against `math.isqrt`.

:::answer Solution
```python
import math

def isqrt(n):
    if n < 0:
        raise ValueError("negative")
    if n < 2:
        return n
    x = 1 << ((n.bit_length() + 1) // 2)
    while True:
        y = (x + n // x) // 2
        if y >= x:
            return x
        x = y

n = (10**20 + 1) ** 2
print(int(math.sqrt(n)) == 10**20 + 1)
print(isqrt(n) == 10**20 + 1 == math.isqrt(n))
```
- **L4–L7** Handle the edge cases: negative input is invalid, and 0 and 1 are their own roots.
- **L8** Initial guess: `2**ceil(bits/2)`, which is guaranteed to be ≥ √n. Newton's method then decreases monotonically.
- **L10** The integer Newton step `x ← (x + n//x)//2`. It uses only exact integer arithmetic, so it has no float rounding.
- **L11–L12** Once the sequence stops decreasing, `x` is ⌊√n⌋. This is the standard convergence proof for integer Newton iteration.
- **L16** Converting a 140-bit integer to a 53-bit float loses digits, so the float `sqrt` is off. Prints `False`.
- **L17** Our exact version agrees with `math.isqrt`. Prints `True`.
:::

**Challenge 3: Truthiness puzzle.** Predict the output, then explain each result: `print([] == False, bool([]) == False, None == 0, 0 == False, "" is "")`.

:::answer Solution
```python
print([] == False)        # False
print(bool([]) == False)  # True
print(None == 0)          # False
print(0 == False)         # True
a = ""
b = ""
print(a is b)             # True in CPython (implementation detail)
```
- **L1** `==` does not convert to bool. A list is never equal to a bool, so `False`. *Falsy* does not mean *equal to False*.
- **L2** After an explicit `bool()`, we compare `False == False`, which is `True`.
- **L3** `None` equals only itself.
- **L4** `False` *is* the integer 0 (bool subclasses int), so they are equal.
- **L5–L7** CPython caches the empty string as a singleton, so both names refer to one object. This is an **implementation detail**: never rely on `is` for strings or numbers. Module 5 explains interning.
:::
