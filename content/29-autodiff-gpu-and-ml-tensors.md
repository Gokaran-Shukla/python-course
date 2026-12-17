---
title: Autodiff, GPUs & Tensor Frameworks
part: Part V · Scientific Python in Practice
focus: ★★★ Core focus (researcher level)
time: 9 h
summary: How automatic differentiation works (forward vs reverse mode, computational graphs) by building a reverse-mode engine from scratch; training a neural network with only NumPy; the tensor frameworks (PyTorch, JAX) and their mental models — autograd, jit, vmap, devices; GPU computing with CuPy and when GPUs actually help; numerical precision, reproducibility and memory on accelerators; physics-informed uses of autodiff (forces from energies, fitting models through solvers).
---

Gradients power machine learning, but also force fields (F = −∇E), sensitivity analysis, inverse design and parameter fitting through simulators. This module builds autodiff from first principles — so the frameworks stop being magic — and then maps the ideas onto PyTorch, JAX and GPUs.

:::note Running the examples
Everything except the PyTorch/JAX/CuPy snippets (marked not-runnable) runs in your browser with NumPy. The framework snippets are exact, current code to run on your own machine or cluster.
:::

## 29.1 Three ways to get a derivative

| Method | Idea | Cost / accuracy |
|---|---|---|
| Symbolic | manipulate formulas (SymPy) | exact, but expressions swell; no loops/ifs |
| Finite differences | (f(x+h) − f(x−h)) / 2h | 2 evaluations **per input**; truncation vs rounding error |
| **Automatic differentiation** | apply the chain rule to each elementary operation as the program runs | exact to rounding; cost a small multiple of one evaluation |

```python
import numpy as np

f = lambda x: np.sin(x) * np.exp(-x / 3)
df = lambda x: np.cos(x) * np.exp(-x / 3) - np.sin(x) * np.exp(-x / 3) / 3
x0 = 1.3
for h in [1e-1, 1e-3, 1e-5, 1e-8, 1e-11, 1e-13]:
    fd = (f(x0 + h) - f(x0 - h)) / (2 * h)
    print(f"h={h:.0e}  error={abs(fd - df(x0)):.1e}")
```

The error first drops (truncation ∝ h²), then rises again (rounding ∝ ε/h). The best h ≈ ε^(1/3) ≈ 10⁻⁵ gives ~10 correct digits at most. Autodiff has no step size and is exact to rounding.

:::quiz single
Why does the central-difference error grow again for very small h?
- [ ] Truncation error increases as h shrinks
- [x] f(x+h) and f(x−h) become nearly equal, so their difference suffers catastrophic cancellation; rounding error ∝ ε/h grows
- [ ] NumPy cannot represent small h
- [ ] sin is inaccurate near 1.3
> Module 2's floating-point lessons in action.
:::

## 29.2 Forward mode with dual numbers

Carry (value, derivative) pairs through the computation: a + bε with ε² = 0. Every operation applies its derivative rule.

```python
import math

class Dual:
    __slots__ = ("v", "d")
    def __init__(self, v, d=0.0):
        self.v, self.d = v, d
    def __add__(self, o):
        o = o if isinstance(o, Dual) else Dual(o)
        return Dual(self.v + o.v, self.d + o.d)
    __radd__ = __add__
    def __mul__(self, o):
        o = o if isinstance(o, Dual) else Dual(o)
        return Dual(self.v * o.v, self.d * o.v + self.v * o.d)       # product rule
    __rmul__ = __mul__
    def __truediv__(self, o):
        o = o if isinstance(o, Dual) else Dual(o)
        return Dual(self.v / o.v, (self.d * o.v - self.v * o.d) / o.v ** 2)

def sin(x): return Dual(math.sin(x.v), math.cos(x.v) * x.d)
def exp(x): return Dual(math.exp(x.v), math.exp(x.v) * x.d)

y = sin(Dual(1.3, 1.0)) * exp(Dual(1.3, 1.0) / -3)               # seed dx/dx = 1
print(y.v, y.d)
print(math.cos(1.3) * math.exp(-1.3 / 3) - math.sin(1.3) * math.exp(-1.3 / 3) / 3)
```

Forward mode costs one pass **per input direction**. Great for few inputs and many outputs (Jacobian columns); poor for a loss of a million parameters.

:::quiz single
A neural network has 10⁶ parameters and one scalar loss. Which mode computes the full gradient in about one forward+backward pass?
- [ ] Forward mode
- [x] Reverse mode (backpropagation)
- [ ] Finite differences
- [ ] Symbolic differentiation
> Reverse mode costs O(1) passes per **output**; forward mode costs O(1) per **input**.
:::

## 29.3 Reverse mode: build a tiny autograd engine

Record the computation as a graph of nodes. Each node remembers its parents and the local derivative. `backward()` walks the graph in **reverse topological order**, accumulating `grad` (the adjoint ∂L/∂node) with the chain rule.

```python
import math

class Value:
    def __init__(self, data, parents=(), op=""):
        self.data, self.grad = float(data), 0.0
        self._parents, self._op = parents, op
        self._backward = lambda: None

    def __add__(self, other):
        other = other if isinstance(other, Value) else Value(other)
        out = Value(self.data + other.data, (self, other), "+")
        def _backward():
            self.grad += out.grad
            other.grad += out.grad
        out._backward = _backward
        return out

    def __mul__(self, other):
        other = other if isinstance(other, Value) else Value(other)
        out = Value(self.data * other.data, (self, other), "*")
        def _backward():
            self.grad += other.data * out.grad
            other.grad += self.data * out.grad
        out._backward = _backward
        return out

    def __pow__(self, k):
        out = Value(self.data ** k, (self,), f"**{k}")
        def _backward():
            self.grad += k * self.data ** (k - 1) * out.grad
        out._backward = _backward
        return out

    def exp(self):
        out = Value(math.exp(self.data), (self,), "exp")
        def _backward():
            self.grad += out.data * out.grad
        out._backward = _backward
        return out

    def tanh(self):
        t = math.tanh(self.data)
        out = Value(t, (self,), "tanh")
        def _backward():
            self.grad += (1 - t * t) * out.grad
        out._backward = _backward
        return out

    __radd__ = __add__
    __rmul__ = __mul__
    def __neg__(self): return self * -1
    def __sub__(self, o): return self + (-o if isinstance(o, Value) else Value(-o))
    def __truediv__(self, o): return self * (o if isinstance(o, Value) else Value(o)) ** -1

    def backward(self):
        order, seen = [], set()
        def visit(v):
            if id(v) not in seen:
                seen.add(id(v))
                for p in v._parents:
                    visit(p)
                order.append(v)
        visit(self)
        self.grad = 1.0
        for v in reversed(order):
            v._backward()

x, y = Value(1.5), Value(-0.7)
f = (x * y + x.exp()).tanh() + x ** 2 / y
f.backward()
print(f"f = {f.data:.6f}, df/dx = {x.grad:.6f}, df/dy = {y.grad:.6f}")
h = 1e-6
F = lambda a, b: math.tanh(a * b + math.exp(a)) + a ** 2 / b
print(f"finite diff: {(F(1.5 + h, -0.7) - F(1.5 - h, -0.7)) / (2 * h):.6f}, {(F(1.5, -0.7 + h) - F(1.5, -0.7 - h)) / (2 * h):.6f}")
```

```python viz
class Node:
    def __init__(self, val, parents):
        self.val = val
        self.parents = parents
        self.grad = 0.0

a = Node(2.0, ())
b = Node(3.0, ())
c = Node(a.val * b.val, (a, b))
c.grad = 1.0
a.grad += b.val * c.grad
b.grad += a.val * c.grad
```

Key points:

- **`+=` in every backward rule**: a node used twice receives gradient contributions from both uses (multivariable chain rule).
- **Topological order** guarantees a node's `grad` is complete before it propagates to its parents.
- Memory: the graph keeps every intermediate value alive until `backward()` — why training large models is memory-bound (and why "gradient checkpointing" recomputes instead of storing).

:::quiz single
Why do the backward functions use `self.grad += ...` instead of `self.grad = ...`?
- [ ] For speed
- [x] A value may feed several operations; its total derivative is the **sum** of contributions along all paths
- [ ] Because grad starts at 1
- [ ] To avoid recursion
> e.g. for f = x·x, both operands are the same node and each contributes x.
:::

:::quiz multi
Which statements about reverse-mode autodiff are true?
- [x] It requires storing (or recomputing) intermediate values from the forward pass
- [x] Its cost for one scalar output is a small constant multiple of the forward pass, independent of the number of inputs
- [ ] It approximates derivatives with a step size
- [x] Gradients must be reset (zeroed) between independent backward passes, or they accumulate
> Forgetting `optimizer.zero_grad()` is the PyTorch version of the last point.
:::

## 29.4 A neural network in pure NumPy

Frameworks vectorize the same chain rule over tensors. Here is a two-layer network with hand-derived backprop — the exact computation PyTorch automates.

```python
import numpy as np

rng = np.random.default_rng(0)
X = rng.uniform(-np.pi, np.pi, (512, 1))
Y = np.sin(X) + 0.3 * np.sin(3 * X)                       # target function

H = 32
W1 = rng.normal(0, 1.0, (1, H)); b1 = np.zeros(H)
W2 = rng.normal(0, 1 / np.sqrt(H), (H, 1)); b2 = np.zeros(1)
lr = 0.05
for epoch in range(3001):
    z1 = X @ W1 + b1                    # forward
    a1 = np.tanh(z1)
    pred = a1 @ W2 + b2
    loss = np.mean((pred - Y) ** 2)

    g_pred = 2 * (pred - Y) / len(X)    # backward: dL/dpred
    g_W2 = a1.T @ g_pred
    g_b2 = g_pred.sum(0)
    g_a1 = g_pred @ W2.T
    g_z1 = g_a1 * (1 - a1 ** 2)         # tanh'
    g_W1 = X.T @ g_z1
    g_b1 = g_z1.sum(0)

    for p, g in ((W1, g_W1), (b1, g_b1), (W2, g_W2), (b2, g_b2)):
        p -= lr * g                     # in-place SGD update
    if epoch % 1000 == 0:
        print(f"epoch {epoch:4d}  loss {loss:.5f}")

Xt = np.linspace(-np.pi, np.pi, 5)[:, None]
print(np.c_[Xt, np.tanh(Xt @ W1 + b1) @ W2 + b2, np.sin(Xt) + 0.3 * np.sin(3 * Xt)].round(3))
```

Plain SGD with a fixed step captures the sin x part but struggles with the faster sin 3x component (the loss plateaus around 0.02, and a larger learning rate diverges). That is exactly why practical training uses adaptive optimizers such as Adam — compare the PyTorch version below.

:::quiz single
In the backward pass, why is `g_W1 = X.T @ g_z1`?
- [ ] It is a convention
- [x] z1 = X·W1 + b1, so ∂L/∂W1 = Xᵀ·(∂L/∂z1) — the matrix form of the chain rule summed over the batch
- [ ] To transpose the output
- [ ] Because tanh is odd
> Every linear layer's weight gradient is (input)ᵀ × (upstream gradient).
:::

## 29.5 PyTorch and JAX: the mental models

**PyTorch** — eager execution, dynamic graph recorded as you run; tensors carry `requires_grad`, `.backward()` fills `.grad`.

```python norun
import torch

device = "cuda" if torch.cuda.is_available() else "cpu"
torch.manual_seed(0)
X = torch.linspace(-3.14, 3.14, 512, device=device).unsqueeze(1)
Y = torch.sin(X) + 0.3 * torch.sin(3 * X)
model = torch.nn.Sequential(torch.nn.Linear(1, 32), torch.nn.Tanh(), torch.nn.Linear(32, 1)).to(device)
opt = torch.optim.Adam(model.parameters(), lr=1e-2)
for epoch in range(2000):
    opt.zero_grad()                      # clear accumulated grads
    loss = torch.mean((model(X) - Y) ** 2)
    loss.backward()                      # reverse-mode autodiff through the recorded graph
    opt.step()
print(loss.item())

# forces from an energy model: F = -dE/dR
R = torch.randn(10, 3, requires_grad=True)
E = (1 / torch.pdist(R) ** 12 - 1 / torch.pdist(R) ** 6).sum() * 4
F = -torch.autograd.grad(E, R)[0]
with torch.no_grad():                    # inference: no graph, less memory
    yhat = model(X)
```

**JAX** — NumPy-like API with *composable function transformations* on pure functions: `grad`, `jit` (XLA compilation), `vmap` (auto-vectorization), `pmap`/sharding (multi-device).

```python norun
import jax, jax.numpy as jnp

def energy(R):                                   # pure function: no side effects, no in-place mutation
    r2 = jnp.sum((R[:, None] - R[None, :]) ** 2, -1) + jnp.eye(R.shape[0])   # r^2; no sqrt -> no NaN gradient on the diagonal
    return 4 * jnp.sum(jnp.triu(r2 ** -6 - r2 ** -3, 1))                  # each pair once

forces = jax.jit(lambda R: -jax.grad(energy)(R))  # compiled gradient
key = jax.random.PRNGKey(0)                       # explicit, splittable RNG state
R = jax.random.normal(key, (10, 3)) * 2
print(forces(R).shape)
batched = jax.vmap(energy)                        # energies of many configurations at once
hessian = jax.hessian(energy)                     # second derivatives compose freely
```

| | PyTorch | JAX |
|---|---|---|
| Style | object-oriented modules, mutable tensors | functional, immutable arrays |
| Graph | dynamic (recorded each run) | traced & compiled with `jit` |
| Gradients | `.backward()` / `autograd.grad` | `grad(f)` returns a function |
| Randomness | global seeded generator | explicit keys (`split`) |
| Strengths | ecosystem, flexibility | composable transforms, scientific computing, TPUs |

:::quiz multi
Which statements about JAX are correct?
- [x] `jax.grad(f)` returns a new function computing the gradient of f
- [x] Functions under `jit` should be pure: side effects such as `print` or appending to a global list happen only during tracing
- [ ] JAX arrays can be modified in place with `x[0] = 1`
- [x] `vmap` vectorizes a function written for one example over a batch dimension
> JAX uses `x.at[0].set(1)` which returns a new array.
:::

## 29.6 GPUs: when they help and how to use them

A GPU has thousands of simple cores and very high memory bandwidth — excellent for large, regular, data-parallel array operations; poor for small, branchy or serial work. The costs to remember:

- **Transfer**: host↔device copies over PCIe are slow (~10–30 GB/s vs ~1–3 TB/s on-device). Keep data on the GPU.
- **Launch overhead**: each kernel launch costs microseconds; tiny arrays never amortize it.
- **Asynchrony**: GPU calls return before the work finishes — synchronize before timing.
- **Precision**: consumer GPUs are far faster in float32 than float64; ML uses float32/bfloat16, while many physics codes need float64.

**CuPy** is a drop-in NumPy for NVIDIA GPUs:

```python norun
import numpy as np
import cupy as cp

H_cpu = np.random.rand(4096, 4096)
H = cp.asarray(H_cpu)                           # host -> device (do this once)
H = (H + H.T) / 2
w, v = cp.linalg.eigh(H)                        # runs on the GPU (cuSOLVER)
cp.cuda.Stream.null.synchronize()               # wait before stopping a timer
w_host = cp.asnumpy(w)                          # device -> host only for the final result

def kernel_agnostic(x):
    xp = cp.get_array_module(x)                  # write code once for NumPy and CuPy
    return xp.sum(xp.exp(-x ** 2))

with cp.cuda.Device(0):
    mem = cp.get_default_memory_pool()
    print(mem.used_bytes() / 1e9, "GB in use")
```

Quick decision guide:

```python
def gpu_worth_it(n_elements, ops_per_element, transfers_per_step, dtype_bytes=8):
    cpu = n_elements * ops_per_element / 5e10                              # ~50 GFLOP/s effective CPU
    gpu = n_elements * ops_per_element / 5e12 + 10e-6                     # ~5 TFLOP/s + launch overhead
    xfer = transfers_per_step * n_elements * dtype_bytes / 15e9            # PCIe ~15 GB/s
    return cpu, gpu + xfer

for n, ops, tr in [(1_000, 10, 1), (10_000_000, 100, 0), (10_000_000, 2, 2), (4096 ** 2, 4096, 0)]:
    c, g = gpu_worth_it(n, ops, tr)
    print(f"n={n:>10,} ops/elem={ops:>5} transfers={tr}: CPU {c:.2e} s, GPU {g:.2e} s -> {'GPU' if g < c else 'CPU'}")
```

These are order-of-magnitude assumptions, not benchmarks — but they show the pattern: **high arithmetic intensity, data resident on the device → GPU wins; small or transfer-bound work → CPU wins.** Always measure on your hardware.

:::quiz multi
A GPU version of your code is *slower* than NumPy. Plausible causes?
- [x] Arrays are copied host↔device every iteration
- [x] Arrays are small, so kernel-launch overhead dominates
- [x] The timing did not synchronize, or includes one-time compilation/initialization
- [ ] GPUs are always faster than CPUs for linear algebra
> Profile with Nsight Systems (`nsys`) / Nsight Compute or framework profilers before optimizing.
:::

## 29.7 Precision, reproducibility and memory on accelerators

- **Mixed precision**: compute in float16/bfloat16, keep master weights and reductions in float32. Fine for ML; dangerous for ill-conditioned physics (Module 2: bfloat16 has a relative error up to ~4×10⁻³, i.e. about 2 significant digits).
- **Non-determinism**: parallel reductions in different orders give different rounding (floating-point addition is not associative). Seed everything (`torch.manual_seed`, explicit JAX keys), enable deterministic algorithms (`torch.use_deterministic_algorithms(True)`), and expect bitwise differences across hardware anyway.
- **Memory**: activations stored for backprop usually dominate. Reduce with smaller batches, gradient checkpointing, mixed precision, `torch.no_grad()` for inference.

```python
import numpy as np

rng = np.random.default_rng(0)
x = rng.normal(size=1_000_000).astype(np.float32)
s_fwd = np.float32(0)
for chunk in np.array_split(x, 64):                 # a different "parallel" reduction order
    s_fwd += chunk.sum()
print("float32 sum, two orders:", x.sum(), s_fwd, " float64:", x.astype(np.float64).sum())
print("bfloat16 eps (7+1 bits):", 2.0 ** -7, " float32 eps:", np.finfo(np.float32).eps)
```

:::quiz single
Two runs of the same GPU training script with the same seed give slightly different losses after 1000 steps. Most likely reason?
- [ ] A bug in Python
- [x] Non-deterministic parallel reductions/atomic operations change the rounding order, and tiny differences grow through training
- [ ] The seed was ignored entirely
- [ ] GPUs use random arithmetic
> Use deterministic modes when you need bitwise reproducibility, at some speed cost.
:::

## Practice exercises (auto-graded)

Write code in the editor and press **▶ Run tests** — tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

:::exercise Gradient check
Write `grad_check(f, grad, x, h=1e-6)` returning the **maximum relative error** between the analytic gradient `grad(x)` (a NumPy array, same shape as `x`) and a central finite-difference gradient computed one component at a time. Relative error per component: |a − n| / max(|a| + |n|, 1e-12).
```python starter
import numpy as np

def grad_check(f, grad, x, h=1e-6):
    return 0.0
```
```python solution
import numpy as np

def grad_check(f, grad, x, h=1e-6):
    x = np.asarray(x, dtype=float)
    a = np.asarray(grad(x), dtype=float)
    n = np.zeros_like(x)
    for i in range(x.size):
        e = np.zeros_like(x)
        e.flat[i] = h
        n.flat[i] = (f(x + e) - f(x - e)) / (2 * h)
    return float(np.max(np.abs(a - n) / np.maximum(np.abs(a) + np.abs(n), 1e-12)))
```
```python tests
import numpy as np
f = lambda x: np.sum(np.sin(x) * x ** 2)
good = lambda x: np.cos(x) * x ** 2 + 2 * x * np.sin(x)
bad = lambda x: np.cos(x) * x ** 2
x = np.array([0.3, -1.2, 2.0])
assert grad_check(f, good, x) < 1e-7
assert grad_check(f, bad, x) > 1e-2, "a wrong gradient must give a large error"
assert grad_check(lambda x: np.sum(x ** 3), lambda x: 3 * x ** 2, np.ones((2, 2))) < 1e-7
```
:::

:::exercise Extend the autograd engine
Using a minimal reverse-mode engine, implement `Var` with `__add__`, `__mul__`, `sin()` and `backward()`, such that for f = sin(x·y) + x, after `f.backward()`, `x.grad` = y·cos(xy) + 1 and `y.grad` = x·cos(xy). Gradients must accumulate correctly when a variable is used more than once.
```python starter
import math

class Var:
    def __init__(self, v):
        self.v, self.grad = v, 0.0
    def backward(self):
        pass
```
```python solution
import math

class Var:
    def __init__(self, v, parents=()):
        self.v, self.grad = float(v), 0.0
        self.parents = parents            # tuple of (parent, local_derivative)
    def __add__(self, o):
        o = o if isinstance(o, Var) else Var(o)
        return Var(self.v + o.v, ((self, 1.0), (o, 1.0)))
    def __mul__(self, o):
        o = o if isinstance(o, Var) else Var(o)
        return Var(self.v * o.v, ((self, o.v), (o, self.v)))
    def sin(self):
        return Var(math.sin(self.v), ((self, math.cos(self.v)),))
    def backward(self):
        order, seen = [], set()
        def visit(n):
            if id(n) not in seen:
                seen.add(id(n))
                for p, _ in n.parents:
                    visit(p)
                order.append(n)
        visit(self)
        self.grad = 1.0
        for n in reversed(order):
            for p, local in n.parents:
                p.grad += local * n.grad
```
```python tests
import math
x, y = Var(0.7), Var(-1.3)
f = (x * y).sin() + x
f.backward()
assert abs(f.v - (math.sin(0.7 * -1.3) + 0.7)) < 1e-12
assert abs(x.grad - (-1.3 * math.cos(0.7 * -1.3) + 1)) < 1e-12, x.grad
assert abs(y.grad - (0.7 * math.cos(0.7 * -1.3))) < 1e-12, y.grad
z = Var(3.0)
g = z * z + z
g.backward()
assert abs(z.grad - 7.0) < 1e-12, "d(z^2 + z)/dz = 2z + 1 = 7"
```
:::

## Module project: fit a potential by differentiating through a simulation

**Goal.** "Differentiable physics": learn the parameters of a model by differentiating a loss *through* a numerical solver. Reference data: the trajectory of a particle in an unknown anharmonic potential V(x) = ½k x² + ¼g x⁴, integrated with velocity Verlet. Starting from wrong (k, g), (1) write the simulator, (2) compute the gradient of the trajectory mismatch with respect to (k, g) by **forward-mode** sensitivities propagated alongside the state (exact derivatives of the discrete integrator), (3) verify the gradient with finite differences, and (4) recover (k, g) with Gauss–Newton updates.

:::answer Full solution with explanation
```python
import numpy as np

dt, steps = 0.01, 600
k_true, g_true = 2.0, 0.5

def simulate(k, g, x0=1.2, v0=0.0, sens=False):
    x, v = x0, v0
    dx = np.zeros(2); dv = np.zeros(2)
    acc = lambda x: -k * x - g * x ** 3
    dacc = lambda x, dx: np.array([-x, -x ** 3]) + (-k - 3 * g * x ** 2) * dx
    a, da = acc(x), dacc(x, dx)
    xs, dxs = [x], [dx.copy()]
    for _ in range(steps):
        x = x + v * dt + 0.5 * a * dt ** 2
        dx = dx + dv * dt + 0.5 * da * dt ** 2
        a_new, da_new = acc(x), dacc(x, dx)
        v = v + 0.5 * (a + a_new) * dt
        dv = dv + 0.5 * (da + da_new) * dt
        a, da = a_new, da_new
        xs.append(x); dxs.append(dx.copy())
    return (np.array(xs), np.array(dxs)) if sens else np.array(xs)

rng = np.random.default_rng(0)
data = simulate(k_true, g_true) + rng.normal(0, 0.005, steps + 1)

def loss_and_grad(p):
    xs, J = simulate(*p, sens=True)
    r = xs - data
    return 0.5 * np.mean(r ** 2), J.T @ r / r.size, r, J

p = np.array([1.0, 1.5])
L, grad, _, _ = loss_and_grad(p)
h = 1e-6
fd = [(loss_and_grad(p + h * e)[0] - loss_and_grad(p - h * e)[0]) / (2 * h) for e in np.eye(2)]
print("analytic grad:", grad.round(8), " finite diff:", np.round(fd, 8))

for it in range(12):
    L, grad, r, J = loss_and_grad(p)
    step = np.linalg.solve(J.T @ J + 1e-8 * np.eye(2), J.T @ r)
    p = p - step
    if it % 3 == 0 or it == 11:
        print(f"iter {it:2d}  loss {L:.3e}  k = {p[0]:.4f}  g = {p[1]:.4f}")
print("true:", k_true, g_true)
```

- **L3–L4** Time step, number of steps and the true (hidden) parameters.
- **L6–L8** The simulator state is (x, v); alongside it we carry **sensitivities** dx = ∂x/∂(k, g) and dv = ∂v/∂(k, g), two-component vectors starting at zero (initial conditions don't depend on the parameters).
- **L9–L10** Acceleration a(x) = −kx − gx³, and its total derivative with respect to (k, g): the explicit part (−x, −x³) plus ∂a/∂x · dx (chain rule through the state). This is forward-mode autodiff written by hand for the integrator.
- **L11–L12** Initial acceleration and the trajectory/sensitivity history.
- **L13–L20** Velocity Verlet: position update, new acceleration, velocity update with the averaged acceleration. Each line has a sensitivity twin obtained by differentiating it — so the derivatives are **exact for the discrete scheme**, not the continuous ODE.
- **L21** Return the trajectory, and optionally the Jacobian J[t] = ∂x_t/∂(k, g) (shape 601 × 2).
- **L23–L24** Noisy "experimental" data from the true parameters.
- **L26–L29** Loss L = ½·mean(r²) with residual r = x(p) − data; its gradient is Jᵀr/N (chain rule through the residuals).
- **L31–L35** Gradient check at a wrong starting point: analytic and finite-difference gradients agree to ~8 digits — always do this before trusting a hand-written derivative.
- **L37–L42** Gauss–Newton: linearize x(p + δ) ≈ x(p) + Jδ and solve the 2×2 normal equations (with a tiny damping) for the step. With exact Jacobians it converges in a handful of iterations to k ≈ 2.0, g ≈ 0.5 (up to the noise).
- Frameworks automate exactly this: in JAX, `jax.jacfwd(simulate)` or `jax.grad(loss)` through a `lax.scan` loop gives the same numbers; reverse mode would be preferable with many parameters.
:::

## Challenge problems

**Challenge 1 — Jacobian–vector vs vector–Jacobian.** For f(x) = A·tanh(x) with A of shape (3, 1000), compute the full Jacobian by (a) 1000 forward-mode JVPs and (b) 3 reverse-mode VJPs, both analytically with NumPy, and confirm they agree. Explain the cost difference.

:::answer Solution
```python
import numpy as np

rng = np.random.default_rng(0)
A = rng.normal(size=(3, 1000))
x = rng.normal(size=1000)
d = 1 - np.tanh(x) ** 2

jvp = lambda v: A @ (d * v)
vjp = lambda u: (A.T @ u) * d

J_fwd = np.column_stack([jvp(e) for e in np.eye(1000)])
J_rev = np.vstack([vjp(e) for e in np.eye(3)])
print(J_fwd.shape, np.allclose(J_fwd, J_rev))
```
- **L4–L6** A map from 1000 inputs to 3 outputs; d is tanh′ at x (the diagonal of ∂tanh/∂x).
- **L8** A JVP pushes an input direction v forward: J·v = A·(d ⊙ v) — one forward pass gives one **column**.
- **L9** A VJP pulls an output direction u back: uᵀJ = (Aᵀu) ⊙ d — one reverse pass gives one **row**.
- **L11–L12** 1000 JVPs (one per input basis vector) vs 3 VJPs (one per output) build the same 3×1000 Jacobian.
- **L13** Prints `(3, 1000) True`. Reverse mode wins when outputs ≪ inputs (losses, energies); forward mode when inputs ≪ outputs.
:::

**Challenge 2 — Forces by autodiff.** Using the `Value` engine of §29.3 (re-declared compactly), compute the Lennard-Jones energy of three atoms in 2-D and the forces as −∂E/∂coordinates; verify that the total force is zero (Newton's third law).

:::answer Solution
```python
import math

class V:
    def __init__(s, d, p=(), g=None): s.d, s.g, s.p, s.gf = float(d), 0.0, p, g
    def __add__(s, o): o = o if isinstance(o, V) else V(o); return V(s.d + o.d, (s, o), lambda u: (u, u))
    def __mul__(s, o): o = o if isinstance(o, V) else V(o); return V(s.d * o.d, (s, o), lambda u: (u * o.d, u * s.d))
    def __pow__(s, k): return V(s.d ** k, (s,), lambda u: (u * k * s.d ** (k - 1),))
    def __sub__(s, o): return s + o * -1
    def backward(s):
        order, seen = [], set()
        def visit(n):
            if id(n) not in seen:
                seen.add(id(n)); [visit(q) for q in n.p]; order.append(n)
        visit(s); s.g = 1.0
        for n in reversed(order):
            if n.gf:
                for q, gq in zip(n.p, n.gf(n.g)): q.g += gq

pos = [[V(0.0), V(0.0)], [V(1.1), V(0.1)], [V(0.4), V(1.0)]]
E = V(0.0)
for i in range(3):
    for j in range(i + 1, 3):
        r2 = (pos[i][0] - pos[j][0]) ** 2 + (pos[i][1] - pos[j][1]) ** 2
        E = E + (r2 ** -6 - r2 ** -3) * 4
E.backward()
F = [[-c.g for c in atom] for atom in pos]
print(f"E = {E.d:.6f}")
print("forces:", [[round(f, 5) for f in atom] for atom in F])
print("sum of forces:", [round(sum(f[k] for f in F), 12) for k in range(2)])
```
- **L3–L17** A compact reverse-mode engine: each node stores parents and a function mapping its upstream gradient to its parents' contributions; `backward` is the same topological sweep as §29.3.
- **L19** Three atoms with differentiable coordinates.
- **L20–L24** Pair energy 4(r⁻¹² − r⁻⁶) written with r² (avoids a square root): (r²)⁻⁶ = r⁻¹².
- **L25–L26** One backward pass gives ∂E/∂ every coordinate; forces are the negatives.
- **L29** The forces sum to zero (to rounding) — translation invariance of E implies Newton's third law, a built-in consistency check on autodiff forces.
:::

**Challenge 3 — Learning-rate stability.** For gradient descent on f(x) = ½λx², show analytically and numerically that it converges iff 0 < η < 2/λ, and connect this to choosing learning rates by the largest Hessian eigenvalue.

:::answer Solution
```python
lam = 4.0
for eta in (0.1, 0.45, 0.5, 0.55):
    x = 1.0
    for _ in range(50):
        x = x - eta * lam * x
    print(f"eta={eta:<5} factor={1 - eta * lam:+.2f}  |x_50|={abs(x):.2e}")
```
- **L1** Curvature λ (the Hessian eigenvalue of this 1-D quadratic).
- **L2–L5** Each step multiplies x by (1 − ηλ), so x_n = (1 − ηλ)ⁿ x₀.
- **L6** Converges iff |1 − ηλ| < 1 ⇔ 0 < η < 2/λ = 0.5: η = 0.1 and 0.45 converge (0.45 oscillates, factor −0.8), η = 0.5 gives factor −1 (bounces forever, |x| = 1), η = 0.55 diverges. For a multivariate loss the condition uses the **largest** Hessian eigenvalue, while convergence speed is limited by the smallest — the condition number again (§26.1), and the reason adaptive optimizers (Adam) and preconditioning exist.
:::
