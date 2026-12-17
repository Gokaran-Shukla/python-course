---
title: Concurrency and Parallelism: Threads, Processes, asyncio, the GIL
part: Part IV · Expert & Research Level
focus: ★★ Expert
time: 8 h
summary: Concurrency vs parallelism; the GIL and what it really blocks; threads for I/O; race conditions, locks and queues; processes for CPU-bound work and the cost of pickling; shared memory; concurrent.futures; asyncio's event loop, coroutines, gather and semaphores; free-threaded Python (PEP 703); choosing the right model.
---

Modern machines have many cores, and programs wait on networks and disks. Python offers three concurrency models (threads, processes and async), and choosing the wrong one can make code *slower*. This module explains how each one works and when to use it.

:::note Running these examples
The in-browser Python (WebAssembly) has no real threads or processes, so those examples are marked *display only*: copy them and run them with `python3` locally. The asyncio examples do run in the browser.
:::

## 20.1 Concurrency, parallelism and the GIL

- **Concurrency**: dealing with many tasks at once by interleaving them (one cook juggling several pans).
- **Parallelism**: *doing* many things at the same instant on several cores (several cooks).

The **Global Interpreter Lock (GIL)** in standard CPython allows **only one thread to execute Python bytecode at a time**. It exists because reference counting (Module 17) is not thread-safe without it, and a single lock is fast for single-threaded code.

**What the GIL does *not* block:**

- Threads waiting on **I/O** (sockets, files, `time.sleep`) release the GIL, so I/O-bound threads overlap perfectly.
- C extensions that release the GIL during heavy computation (NumPy's BLAS, hashlib, zlib, many SciPy routines) run in parallel.

So: **threads help I/O-bound Python code; processes (or GIL-releasing native code) help CPU-bound Python code.**

:::deep Free-threaded CPython (PEP 703)
Python 3.13 ships an optional **free-threaded build** (`python3.13t`) without the GIL. It relies on biased reference counting, immortal objects and per-object locks. Pure-Python CPU-bound threads can then scale across cores, at the cost of some single-thread overhead, and C extensions must be updated to be thread-safe. In 3.14 it became officially supported but optional. Check `sys._is_gil_enabled()`.
:::

:::quiz single
A pure-Python, CPU-bound function is run in 4 threads on a 4-core machine with standard CPython. The speed-up is about…
- [x] 1× (no speed-up, possibly slower)
- [ ] 2×
- [ ] 4×
- [ ] 8×
> Only one thread runs bytecode at a time, and switching threads adds overhead. Use processes, or free-threaded Python.
:::

:::quiz multi
Which workloads can run in parallel across threads in standard CPython?
- [x] Downloading many URLs
- [x] Large NumPy matrix multiplications (BLAS releases the GIL)
- [ ] A pure-Python nested loop computing primes
- [x] Waiting on many database queries
> I/O waits and GIL-releasing native code overlap. Pure-Python bytecode does not.
:::

## 20.2 Threads for I/O-bound work

```python norun
import threading, time
from concurrent.futures import ThreadPoolExecutor

def fake_download(i):
    time.sleep(0.5)                    # stands in for network I/O; releases the GIL
    return f"file{i}"

t0 = time.perf_counter()
results = [fake_download(i) for i in range(8)]
print(f"sequential: {time.perf_counter() - t0:.2f} s")

t0 = time.perf_counter()
with ThreadPoolExecutor(max_workers=8) as pool:
    results = list(pool.map(fake_download, range(8)))     # results keep the input order
print(f"8 threads:  {time.perf_counter() - t0:.2f} s", results[:3])
```

Expect about 4 s sequentially versus about 0.5 s with threads. For real HTTP, combine this with `requests` or `httpx` sessions.

## 20.3 Race conditions, locks and queues

A **race condition** occurs when the result depends on how the threads happen to interleave. `counter += 1` is **not atomic**: it is a load, an add and a store, and a thread switch can happen in between.

```python norun
import threading

counter = 0
def unsafe(n):
    global counter
    for _ in range(n):
        counter += 1            # read-modify-write: not atomic

lock = threading.Lock()
safe_counter = 0
def safe(n):
    global safe_counter
    for _ in range(n):
        with lock:              # only one thread inside at a time
            safe_counter += 1

for fn in (unsafe, safe):
    threads = [threading.Thread(target=fn, args=(200_000,)) for _ in range(4)]
    for t in threads: t.start()
    for t in threads: t.join()
print("unsafe:", counter, " safe:", safe_counter, " expected:", 800_000)
```

Whether the unsafe version loses updates depends on the Python version and timing, which is exactly what makes races so nasty. **Never rely on luck.**

**Producer–consumer with `queue.Queue`**: the thread-safe way to hand work between threads, with no explicit locks:

```python norun
import queue, threading, time

q = queue.Queue(maxsize=10)          # a bounded queue applies back-pressure to the producer
results = []

def producer(n):
    for i in range(n):
        q.put(i)
    q.put(None)                       # sentinel: no more work

def consumer():
    while (item := q.get()) is not None:
        results.append(item * item)
        q.task_done()

threads = [threading.Thread(target=producer, args=(20,)), threading.Thread(target=consumer)]
for t in threads: t.start()
for t in threads: t.join()
print(sum(results))
```

Other primitives: `RLock` (re-entrant), `Semaphore` (allow N at once), `Event` (signal), `Condition`, `Barrier`. **Deadlock** happens when two threads each hold a lock the other needs. Avoid it by always acquiring locks in the same global order, by using timeouts, or better, by sharing nothing and communicating through queues.

:::quiz single
Why can `counter += 1` from several threads give a wrong total?
- [ ] Integers are mutable
- [x] The operation is several bytecode steps (load, add, store); a thread switch between them causes lost updates
- [ ] The GIL prevents any thread from writing
- [ ] Python threads run on the GPU
> The GIL makes individual bytecodes atomic, not compound operations. Protect shared state with a lock, or avoid sharing it.
:::

:::quiz multi
Which are good practices for threaded code?
- [x] Communicate through `queue.Queue` instead of sharing mutable state
- [x] Acquire multiple locks in a consistent global order
- [ ] Rely on the GIL to make `dict` updates and `+=` safe
- [x] Use `with lock:` rather than manual acquire/release
> A context manager guarantees the release, even on exceptions.
:::

## 20.4 Processes for CPU-bound work

`multiprocessing` and `ProcessPoolExecutor` run separate interpreters, each with its own GIL, on separate cores. The costs: process start-up, and **pickling** the arguments and results to send them between processes.

```python norun
import math, time
from concurrent.futures import ProcessPoolExecutor

def count_primes(bounds):
    lo, hi = bounds
    return sum(1 for n in range(max(lo, 2), hi) if all(n % d for d in range(2, math.isqrt(n) + 1)))

if __name__ == "__main__":                       # REQUIRED for spawn-based start methods (Windows, macOS)
    chunks = [(i, i + 50_000) for i in range(0, 400_000, 50_000)]
    t0 = time.perf_counter()
    serial = sum(map(count_primes, chunks))
    t1 = time.perf_counter()
    with ProcessPoolExecutor() as pool:
        parallel = sum(pool.map(count_primes, chunks))
    t2 = time.perf_counter()
    print(serial == parallel, f"serial {t1 - t0:.2f}s  processes {t2 - t1:.2f}s")
```

**Rules for process parallelism:**

1. Make tasks coarse enough that the computation dominates the pickling and IPC overhead (chunk the work).
2. Send small inputs and outputs, not huge arrays. For big arrays, use `multiprocessing.shared_memory` or memory-mapped files.
3. Worker functions must be importable (defined at module top level) so they can be pickled.
4. Guard the entry point with `if __name__ == "__main__":`.

```python norun
import numpy as np
from multiprocessing import shared_memory, Process

def worker(name, shape, row):
    shm = shared_memory.SharedMemory(name=name)
    arr = np.ndarray(shape, dtype=np.float64, buffer=shm.buf)   # a view: no copy
    arr[row] *= 2
    shm.close()

if __name__ == "__main__":
    data = np.arange(12, dtype=np.float64).reshape(3, 4)
    shm = shared_memory.SharedMemory(create=True, size=data.nbytes)
    shared = np.ndarray(data.shape, dtype=data.dtype, buffer=shm.buf)
    shared[:] = data
    ps = [Process(target=worker, args=(shm.name, data.shape, r)) for r in range(3)]
    for p in ps: p.start()
    for p in ps: p.join()
    print(shared)
    shm.close(); shm.unlink()          # free the segment
```

:::quiz single
Why might a `ProcessPoolExecutor` be *slower* than a serial loop?
- [ ] Processes share one GIL
- [x] Each task's arguments and results are pickled and sent between processes; for tiny tasks this overhead dominates
- [ ] Processes cannot run on separate cores
- [ ] Python forbids more than 2 processes
> Batch the work into larger chunks (`chunksize=` in `pool.map`) so the computation outweighs the communication.
:::

## 20.5 asyncio: cooperative concurrency on one thread

`asyncio` runs many **coroutines** on a single thread. A coroutine runs until it hits `await` on something that isn't ready (a network reply, a timer). It then **yields control to the event loop**, which resumes another coroutine whose data is ready. There is no preemption, so there are no data races between awaits, and tens of thousands of concurrent connections are cheap.

```python
import asyncio, time

async def fetch(name, delay):
    print(f"start {name}")
    await asyncio.sleep(delay)          # a non-blocking wait: other coroutines run meanwhile
    print(f"done  {name}")
    return f"{name}:{delay}"

async def main():
    t0 = time.perf_counter()
    results = await asyncio.gather(fetch("A", 0.3), fetch("B", 0.1), fetch("C", 0.2))
    print(results, f"in {time.perf_counter() - t0:.2f} s (not 0.6 s)")

asyncio.run(main())
```

**Limiting concurrency** with a semaphore, plus timeouts:

```python
import asyncio, random

async def job(i, sem):
    async with sem:                               # at most 3 jobs inside at once
        await asyncio.sleep(random.uniform(0.05, 0.15))
        return i * i

async def main():
    sem = asyncio.Semaphore(3)
    tasks = [asyncio.create_task(job(i, sem)) for i in range(10)]
    done = await asyncio.gather(*tasks)
    try:
        await asyncio.wait_for(asyncio.sleep(1), timeout=0.05)
    except asyncio.TimeoutError:
        print("timed out as expected")
    return done

print(asyncio.run(main()))
```

:::warn Never block the event loop
`time.sleep()`, a CPU-heavy loop, or a blocking library call (`requests.get`) inside a coroutine **freezes every coroutine**. Use async libraries (`aiohttp`, `httpx.AsyncClient`, `asyncpg`), or push blocking work to a thread with `await asyncio.to_thread(func, *args)`.
:::

:::quiz single
What happens if a coroutine calls `time.sleep(2)` instead of `await asyncio.sleep(2)`?
- [ ] Only that coroutine pauses
- [x] The whole event loop (every coroutine) is blocked for 2 seconds
- [ ] Python raises a SyntaxError
- [ ] It is automatically converted to asyncio.sleep
> asyncio is cooperative. A coroutine only gives up control at `await` points.
:::

:::quiz multi
Which statements about asyncio are true?
- [x] Coroutines switch only at `await` points
- [x] `asyncio.gather` runs awaitables concurrently and returns their results in order
- [ ] asyncio uses multiple CPU cores automatically
- [x] `asyncio.to_thread` runs blocking code without stalling the loop
> asyncio is single-threaded concurrency. Combine it with processes for CPU parallelism.
:::

## 20.6 Choosing a model

| Workload | Best tool | Why |
|---|---|---|
| Many network/disk waits, moderate count | `ThreadPoolExecutor` | simple; the GIL is released during I/O |
| Thousands of concurrent connections | `asyncio` | cheap coroutines, no thread overhead |
| CPU-heavy pure Python | `ProcessPoolExecutor` / `multiprocessing` | separate GILs |
| CPU-heavy numeric | NumPy/Numba/Cython (with nogil) + threads, or vectorise | native code releases the GIL |
| Cluster / HPC | `mpi4py`, Dask, Ray | multi-node parallelism |
| CPU-heavy Python, 3.13t+ | free-threaded threads | real parallel threads, no GIL |

**Amdahl's law:** if a fraction *p* of the work can be parallelised over *N* workers, the speed-up is S = 1 / ((1 − p) + p/N). With p = 0.9, even infinitely many cores give at most 10×. **Optimise the serial part.**

```python
def amdahl(p, n):
    return 1 / ((1 - p) + p / n)

for p in (0.5, 0.9, 0.99):
    print(f"p={p}: " + "  ".join(f"N={n}:{amdahl(p, n):5.1f}x" for n in (2, 8, 64, 10**6)))
```

:::quiz single
A program is 95% parallelisable. What is the maximum possible speed-up with unlimited cores?
- [ ] 95×
- [x] 20×
- [ ] 100×
- [ ] Unlimited
> 1 / (1 − 0.95) = 20. The 5% serial part dominates eventually.
:::

## Practice exercises (auto-graded)

Write the code in the editor and press **▶ Run tests**. The tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

:::exercise Concurrent async fetches with a limit
Write `async def fetch_all(urls, fetch, limit)`. It calls the async function `fetch(url)` for every URL, with at most `limit` running at once. It returns the results **in input order**. Use `asyncio.Semaphore` and `asyncio.gather`.
```python starter
import asyncio

async def fetch_all(urls, fetch, limit):
    return [await fetch(u) for u in urls]
```
```python solution
import asyncio

async def fetch_all(urls, fetch, limit):
    sem = asyncio.Semaphore(limit)
    async def one(u):
        async with sem:
            return await fetch(u)
    return await asyncio.gather(*(one(u) for u in urls))
```
```python tests
import asyncio, time
active = peak = 0
async def fake_fetch(u):
    global active, peak
    active += 1; peak = max(peak, active)
    await asyncio.sleep(0.05)
    active -= 1
    return u.upper()
t0 = time.perf_counter()
out = asyncio.run(fetch_all(["a", "b", "c", "d", "e", "f"], fake_fetch, 3))
elapsed = time.perf_counter() - t0
assert out == ["A", "B", "C", "D", "E", "F"], "results must keep input order"
assert peak == 3, f"at most 3 concurrent fetches (peak was {peak})"
assert elapsed < 0.25, f"should run concurrently (took {elapsed:.2f}s)"
```
:::

:::exercise Amdahl's law in reverse
Write `parallel_fraction(speedup, n)`. Given a measured speed-up on `n` workers, return the parallel fraction `p` implied by Amdahl's law, S = 1/((1−p) + p/n). Then write `max_speedup(p)`, the limit as n → ∞.
```python starter
def parallel_fraction(speedup, n):
    return 0.0

def max_speedup(p):
    return 0.0
```
```python solution
def parallel_fraction(speedup, n):
    return (1 - 1 / speedup) / (1 - 1 / n)

def max_speedup(p):
    return float("inf") if p >= 1 else 1 / (1 - p)
```
```python tests
assert abs(parallel_fraction(1 / (0.1 + 0.9 / 8), 8) - 0.9) < 1e-12
assert abs(max_speedup(0.95) - 20) < 1e-9
assert max_speedup(1.0) == float("inf")
assert abs(parallel_fraction(1.0, 4)) < 1e-12, "no speed-up means p = 0"
```
:::

## Module project: an async, rate-limited "job runner" for simulations

**Goal.** Simulate submitting 20 calculations to a cluster API that allows **at most 4 concurrent jobs**. Each job has a random run time, and 10% fail transiently and must be **retried** (up to 2 times) with exponential back-off. Report a progress line as each job finishes, the total wall time against the sum of the job times, and a summary of the failures. Use only asyncio (it runs in the browser).

:::answer Full solution with explanation
```python
import asyncio, random, time

class TransientError(Exception):
    pass

async def run_job(job_id, rng):
    duration = rng.uniform(0.05, 0.25)
    await asyncio.sleep(duration)
    if rng.random() < 0.1:
        raise TransientError(f"node failure on job {job_id}")
    return duration

async def with_retry(job_id, sem, rng, retries=2, base_delay=0.02):
    for attempt in range(retries + 1):
        async with sem:
            try:
                return job_id, await run_job(job_id, rng), attempt
            except TransientError as e:
                if attempt == retries:
                    return job_id, e, attempt
        await asyncio.sleep(base_delay * 2 ** attempt)

async def main(n_jobs=20, max_concurrent=4, seed=7):
    rng = random.Random(seed)
    sem = asyncio.Semaphore(max_concurrent)
    t0 = time.perf_counter()
    tasks = [asyncio.create_task(with_retry(i, sem, rng)) for i in range(n_jobs)]
    busy, failures = 0.0, []
    for k, fut in enumerate(asyncio.as_completed(tasks), 1):
        job_id, outcome, attempts = await fut
        if isinstance(outcome, Exception):
            failures.append((job_id, str(outcome)))
            status = "FAILED"
        else:
            busy += outcome
            status = f"{outcome:.2f}s" + (f" (after {attempts} retr{'y' if attempts == 1 else 'ies'})" if attempts else "")
        print(f"[{k:2}/{n_jobs}] job {job_id:2} {status}")
    wall = time.perf_counter() - t0
    print(f"wall {wall:.2f}s vs total job time {busy:.2f}s -> effective concurrency {busy / wall:.1f}")
    print("permanent failures:", failures or "none")

asyncio.run(main())
```

- **L3–L4** A specific exception type, so we retry **only** transient failures (Module 15).
- **L6–L11** A fake remote job: a non-blocking sleep, with a 10% failure rate. Real code would `await` an HTTP call here.
- **L13–L21** The retry wrapper. The semaphore is held only **while a job runs** (L15). The back-off sleep (L21) happens outside it, so a waiting retry doesn't occupy a cluster slot.
- **L17** On success, return (id, duration, attempts).
- **L19–L20** After the last retry, return the exception as a **value** instead of raising it, so one failure doesn't cancel the reporting of the others.
- **L21** Exponential back-off: 20 ms, then 40 ms… This is standard practice for remote APIs.
- **L24–L25** One shared RNG (seeded for reproducibility) and a semaphore allowing 4 concurrent jobs.
- **L27** `create_task` schedules all 20 coroutines immediately. The semaphore throttles them.
- **L29** `as_completed` yields the futures in **completion order**, so progress is reported live rather than in submission order.
- **L30–L37** Separate the failures from the successes. The status string includes the retry count.
- **L39–L40** The **effective concurrency**, busy time divided by wall time, approaches the semaphore limit of 4 (about 3 here: the retried jobs' back-off and the last few stragglers leave slots idle). That confirms the jobs overlapped as intended.
:::

## Challenge problems

**Challenge 1: An async pipeline with queues.** Build a 3-stage async pipeline: a producer puts the numbers 1..20 on a queue, 3 workers square them (with a small `await asyncio.sleep`) and push the results onto a second queue, and a collector sums them. Shut everything down cleanly.

:::answer Solution
```python
import asyncio

async def producer(q_in, n):
    for i in range(1, n + 1):
        await q_in.put(i)

async def worker(q_in, q_out):
    while True:
        x = await q_in.get()
        await asyncio.sleep(0.01)
        await q_out.put(x * x)
        q_in.task_done()

async def collector(q_out, n):
    total = 0
    for _ in range(n):
        total += await q_out.get()
    return total

async def main(n=20, workers=3):
    q_in, q_out = asyncio.Queue(maxsize=5), asyncio.Queue()
    ws = [asyncio.create_task(worker(q_in, q_out)) for _ in range(workers)]
    col = asyncio.create_task(collector(q_out, n))
    await producer(q_in, n)
    await q_in.join()
    for w in ws:
        w.cancel()
    await asyncio.gather(*ws, return_exceptions=True)
    return await col

print(asyncio.run(main()), sum(i * i for i in range(1, 21)))
```
- **L3–L5** The producer awaits `put`. With `maxsize=5`, it pauses when the workers fall behind: **back-pressure**.
- **L7–L12** Each worker loops forever, taking an item, processing it, and passing the result on. `task_done()` tells the queue that this item is finished.
- **L14–L18** The collector knows how many results to expect.
- **L23** Start the workers and the collector as tasks.
- **L24–L25** Produce everything, then `q_in.join()` waits until every item has been processed (task_done called for each).
- **L26–L28** The workers loop forever, so **cancel** them explicitly and await their cancellation (`return_exceptions=True` collects the `CancelledError`s instead of raising them).
- **L29–L31** Both numbers printed are 2870.
:::

**Challenge 2: Is a thread pool worth it here?** For a CPU-bound function `f(n) = sum(i*i for i in range(n))` with n = 200 000 run 8 times, predict and then measure the time with a `ThreadPoolExecutor(8)` against a serial loop. Then explain the result using the GIL, and state what you would use instead.

:::answer Solution
```python norun
import time
from concurrent.futures import ThreadPoolExecutor, ProcessPoolExecutor

def f(n):
    return sum(i * i for i in range(n))

if __name__ == "__main__":
    args = [200_000] * 8
    t = time.perf_counter(); [f(a) for a in args]; serial = time.perf_counter() - t
    t = time.perf_counter()
    with ThreadPoolExecutor(8) as ex: list(ex.map(f, args))
    threads = time.perf_counter() - t
    t = time.perf_counter()
    with ProcessPoolExecutor() as ex: list(ex.map(f, args))
    procs = time.perf_counter() - t
    print(f"serial {serial:.2f}s  threads {threads:.2f}s  processes {procs:.2f}s")
```
- **L4–L5** Pure-Python arithmetic: the thread holds the GIL the whole time (apart from periodic forced switches).
- **L9** Serial baseline.
- **L10–L12** Threads: about the same as serial, or slightly worse, because only one thread executes bytecode at a time and switching costs time.
- **L13–L15** Processes: close to an N-core speed-up minus the start-up cost, because each process has its own interpreter and GIL. The arguments (an int) and results (an int) are tiny, so the pickling overhead is negligible.
- **Instead:** use processes, vectorise with NumPy (`(np.arange(n)**2).sum()`, which is about 100× faster, Module 21), use Numba with `parallel=True`, or run the free-threaded 3.13t build with threads.
:::

**Challenge 3: A deadlock and its fix.** Write two threads that deadlock by acquiring two locks in opposite orders (use `acquire(timeout=1)` so the demo terminates), then fix it with lock ordering.

:::answer Solution
```python norun
import threading, time

a, b = threading.Lock(), threading.Lock()

def worker(first, second, name, results):
    with first:
        time.sleep(0.1)
        got = second.acquire(timeout=1)
        results.append((name, "ok" if got else "DEADLOCK (timed out)"))
        if got:
            second.release()

def run(order1, order2):
    results = []
    t1 = threading.Thread(target=worker, args=(*order1, "T1", results))
    t2 = threading.Thread(target=worker, args=(*order2, "T2", results))
    t1.start(); t2.start(); t1.join(); t2.join()
    return results

print("opposite order:", run((a, b), (b, a)))
print("same order:    ", run((a, b), (a, b)))
```
- **L5–L10** Each worker holds its first lock, pauses (which makes the bad interleaving very likely), then tries to take its second lock with a timeout, so the demo can't hang forever.
- **L20** T1 holds a and waits for b, while T2 holds b and waits for a. That circular wait is a deadlock. One acquisition times out after 1 s; that thread then releases its first lock, which lets the other thread finish. Without the timeout, both threads would hang forever.
- **L21** **Fix:** both threads take the locks in the same global order (a, then b). A circular wait is then impossible: whichever thread gets `a` first finishes, and the other proceeds.
:::
