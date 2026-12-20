# Python Mastery: from first principles to research level

An exhaustive, interactive, open Python course in **29 modules (~216 hours)**. It takes you from your first `print` to CPython internals, memory allocators, high-performance NumPy, pandas/Matplotlib/SciPy, HDF5, typed and validated code, automatic differentiation and GPUs, and research-grade software engineering.

**▶ Open the course website: https://gokaran-shukla.github.io/python-course/**

## What makes it different

- **Run and edit every example in your browser.** Real CPython, compiled to WebAssembly (Pyodide), runs in a background worker, so infinite loops can be stopped and never freeze the page. NumPy, pandas, SciPy, Matplotlib (figures appear under the output), h5py and pydantic load automatically when imported.
- **🧠 Memory visualizer.** Step through code and watch names, frames and heap objects, with arrows showing which name refers to which object. Aliasing, copying, mutable defaults, recursion and linked lists finally become visible.
- **A quiz after every concept** (266 questions, single-answer and multiple-answer), each with an explanation.
- **58 auto-graded coding exercises** (two per module): write code in the browser, press ▶ Run tests, and see exactly which tests pass.
- **A guided project after every module**, plus **challenge problems with full line-by-line solutions**.
- **Deliberate weighting:** almost half the course covers the memory model, data structures, algorithms, memory management and high-performance computing.
- **Practice Arena:** random exams drawn from the whole course, plus a personal review deck of the questions you got wrong.
- **Progress tracking** (stored locally, with export and import), full-text search, dark mode, keyboard shortcuts (`/` to search, `n`/`p` for the next or previous module), and print-friendly pages.
- **Every code block is executed in CI-style checks** (`tools/check.py`) so that no lesson ships broken code.

## Syllabus

| # | Module | Level |
|---|---|---|
| 01 | Getting Started: How Python Runs Your Code | Beginner |
| 02 | Values, Types and Operators | Beginner |
| 03 | Control Flow: Decisions, Loops and Patterns | Beginner |
| 04 | Functions, Arguments and Scope | Beginner |
| 05 | ★ Names, Objects and the Memory Model | Intermediate |
| 06 | Strings, Bytes and Unicode | Intermediate |
| 07 | ★ Lists and Tuples: Dynamic Arrays from the Inside | Intermediate |
| 08 | ★ Dicts and Sets: Hash Tables in Depth | Intermediate |
| 09 | ★ Classic Data Structures I: Stacks, Queues, Linked Lists, Heaps | Intermediate |
| 10 | ★ Classic Data Structures II: Trees, Tries, Graphs, Union-Find | Intermediate |
| 11 | ★ Algorithms and Complexity Analysis | Intermediate |
| 12 | Iterators, Generators and Lazy Evaluation | Advanced |
| 13 | Object-Oriented Python and the Data Model | Advanced |
| 14 | Closures, Decorators and Context Managers | Advanced |
| 15 | Exceptions, Testing, Debugging and Type Hints | Advanced |
| 16 | Files, Modules, Packages and Environments | Advanced |
| 17 | ★ Memory Management Deep Dive | Expert |
| 18 | CPython Internals: Bytecode, Frames and the C Layer | Expert |
| 19 | Metaprogramming: Descriptors, Metaclasses and AST | Expert |
| 20 | Concurrency and Parallelism: Threads, Processes, asyncio, the GIL | Expert |
| 21 | ★ High-Performance Scientific Python: NumPy Internals, Vectorisation, Numba | Expert |
| 22 | ★ Research Software Engineering and Capstone (a tested MD engine) | Research |
| 23 | The Standard Library Tour: datetime, enum, subprocess, sqlite3, hashing, web APIs | Researcher |
| 24 | ★ Data Analysis with pandas | Researcher |
| 25 | ★ Publication-Quality Figures with Matplotlib | Researcher |
| 26 | ★ Scientific Computing with SciPy | Researcher |
| 27 | Research Data & Tooling: HDF5, Formats, git, Jupyter | Researcher |
| 28 | Advanced Typing & Data Validation (generics, Protocols, pydantic) | Researcher |
| 29 | ★ Autodiff, GPUs & Tensor Frameworks (PyTorch, JAX, CuPy) | Researcher |

## Repository layout

```text
content/        course source: one Markdown file per module (+ study plan, cheat sheet)
assets/         front-end: app.js, visualizer.js, py-worker.js (Pyodide), tracer.py, style.css
tools/build.py  static-site generator  ->  docs/  (served by GitHub Pages)
tools/check.py  executes every code example, validates every exercise and line references in answers
docs/           the generated website (do not edit by hand)
```

### Authoring syntax

````text
```python            runnable + editable          ```python viz     + memory visualizer
```python error      runnable, raises on purpose  ```python norun   display only

:::quiz single | multi            :::answer Optional title         :::note / warn / deep / tip
Question                          markdown (hidden until clicked)  callout box
- [ ] wrong                       :::                              :::
- [x] right
> explanation
:::

:::exercise Title
```python starter      ```python solution      ```python tests
...                    ...                     assert ...  (one test per statement)
```                    ```                     ```
:::
````

### Build locally

```bash
python3 -m pip install markdown pygments numpy pandas scipy matplotlib h5py pydantic
python3 tools/check.py        # run every example
python3 tools/build.py        # generate docs/
python3 -m http.server -d docs 8000   # open http://localhost:8000
```

## License

Course text: CC BY 4.0. Code: MIT. See `LICENSE`.

## Author

**Gokaran Shukla** — computational condensed matter physicist

[GitHub](https://github.com/Gokaran-Shukla) · [Website](https://gokaran-shukla.github.io) · [Google Scholar](https://scholar.google.com/citations?user=ChR9ktYAAAAJ) · [ORCID](https://orcid.org/0000-0001-9332-3332)
