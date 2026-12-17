---
title: CPython Internals: Bytecode, Frames and the C Layer
part: Part IV · Expert & Research Level
focus: ★★ Expert
time: 8 h
summary: Code objects and the dis module, the stack-based evaluation loop, frames, the 3.11+ specialising adaptive interpreter, how objects and types look in C (PyObject, PyTypeObject, slots), peeking at raw memory with ctypes, and the ways to reach C (ctypes, cffi, Cython, pybind11, the C API).
---

To optimise or debug at expert level, you need to see what CPython actually executes. This module opens the hood: code objects, bytecode, the evaluation loop and the C structures behind every object.

## 18.1 Code objects and disassembly

Every function has a **code object** (`f.__code__`): immutable bytecode, constants, names and metadata. A function object = code object + globals + defaults + closure.

```python
import dis

def hypot2(x, y):
    s = x * x + y * y
    return s ** 0.5

c = hypot2.__code__
print("args:", c.co_argcount, "locals:", c.co_varnames, "consts:", c.co_consts)
print("stack size:", c.co_stacksize, "flags:", c.co_flags, "bytes of bytecode:", len(c.co_code))
dis.dis(hypot2)
```

Reading the disassembly:

- `LOAD_FAST x` pushes a local variable (fast locals live in an array indexed by position, not in a dict).
- `BINARY_OP *` pops two values, multiplies them, and pushes the result.
- `STORE_FAST s` pops into the local slot `s`.
- `RETURN_VALUE` returns the top of the stack.

Names are resolved differently depending on where they live: `LOAD_FAST` (local, an array slot), `LOAD_DEREF` (closure cell), `LOAD_GLOBAL` (module dict, then builtins), `LOAD_ATTR` (attribute lookup). That is why **locals are faster than globals**, and why hoisting `append = out.append` out of a loop used to be a classic micro-optimisation (3.11+ caches make it matter much less).

:::quiz single
Why is accessing a local variable faster than a global in CPython?
- [ ] Locals are stored in registers
- [x] Locals are indexed slots in the frame (`LOAD_FAST`); globals need dict lookups in the module and then the builtins (`LOAD_GLOBAL`)
- [ ] Globals are stored on disk
- [ ] Locals are compiled to machine code
> The compiler resolves each local name to an array index at compile time.
:::

:::quiz multi
Which are attributes of a code object?
- [x] `co_consts`
- [x] `co_varnames`
- [x] `co_code`
- [ ] `__defaults__`
> Default argument values belong to the **function** object, not the code object. Many functions can share one code object (for example, closures created in a loop).
:::

## 18.2 The evaluation loop: a stack machine

CPython's interpreter (`Python/ceval.c`, generated from `Python/bytecodes.c` since 3.12) is essentially:

```text
for (;;) {
    opcode = next_instruction();
    switch (opcode) {
        case LOAD_FAST:  value = frame->localsplus[oparg]; Py_INCREF(value); PUSH(value); break;
        case BINARY_OP:  right = POP(); left = POP(); res = binary_op(left, right, oparg); PUSH(res); ...
        case RETURN_VALUE: return POP();
        ...
    }
}
```

Each **frame** holds the instruction pointer, the value stack, the local slots and references to globals and builtins. Calling a Python function pushes a new frame. Since 3.11, frames are allocated in a contiguous per-thread "data stack" instead of as heap objects, so calls are much cheaper. A real frame object is only materialised when someone asks for it, for example `sys._getframe()` or a traceback.

Let's build a tiny stack VM to make this concrete:

```python
def run(program, env):
    stack = []
    pc = 0
    while pc < len(program):
        op, arg = program[pc]
        pc += 1
        if op == "PUSH":   stack.append(arg)
        elif op == "LOAD": stack.append(env[arg])
        elif op == "STORE": env[arg] = stack.pop()
        elif op in ("ADD", "MUL", "SUB", "LT"):
            b, a = stack.pop(), stack.pop()
            stack.append({"ADD": a + b, "MUL": a * b, "SUB": a - b, "LT": a < b}[op])
        elif op == "JUMP_IF_FALSE":
            if not stack.pop(): pc = arg
        elif op == "JUMP": pc = arg
        elif op == "PRINT": print(stack.pop())
    return env

# factorial of n with a loop: acc = 1; while 1 < n: acc = acc * n; n = n - 1
prog = [("PUSH", 1), ("STORE", "acc"),
        ("PUSH", 1), ("LOAD", "n"), ("LT", None), ("JUMP_IF_FALSE", 15),      # 2..5: loop test
        ("LOAD", "acc"), ("LOAD", "n"), ("MUL", None), ("STORE", "acc"),       # 6..9
        ("LOAD", "n"), ("PUSH", 1), ("SUB", None), ("STORE", "n"),             # 10..13
        ("JUMP", 2),                                                           # 14
        ("LOAD", "acc"), ("PRINT", None)]                                      # 15..16
run(prog, {"n": 10})
```

:::quiz single
In a stack machine, what does `BINARY_OP` (+) do?
- [ ] Adds two named variables
- [x] Pops the two topmost stack values, adds them, and pushes the result
- [ ] Adds the top value to an accumulator register
- [ ] Jumps if the sum is zero
> Stack machines need no register allocation, which makes bytecode compact and easy to compile to. The price is extra push/pop traffic.
:::

:::quiz multi
Which statements about CPython's evaluation loop are true?
- [x] Bytecode instructions push and pop operands on a per-frame value stack
- [x] `a + b` compiles to loads of `a` and `b` followed by a single `BINARY_OP` instruction
- [ ] Each Python line becomes exactly one bytecode instruction
- [x] Local variables are accessed by index (`LOAD_FAST`), which is why locals are faster than globals
> `dis.dis` shows several instructions for most lines; locals live in a fixed array in the frame.
:::

## 18.3 The specialising adaptive interpreter (3.11+)

PEP 659 made CPython 3.11 about 25% faster on average. Instructions **specialise** themselves at run time based on the types they observe. After a few executions, a generic `BINARY_OP` that always sees ints is rewritten **in place** to `BINARY_OP_ADD_INT`, and a `LOAD_ATTR` on instances of one class becomes `LOAD_ATTR_INSTANCE_VALUE` with a cached offset. If the assumption breaks (a different type shows up), the instruction **de-optimises** and adapts again.

```python
import dis

def total(xs):
    s = 0
    for x in xs:
        s = s + x
    return s

for _ in range(50):          # warm up so the specialisations kick in
    total(list(range(100)))
dis.dis(total, adaptive=True)
```

Look for names such as `BINARY_OP_ADD_INT`, `FOR_ITER_LIST` and `LOAD_FAST__LOAD_FAST` (or `LOAD_FAST_LOAD_FAST`, depending on the version). **Consequence for you:** type-stable code (the same types flowing through the same code) is faster. Mixing ints and floats in a hot loop forces de-optimisation. CPython 3.13 adds an **experimental JIT** (a copy-and-patch JIT built from these specialised micro-ops), off by default.

:::quiz multi
Which statements about the specialising interpreter are true?
- [x] Bytecode instructions are rewritten to type-specialised versions at run time
- [x] A specialisation reverts if the observed types change
- [ ] It requires type hints to work
- [x] Type-stable hot loops benefit the most
> Specialisation is driven by the observed run-time types. Annotations are ignored.
:::

:::quiz single
In CPython 3.11+, what happens when a specialised instruction such as `BINARY_OP_ADD_INT` meets operands of a different type?
- [ ] It raises TypeError
- [x] It "deoptimises" back to the generic instruction (and may re-specialise later), so semantics never change
- [ ] It silently converts the operands to int
- [ ] The whole function is recompiled to machine code
> Specialisation is a transparent speed-up guarded by type checks; correctness never depends on it.
:::

## 18.4 Objects in C: PyObject and PyTypeObject

In C, every object starts with:

```text
typedef struct _object {
    Py_ssize_t ob_refcnt;        // reference count (special encoding for immortal objects)
    PyTypeObject *ob_type;       // pointer to the type object
} PyObject;

typedef struct { PyObject ob_base; double ob_fval; } PyFloatObject;            // 24 bytes
typedef struct { PyObject ob_base; Py_ssize_t ob_size; PyObject **ob_item; Py_ssize_t allocated; } PyListObject;
```

A **type object** is a big struct of function pointers called **slots**: `tp_dealloc`, `tp_repr`, `tp_hash`, `tp_call`, `tp_getattro`, `tp_as_number->nb_add`, `tp_as_sequence->sq_length`, `tp_iter`, `tp_iternext` and so on. Your dunder methods fill these slots: defining `__add__` on a class installs a C slot wrapper that calls your Python function. When `a + b` runs, the interpreter calls `type(a)->tp_as_number->nb_add(a, b)`.

We can **read raw memory** with `ctypes` to confirm the layout. This is for exploration only: it is CPython-specific, and wrong addresses crash the process.

```python
import ctypes, sys

class PyObjectHeader(ctypes.Structure):
    _fields_ = [("ob_refcnt", ctypes.c_ssize_t), ("ob_type", ctypes.c_void_p)]

class PyFloat(ctypes.Structure):
    _fields_ = [("ob_refcnt", ctypes.c_ssize_t), ("ob_type", ctypes.c_void_p), ("ob_fval", ctypes.c_double)]

x = 3.14159
raw = PyFloat.from_address(id(x))                 # id() is the address in CPython
print("value read from memory:", raw.ob_fval)
print("type pointer == id(float):", raw.ob_type == id(float))
obj = object()
hdr = PyObjectHeader.from_address(id(obj))
before = hdr.ob_refcnt
alias = obj
print("refcount via raw memory:", before, "->", hdr.ob_refcnt)
```

:::warn Here be dragons
Writing to these fields (for example, changing an int's value) corrupts the interpreter. Since PEP 683, immortal objects such as `None` and small ints have special refcount encodings. This demonstration only shows that Python objects are ordinary C structs.
:::

:::quiz single
What actually happens when Python evaluates `a + b` for two floats?
- [ ] Python looks up `"__add__"` in a dict every time
- [x] The interpreter calls the `nb_add` slot of `float`'s type object, a C function pointer (and 3.11+ may specialise it further)
- [ ] It compiles a new machine-code function
- [ ] It converts both to strings and parses the result
> Slots make operator dispatch a pointer call. Python-level `__add__` methods on user classes are reached through slot wrappers.
:::

:::quiz multi
Which fields are present in every CPython object header (`PyObject`)?
- [x] A reference count
- [x] A pointer to the object's type
- [ ] The object's name
- [ ] A lock for the GIL
> `ob_refcnt` and `ob_type`; variable-size objects add `ob_size` (PyVarObject).
:::

## 18.5 Reaching C: ctypes, cffi, Cython, pybind11 and the C API

| Tool | You write | Best for |
|---|---|---|
| `ctypes` (stdlib) | Python declarations of C signatures | calling existing shared libraries quickly, no compiler |
| `cffi` | C declarations as strings | cleaner FFI to C libraries, works well with PyPy |
| **Cython** | Python plus C type declarations (`.pyx`) | speeding up numerical loops, wrapping C |
| **pybind11** / nanobind | C++ | exposing C++ classes and functions with STL/Eigen support |
| C API | C | full control (as in NumPy's core); verbose, refcounts are manual |
| Numba | Python with `@njit` | JIT-compiling numeric loops with no build step (Module 21) |

```python norun
# ctypes: call the C library's `cos` and `qsort` (Linux/macOS)
import ctypes, ctypes.util
libm = ctypes.CDLL(ctypes.util.find_library("m"))
libm.cos.argtypes, libm.cos.restype = [ctypes.c_double], ctypes.c_double
print(libm.cos(0.0))

libc = ctypes.CDLL(ctypes.util.find_library("c"))
arr = (ctypes.c_int * 5)(5, 1, 4, 2, 3)
CMP = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.POINTER(ctypes.c_int), ctypes.POINTER(ctypes.c_int))
libc.qsort(arr, len(arr), ctypes.sizeof(ctypes.c_int), CMP(lambda a, b: a[0] - b[0]))
print(list(arr))
```

A minimal C-API extension, for orientation. You compile it with a `setup.py` or `pyproject.toml` build backend:

```text
#define PY_SSIZE_T_CLEAN
#include <Python.h>

static PyObject* fastsum(PyObject* self, PyObject* args) {
    PyObject *seq;
    if (!PyArg_ParseTuple(args, "O", &seq)) return NULL;          // NULL = an exception is set
    PyObject *fast = PySequence_Fast(seq, "expected a sequence");  // NEW reference
    if (!fast) return NULL;
    double total = 0;
    Py_ssize_t n = PySequence_Fast_GET_SIZE(fast);
    PyObject **items = PySequence_Fast_ITEMS(fast);                // borrowed references
    for (Py_ssize_t i = 0; i < n; i++) total += PyFloat_AsDouble(items[i]);
    Py_DECREF(fast);                                               // release what we own
    if (PyErr_Occurred()) return NULL;
    return PyFloat_FromDouble(total);                              // NEW reference to the caller
}
static PyMethodDef methods[] = {{"fastsum", fastsum, METH_VARARGS, "Sum floats."}, {NULL}};
static struct PyModuleDef mod = {PyModuleDef_HEAD_INIT, "fast", NULL, -1, methods};
PyMODINIT_FUNC PyInit_fast(void) { return PyModule_Create(&mod); }
```

Every C-API function documents whether it returns a **new** reference (you must `Py_DECREF` it) or a **borrowed** one (you must not). Getting that wrong causes leaks or crashes, which is why most people prefer Cython or pybind11.

:::quiz single
In the CPython C API, what must you do with a *new reference* returned by a function?
- [ ] Nothing; it is borrowed
- [x] Eventually release it with `Py_DECREF` (or hand ownership to someone else, such as by returning it)
- [ ] Call `free()` on it
- [ ] Copy it with `memcpy`
> Ownership discipline is the core of C-API programming. Tools such as Cython automate it.
:::

:::quiz single
You need to call a small existing C library function from Python with no compiler available on the target machine. Which tool fits best?
- [x] `ctypes` (load the shared library and declare argument/return types)
- [ ] Cython
- [ ] pybind11
- [ ] Writing a C extension with the CPython C API
> Cython, pybind11 and the C API all need compilation; ctypes works at runtime with a prebuilt `.so`/`.dll`.
:::

## Practice exercises (auto-graded)

Write the code in the editor and press **▶ Run tests**. The tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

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

## Module project: compile Python expressions to your own VM

**Goal.** Write a small compiler that takes Python **expressions and assignments** (numbers, names, `+ - * / **`, comparisons, unary minus), parses them with the `ast` module, and emits instructions for a stack VM, extending §18.2. Then run programs, and compare your instruction count with CPython's `dis` for the same source.

:::answer Full solution with explanation
```python
import ast, dis, operator

BINOPS = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul,
          ast.Div: operator.truediv, ast.Pow: operator.pow}
CMPOPS = {ast.Lt: operator.lt, ast.Gt: operator.gt, ast.Eq: operator.eq}

class Compiler(ast.NodeVisitor):
    def __init__(self):
        self.code = []

    def emit(self, op, arg=None):
        self.code.append((op, arg))

    def visit_Module(self, node):
        for stmt in node.body:
            self.visit(stmt)

    def visit_Assign(self, node):
        self.visit(node.value)
        self.emit("STORE", node.targets[0].id)

    def visit_Expr(self, node):
        self.visit(node.value)
        self.emit("PRINT")

    def visit_Constant(self, node):
        self.emit("PUSH", node.value)

    def visit_Name(self, node):
        self.emit("LOAD", node.id)

    def visit_BinOp(self, node):
        self.visit(node.left)
        self.visit(node.right)
        self.emit("BINOP", BINOPS[type(node.op)])

    def visit_UnaryOp(self, node):
        if not isinstance(node.op, ast.USub):
            raise SyntaxError("only unary minus is supported")
        self.visit(node.operand)
        self.emit("NEG")

    def visit_Compare(self, node):
        if len(node.ops) != 1:
            raise SyntaxError("chained comparisons not supported")
        self.visit(node.left)
        self.visit(node.comparators[0])
        self.emit("BINOP", CMPOPS[type(node.ops[0])])

    def generic_visit(self, node):
        raise SyntaxError(f"unsupported syntax: {type(node).__name__}")

def execute(code, env=None):
    env, stack = dict(env or {}), []
    for op, arg in code:
        if op == "PUSH": stack.append(arg)
        elif op == "LOAD": stack.append(env[arg])
        elif op == "STORE": env[arg] = stack.pop()
        elif op == "BINOP":
            b, a = stack.pop(), stack.pop()
            stack.append(arg(a, b))
        elif op == "NEG": stack.append(-stack.pop())
        elif op == "PRINT": print(" ->", stack.pop())
    return env

src = """
g = 9.81
t = 2.5
h = -(g * t ** 2) / 2 + 100
h
h > 0
"""
comp = Compiler()
comp.visit(ast.parse(src))
for i, ins in enumerate(comp.code[:6]):
    print(i, ins[0], ins[1].__name__ if callable(ins[1]) else ins[1])
env = execute(comp.code)
cpython_ops = [i for i in dis.get_instructions(compile(src, "<s>", "exec")) if i.opname not in ("RESUME", "CACHE", "NOP")]
print(f"our VM: {len(comp.code)} instructions; CPython: {len(cpython_ops)} instructions")
```

- **L3–L5** Map the AST operator node classes to Python functions from the `operator` module. Instructions then carry a callable instead of using a big if-chain.
- **L7–L9** `ast.NodeVisitor` dispatches `visit(node)` to `visit_<ClassName>`. This is the standard way to walk syntax trees.
- **L14–L16** A module is a list of statements. Compile them in order.
- **L18–L20** Assignment: compile the right-hand side (leaving its value on the stack), then `STORE`. This is exactly the order CPython uses.
- **L22–L24** An expression statement prints its value (like the REPL), to make the demo visible.
- **L26–L30** Leaves: constants become `PUSH` and names become `LOAD`.
- **L32–L35** Post-order traversal (Module 10): left operand, right operand, then the operator. That is how infix syntax becomes stack code, i.e. reverse Polish notation.
- **L37–L41** Unary minus as its own instruction. Reject any other unary operator explicitly.
- **L43–L48** Comparisons reuse the BINOP machinery. Chained comparisons (`a < b < c`) would need jumps, which we reject.
- **L50–L51** Fail loudly on any unsupported node instead of silently miscompiling.
- **L53–L64** The VM: one loop, one stack, an environment dict. It mirrors CPython's evaluation loop.
- **L66–L72** A small physics example, a falling body: h = 100 − g t²/2. It prints `-> 69.34375` and `-> True`.
- **L77–L79** The instruction counts are comparable. CPython also has `RESUME`, `RETURN` and cache entries (we filtered some out), and it uses specialised opcodes, but the structure is the same.
:::

## Challenge problems

**Challenge 1: Constant folding detective.** Show with `dis` that CPython folds `24 * 60 * 60` into `86400` at compile time, that it does **not** fold `x * 24 * 60` (why not?), and how parenthesising `x * (24 * 60)` changes the bytecode.

:::answer Solution
```python
import dis
for src in ["seconds = 24 * 60 * 60", "y = x * 24 * 60", "y = x * (24 * 60)"]:
    code = compile(src, "<s>", "exec")
    consts = [c for c in code.co_consts if isinstance(c, int)]
    ops = [i.opname for i in dis.get_instructions(code) if i.opname.startswith("BINARY")]
    print(f"{src:24} constants={consts}  binary ops={len(ops)}")
```
- **L2** Compile three variants and inspect them without running them.
- **L4** `co_consts` shows which integer constants survived. Folded expressions appear as a single precomputed constant.
- **L5** Count the binary operations left in the bytecode.
- **Result:** `24 * 60 * 60` becomes `86400` with 0 binary ops. `x * 24 * 60` parses as `(x * 24) * 60`: the left operand involves `x`, whose type is unknown at compile time and could overload `*` with side effects, so nothing can be folded and 2 multiplications remain. `x * (24 * 60)` folds the parenthesised part to 1440, leaving 1 multiplication. **Lesson:** the AST optimizer folds only pure constant subtrees.
:::

**Challenge 2: Watch specialisation happen.** Write a function `f(a, b): return a + b`, call it 100 times with ints, and show (with `dis.get_instructions(f, adaptive=True)`) that `BINARY_OP` became an int-specialised variant. Then call it 100 times with floats and show what happens.

:::answer Solution
```python
import dis

def f(a, b):
    return a + b

def binop_name():
    return [i.opname for i in dis.get_instructions(f, adaptive=True) if i.opname.startswith("BINARY_OP")]

print("cold:       ", binop_name())
for _ in range(100):
    f(1, 2)
print("after ints: ", binop_name())
for _ in range(100):
    f(1.5, 2.5)
print("after floats:", binop_name())
```
- **L6–L7** List the binary-op instruction names, using `adaptive=True` to see the specialised in-place forms.
- **L9** Before warm-up: the generic `BINARY_OP`.
- **L10–L12** After repeated int additions, it becomes `BINARY_OP_ADD_INT` (on 3.11+).
- **L13–L15** Floats violate the int guard. The instruction de-optimises and, after warming up again, typically re-specialises to `BINARY_OP_ADD_FLOAT`. On older Pythons (< 3.11), all three lines show plain `BINARY_ADD` or `BINARY_OP`. Exact names vary between versions, which is why this is diagnostic information, not an API.
:::

**Challenge 3: Function = code + context.** Create two different functions that **share one code object** but behave differently, by building them with `types.FunctionType` from the same `__code__` with different globals. Explain what this shows about the separation between code and function.

:::answer Solution
```python
import types

def template():
    return f"{GREETING}, {NAME}!"

code = template.__code__
english = types.FunctionType(code, {"GREETING": "Hello", "NAME": "world"}, "english")
arabic = types.FunctionType(code, {"GREETING": "Marhaba", "NAME": "ya alam"}, "arabic")
print(english(), "|", arabic(), "|", english.__code__ is arabic.__code__)
```
- **L3–L4** The template refers to two **global** names that don't exist in this module. The compiler emitted `LOAD_GLOBAL` for them, which is resolved at call time.
- **L6** Take the immutable code object: the bytecode plus its names and constants.
- **L7–L8** `FunctionType(code, globals, name)` builds a new function object that pairs the same code with a different globals dict.
- **L9** Each function resolves `GREETING` and `NAME` in its own globals, so the outputs differ, while both share the identical code object. This is exactly how closures created in a loop share one code object with different cells, and how modules give functions their namespace.
:::
