---
title: Getting Started: How Python Runs Your Code
part: Part I · Foundations (Beginner)
focus: Foundation
time: 3 h
summary: Install Python, use the REPL, write scripts, and understand what the interpreter actually does with your source: tokens, bytecode, and the virtual machine.
---

Welcome. This course assumes **no prior Python**, but it will not treat you like a tourist. From the very first module we explain not only *what* Python does but *how* and *why*. By Module 22 you will read CPython's bytecode, reason about memory allocators and write research-grade, tested, fast scientific code.

**How to use every module**

1. Read a section, then **run every code block**: press **▶ Run**, then **✎ Edit**, change something, and run again. Predict the output *before* you run.
2. Answer the **quiz** right after each concept. Single-answer quizzes have one correct option; multiple-answer quizzes may have several. Select *all* that apply.
3. At the end of each module, build the **project**, then attempt the **challenge problems** before opening the line-by-line solution.

## 1.1 What Python is (and isn't)

Python is a **high-level, dynamically typed, garbage-collected, multi-paradigm** programming language. Each word matters:

| Term | Meaning | Consequence for you |
|---|---|---|
| High-level | You manipulate objects such as lists and dicts, not raw memory addresses | Fast to write, slower to execute than C |
| Dynamically typed | *Objects* have types; *names* do not. A name can refer to an `int` now and a `str` later | Flexible, but type errors appear at run time |
| Strongly typed | Python refuses to silently mix incompatible types (`"3" + 4` is an error) | Fewer silent bugs than JavaScript or Perl |
| Garbage-collected | Memory is freed automatically when objects become unreachable | No `free()`, but you can still leak (Module 17) |
| Multi-paradigm | Procedural, object-oriented and functional styles all work | Choose the right tool per problem |

"Python" is a **language specification**. The program that runs it is an **implementation**. The reference implementation, written in C, is **CPython**; it is almost certainly what you have installed. Others exist: **PyPy** (with a JIT compiler, often 4–10× faster on pure-Python loops), **MicroPython** (for microcontrollers), and **Pyodide** (CPython compiled to WebAssembly). Pyodide is what runs the ▶ Run buttons on this site.

```python
import sys, platform
print(sys.version)                       # exact version string
print(platform.python_implementation())  # 'CPython'
print(sys.version_info >= (3, 10))       # tuple comparison: are we on 3.10+?
```

:::note Which version?
This course targets **Python 3.10+** and points out features of 3.11–3.13 where relevant: faster CPython, `ExceptionGroup`, and the free-threaded build. Python 2 reached end of life in 2020. Never start new code in it.
:::

:::quiz single
Which statement best describes **CPython**?
- [ ] A faster version of Python that compiles to machine code
- [x] The reference implementation of the Python language, written in C
- [ ] A library for calling C functions from Python
- [ ] The Python package index
> CPython is *the* standard interpreter, written in C. PyPy is the JIT-compiled alternative. `ctypes` and `cffi` call C. PyPI is the package index.
:::

:::quiz multi
Python is described as *dynamically* **and** *strongly* typed. Which statements follow from that? (Select all that apply.)
- [x] The same name may refer to objects of different types at different times
- [x] `"3" + 4` raises a `TypeError` instead of producing `"34"` or `7`
- [ ] Variables must be declared with a type before use
- [ ] Type errors are always caught before the program starts running
> Dynamic: types belong to objects, and names can be rebound freely. Strong: no implicit coercion between unrelated types. There are no type declarations (hints are optional and not enforced at run time), and type errors surface at run time.
:::

## 1.2 Installing Python and choosing tools

**Install.** On Linux and macOS, Python 3 is usually present (`python3 --version`). Otherwise use the official installer from python.org, or a distribution manager: `uv`, `pyenv`, or `conda`/`mamba` for scientific stacks. On Windows, tick **"Add python.exe to PATH"** in the installer.

```bash norun
python3 --version          # check the interpreter
python3 -m pip --version   # pip = package installer, always run it *through* the interpreter
python3 -m venv .venv      # create an isolated environment (Module 16)
source .venv/bin/activate  # Windows: .venv\Scripts\activate
```

**Three ways to run Python**

1. **REPL** (Read–Eval–Print Loop): type `python3` and press Enter. Each expression's value is echoed. It is perfect for experiments. `_` holds the last result.
2. **Scripts**: put code in `hello.py` and run `python3 hello.py`.
3. **Notebooks** (Jupyter): cells mixing code, output and prose. They are great for exploration. Keep production logic in `.py` modules (Module 22 explains why).

**Editors.** VS Code (with the Python + Pylance extensions) or PyCharm. Both give you autocompletion, linting, a debugger and type checking.

:::tip Always use `python -m pip`
`python -m pip install X` guarantees the package goes into the *same* interpreter you run. A bare `pip` may belong to a different Python on your PATH, which is the most common beginner installation bug.
:::

:::quiz single
You have three Pythons installed. What is the safest way to install `numpy` for the interpreter `python3.12`?
- [ ] `pip install numpy`
- [x] `python3.12 -m pip install numpy`
- [ ] `sudo pip install numpy`
- [ ] Download numpy and copy it into your project folder
> `-m pip` runs pip *as a module of that exact interpreter*. `sudo pip` can damage the system Python that your OS depends on.
:::

## 1.3 Your first programs: print, input, comments

```python
# A comment starts with # and runs to the end of the line.
print("Hello, world!")
print("Sum:", 2 + 3)                 # print accepts many arguments, separated by spaces
print("a", "b", "c", sep="-")        # change the separator
print("no newline", end=" | ")       # change the line ending
print("same line")
```

`input()` reads a line of text from the keyboard. It **always returns a `str`**:

```python norun
name = input("Your name? ")          # e.g. user types: Ada
age = int(input("Your age? "))       # convert the text "36" to the int 36
print(f"Hello {name}, next year you will be {age + 1}.")
```

The `f"..."` syntax is an **f-string** (formatted string literal). Expressions inside `{}` are evaluated and inserted. You will use it constantly.

```python
x, y = 7, 3
print(f"{x} / {y} = {x / y:.3f}")    # :.3f -> 3 decimal places
print(f"{x=}, {y=}")                 # self-documenting: prints x=7, y=3 (3.8+)
print(f"{'centered':^20}|")          # alignment inside a width of 20
print(f"{1234567:,}")                # thousands separator
```

**Indentation is syntax.** Python uses indentation, not braces, to group statements. The standard is **4 spaces**. Mixing tabs and spaces raises `TabError`.

```python error
if True:
print("this is not indented")   # IndentationError
```

:::quiz single
What does `type(input("n? "))` return if the user types `42`?
- [ ] `<class 'int'>`
- [x] `<class 'str'>`
- [ ] `<class 'float'>`
- [ ] It depends on what the user typed
> `input()` always returns a string. Convert explicitly with `int()` / `float()`, and be ready for a `ValueError` if the text is not a number.
:::

:::quiz multi
Which of these print exactly `3.14` (with nothing else on the line)?
- [x] `print(f"{3.14159:.2f}")`
- [x] `print(round(3.14159, 2))`
- [ ] `print(f"{3.14159:.3f}")`
- [x] `print("3.14")`
> `.2f` formats to two decimals, and `round(…, 2)` gives the float 3.14, which prints as `3.14`. `.3f` prints `3.142`.
:::

## 1.4 What the interpreter does: from source to bytecode

When you run `python3 hello.py`, CPython does **not** execute your text directly. It runs a pipeline:

1. **Tokenize**: split the text into tokens (`NAME`, `OP`, `NUMBER`, …).
2. **Parse**: build an **Abstract Syntax Tree** (AST), a tree that represents the program's structure.
3. **Compile**: turn the AST into **bytecode**, compact instructions for a virtual stack machine, stored in a *code object*.
4. **Execute**: the **evaluation loop** (in `Python/ceval.c`) runs the bytecode one instruction at a time.

You can watch every stage from Python itself:

```python
import ast, dis

src = "x = 2 + y * 3"
print(ast.dump(ast.parse(src), indent=1))   # stage 2: the tree
code = compile(src, "<demo>", "exec")        # stage 3: a code object
print(type(code))
dis.dis(code)                                # human-readable bytecode
```

Notice that `2 + y * 3` becomes stack operations: load `2`, load `y`, load `3`, multiply, add, store into `x`. Module 18 explores this in depth. For now, keep the mental model: **Python is compiled to bytecode, then interpreted.** That is why a syntax error anywhere in a file stops the whole file from running, even lines before the error. Compilation happens first.

:::deep Where do .pyc files come from?
When you `import` a module, CPython caches its bytecode in `__pycache__/module.cpython-312.pyc`. The next import skips tokenizing, parsing and compiling if the source has not changed. The *main* script you run directly is not cached.
:::

```python error
print("Will this line run?")
x = (1 + 2      # missing parenthesis: SyntaxError, so NOTHING above runs
```

:::quiz single
A file has a valid `print("start")` on line 1 and a syntax error on line 50. What happens when you run it?
- [ ] `start` is printed, then a `SyntaxError` is raised at line 50
- [x] Only a `SyntaxError` is reported; `start` is never printed
- [ ] Python skips line 50 and runs everything else
- [ ] The behaviour depends on the operating system
> The whole file is compiled to bytecode *before* execution starts. A syntax error aborts compilation, so no line runs. In contrast, a *runtime* error such as `NameError` on line 50 would happen only after lines 1–49 have run.
:::

:::quiz multi
Which are stages CPython performs before executing your script? (Select all that apply.)
- [x] Tokenizing the source text
- [x] Building an abstract syntax tree
- [x] Compiling to bytecode
- [ ] Compiling to native x86/ARM machine code
> Standard CPython interprets bytecode. (CPython 3.13 ships an *experimental*, off-by-default JIT, and PyPy JIT-compiles hot loops, but neither is part of the normal pipeline.)
:::

## 1.5 Errors are your friends: reading a traceback

```python error
def divide(a, b):
    return a / b

def average(values):
    return divide(sum(values), len(values))

average([])
```

Read a traceback **from the bottom up**:

- The **last line** names the exception type and message: `ZeroDivisionError: division by zero`.
- The lines above it are the **call stack**: `average` called `divide`, which failed on `return a / b`.
- Python 3.11+ even points at the exact sub-expression with `^^^^^`.

Common beginner exceptions: `NameError` (name not defined, often a typo), `TypeError` (wrong type for an operation), `ValueError` (right type, bad value: `int("abc")`), `IndexError`, `KeyError`, `AttributeError`, `IndentationError`.

:::quiz single
In a traceback, where is the most specific information about *what* went wrong?
- [ ] The first line, `Traceback (most recent call last):`
- [ ] The line with the outermost function call
- [x] The final line, with the exception type and message
- [ ] There is no such information; you must use a debugger
> "Most recent call last" means the bottom of the traceback is where the exception was raised, and the very last line says what it was.
:::

## Practice exercises (auto-graded)

Write the code in the editor and press **▶ Run tests**. The tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

:::exercise Temperature converter
Write `c_to_f(c)` and `f_to_c(f)`. Each returns a float rounded to 2 decimals. Use F = C × 9/5 + 32.
```python starter
def c_to_f(c):
    ...

def f_to_c(f):
    ...
```
```python solution
def c_to_f(c):
    return round(c * 9 / 5 + 32, 2)

def f_to_c(f):
    return round((f - 32) * 5 / 9, 2)
```
```python tests
assert c_to_f(0) == 32.0, "0 °C is 32 °F"
assert c_to_f(100) == 212.0, "100 °C is 212 °F"
assert c_to_f(-40) == -40.0, "-40 is the same on both scales"
assert f_to_c(98.6) == 37.0, "98.6 °F is 37 °C"
assert f_to_c(c_to_f(21.5)) == 21.5, "round trip should return the input"
```
:::

:::exercise Formatted report line
Write `report(name, value, unit)`. It returns a string with the name left-aligned in 10 characters, the value right-aligned in 10 characters with 3 decimals, then a space and the unit. Example: `report("mass", 1.5, "kg")` gives `'mass           1.500 kg'`.
```python starter
def report(name, value, unit):
    return ""
```
```python solution
def report(name, value, unit):
    return f"{name:<10}{value:>10.3f} {unit}"
```
```python tests
assert report("mass", 1.5, "kg") == "mass           1.500 kg", repr(report("mass", 1.5, "kg"))
assert report("T", 300, "K") == "T            300.000 K"
assert len(report("x", 1, "m")) == 22
```
:::

## Module project: a unit-converter CLI

**Goal.** Write `convert.py`, a small command-line tool. It asks for a value and a unit (`km`, `mi`, `kg`, `lb`, `C`, `F`), prints the converted value to 3 decimals, and keeps going until the user types `q`. It must not crash on bad input.

**Skills practised:** `input`, `print`, f-strings, conversion with `float()`, `if/elif`, a `while` loop (preview of Module 3) and catching `ValueError`.

**Steps**

1. Write the conversion table: km→mi ×0.621371, mi→km ×1.609344, kg→lb ×2.204623, lb→kg ×0.453592, C→F (×9/5+32), F→C ((x−32)×5/9).
2. Loop: read a line, stop on `q`, otherwise split it into a number and a unit.
3. Convert and print with `:.3f`. If anything is invalid, print a friendly message and continue.

The browser runner cannot read the keyboard, so test your logic with a list of fake inputs first. That is good practice anyway, because it makes code testable.

:::answer Full solution with explanation
```python
def convert(value, unit):
    unit = unit.lower()
    if unit == "km":
        return value * 0.621371, "mi"
    elif unit == "mi":
        return value * 1.609344, "km"
    elif unit == "kg":
        return value * 2.204623, "lb"
    elif unit == "lb":
        return value * 0.453592, "kg"
    elif unit == "c":
        return value * 9 / 5 + 32, "F"
    elif unit == "f":
        return (value - 32) * 5 / 9, "C"
    raise ValueError(f"unknown unit {unit!r}")

def handle(line):
    parts = line.split()
    if len(parts) != 2:
        return "Please type: <number> <unit>, e.g. 12 km"
    try:
        value = float(parts[0])
        result, new_unit = convert(value, parts[1])
    except ValueError as err:
        return f"Error: {err}"
    return f"{value:g} {parts[1]} = {result:.3f} {new_unit}"

fake_inputs = ["10 km", "100 F", "3.5 kg", "abc km", "12 parsecs", "7", "q"]
for line in fake_inputs:          # in the real program: line = input("> ")
    if line.strip().lower() == "q":
        print("Bye!")
        break
    print(handle(line))
```

- **L1** `convert` is a *pure function*: it takes inputs, returns outputs, and has no printing or input. Pure functions are easy to test.
- **L2** `.lower()` makes units case-insensitive (`KM`, `Km` and `km` all work).
- **L3–L14** An `if/elif` chain picks the formula. Each branch returns a **tuple** `(value, unit)`. Returning two things at once is idiomatic Python.
- **L15** If no branch matched, we `raise ValueError`. `{unit!r}` inserts `repr(unit)`, which shows the quotes, so the user sees exactly what they typed.
- **L17** `handle` turns one line of text into one reply string.
- **L18** `.split()` with no argument splits on any run of whitespace and ignores leading/trailing spaces.
- **L19–L20** Guard clause: reject malformed input early with a helpful message.
- **L21–L25** `float()` raises `ValueError` on bad numbers, and `convert` raises it on bad units. One `except` handles both.
- **L26** `:g` prints the input compactly (`10` instead of `10.0`), and `:.3f` gives exactly 3 decimals.
- **L28–L33** The driver loop. Replacing `input()` with a list of fake inputs lets us test without a keyboard. In the real CLI, write `while True: line = input("> ")`.
:::

## Challenge problems

**Challenge 1: Bytecode detective.** Use `dis` to compare `x = a + b` with `x = a.__add__(b)`. Which one produces more instructions, and why is the operator form generally preferred?

:::answer Solution
```python
import dis
print("--- operator form")
dis.dis(compile("x = a + b", "<op>", "exec"))
print("--- explicit dunder call")
dis.dis(compile("x = a.__add__(b)", "<call>", "exec"))
```
- **L1** `dis` disassembles code objects into readable instructions.
- **L3** The operator form compiles to: load `a`, load `b`, one `BINARY_OP (+)`, then store. That is just four instructions.
- **L5** The explicit form must load `a`, look up the **attribute** `__add__` (a dictionary lookup on the type), load `b`, then perform a **call**. That means more instructions and a slower path.
- **Why prefer `+`:** besides speed, `a + b` implements the full protocol. If `a.__add__(b)` returns `NotImplemented`, Python then tries `b.__radd__(a)` (Module 13). Calling `__add__` directly skips that fallback, so it is *less correct* as well as slower.
:::

**Challenge 2: Compile-time vs run-time.** Predict which of these snippets prints `A` before failing, then verify: (a) `print("A"); 1/0` (b) `print("A"); return 5` at module level (c) `print("A"); undefined_name`.

:::answer Solution
```python
for label, src in [("a", 'print("A"); 1/0'),
                   ("b", 'print("A"); return 5'),
                   ("c", 'print("A"); undefined_name')]:
    try:
        code = compile(src, label, "exec")      # stage 1-3
    except SyntaxError as e:
        print(label, "-> SyntaxError at compile time:", e.msg)
        continue
    try:
        exec(code, {})                          # stage 4
    except Exception as e:
        print(label, "-> printed A, then runtime", type(e).__name__)
```
- **L1–L3** We store each snippet as a string so we can compile it ourselves.
- **L5** `compile()` runs tokenizing, parsing and bytecode generation, but executes nothing.
- **L6–L8** (b) fails *here*: `return` outside a function is a **syntax** error, so `A` is never printed.
- **L10** `exec` runs the bytecode in a fresh, empty namespace `{}`.
- **L11–L12** (a) prints `A` and then raises `ZeroDivisionError`. (c) prints `A` and then raises `NameError`. Python only discovers that a name is undefined when it tries to look it up at run time.
- **Lesson:** syntax errors are detected for the whole file before anything runs, while all other errors happen when the faulty line executes.
:::

**Challenge 3: An f-string table.** Print a right-aligned multiplication table for 1–9 where each cell is 4 characters wide, the header row is underlined with `-`, and the first column is separated by `|`.

:::answer Solution
```python
n = 9
header = "    |" + "".join(f"{j:>4}" for j in range(1, n + 1))
print(header)
print("-" * len(header))
for i in range(1, n + 1):
    row = f"{i:>3} |" + "".join(f"{i * j:>4}" for j in range(1, n + 1))
    print(row)
```
- **L2** `f"{j:>4}"` right-aligns `j` in 4 characters. `"".join(...)` glues the generated pieces together without separators. This is far faster than repeated `+=` on strings (Module 6).
- **L4** String repetition: `"-" * k` builds a line of exactly the header's length.
- **L5–L6** For each row, the label `i` is right-aligned in 3 characters plus `" |"`, followed by nine 4-wide products.
- **Takeaway:** the format spec mini-language `[fill][align][width][,][.precision][type]` covers almost all tabular output without any library.
:::
