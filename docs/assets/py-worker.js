/* Web Worker that hosts Pyodide (CPython compiled to WebAssembly).
 * Running Python off the main thread means an infinite loop can never freeze
 * the page: the main thread simply terminates this worker and starts a new one.
 * Modes: "run" (execute a cell), "trace" (memory visualizer), "test" (auto-graded exercise). */
const PYODIDE_VERSION = "0.27.2";
const CDN = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;
let pyodide = null;

const HELPERS = `
import os, sys, io, base64, json, warnings, traceback
os.environ.setdefault("MPLBACKEND", "Agg")
warnings.filterwarnings("ignore", message=".*non-interactive.*")
warnings.filterwarnings("ignore", message=".*FigureCanvasAgg.*")

def _pm_figures():
    """Render every open matplotlib figure to PNG (base64) and close it."""
    plt = sys.modules.get("matplotlib.pyplot")
    if plt is None:
        return []
    imgs = []
    for n in plt.get_fignums():
        buf = io.BytesIO()
        plt.figure(n).savefig(buf, format="png", dpi=110, bbox_inches="tight")
        imgs.append(base64.b64encode(buf.getvalue()).decode())
    plt.close("all")
    return imgs

def _pm_run_tests(ns, tests):
    """Run each test snippet in the learner's namespace; collect pass/fail with messages."""
    results = []
    for src in tests:
        try:
            exec(compile(src, "<test>", "exec"), ns)
            results.append([src, True, ""])
        except AssertionError as e:
            results.append([src, False, str(e) or "assertion failed"])
        except Exception as e:
            results.append([src, False, f"{type(e).__name__}: {e}"])
    return json.dumps(results)
`;

async function boot(tracerSrc) {
  importScripts(CDN + "pyodide.js");
  pyodide = await loadPyodide({ indexURL: CDN });
  pyodide.setStdin({ error: true });
  pyodide.runPython(HELPERS);
  if (tracerSrc) pyodide.runPython(tracerSrc);
}

let ready = null;

function cleanTraceback(e) {
  // Trim Pyodide's internal frames from the traceback so learners see only their code.
  let msgText = String(e.message || e);
  const idx = msgText.indexOf('File "<cell>"');
  if (idx >= 0) msgText = "Traceback (most recent call last):\n  " + msgText.slice(idx);
  return msgText;
}

function figures() {
  try {
    const f = pyodide.globals.get("_pm_figures");
    const r = f(); const arr = r.toJs ? r.toJs() : r; f.destroy(); if (r.destroy) r.destroy();
    return Array.from(arr || []);
  } catch (e) { return []; }
}

self.onmessage = async (ev) => {
  const msg = ev.data;
  if (msg.type === "init") {
    try {
      ready = boot(msg.tracer);
      await ready;
      self.postMessage({ type: "ready", version: pyodide.version });
    } catch (e) {
      self.postMessage({ type: "fatal", error: String(e) });
    }
    return;
  }
  if (!ready) return;
  try { await ready; } catch (e) { return; }
  const { id, code, mode, tests } = msg;
  let out = [];
  const push = (s) => {
    out.push(s);
    if (out.length > 4000) out.splice(0, out.length - 4000);
  };
  pyodide.setStdout({ batched: (s) => push(s + "\n") });
  pyodide.setStderr({ batched: (s) => { if (!/^Matplotlib is building the font cache/.test(s)) push(s + "\n"); } });
  try {
    try {
      await pyodide.loadPackagesFromImports(code + "\n" + (tests || []).join("\n"), { messageCallback: () => {} });
    } catch (e) { /* package not available - the import itself will raise */ }
    if (mode === "trace") {
      const fn = pyodide.globals.get("_pm_trace");
      const res = fn(code, 400);
      fn.destroy();
      self.postMessage({ id, type: "trace", data: res });
      return;
    }
    const ns = pyodide.globals.get("dict")();
    ns.set("__name__", "__main__");
    // The browser already runs an event loop, so asyncio.run(...) cannot block. On top-level
    // (unindented) lines we rewrite asyncio.run(coro) to `await __pm_arun(coro)`; Pyodide
    // supports top-level await, so `x = asyncio.run(main())` and `print(asyncio.run(main()))` both work.
    const runnable = code.split("\n").map((ln) => (/^\S/.test(ln) ? ln.replace(/asyncio\.run\(/g, "await __pm_arun(") : ln)).join("\n");
    ns.set("__pm_arun", pyodide.runPython("lambda coro: coro"));
    try {
      if (mode === "test") {
        ns.set("__SOURCE__", code);   // lets tests check *how* something was written
        try {
          await pyodide.runPythonAsync(runnable, { globals: ns, filename: "<cell>" });
        } catch (e) {
          self.postMessage({ id, type: "tests", out: out.join(""), error: cleanTraceback(e), results: [], images: figures() });
          return;
        }
        const runner = pyodide.globals.get("_pm_run_tests");
        const res = JSON.parse(runner(ns, pyodide.toPy(tests || [])));
        runner.destroy();
        self.postMessage({ id, type: "tests", out: out.join(""), results: res, images: figures() });
        return;
      }
      await pyodide.runPythonAsync(runnable, { globals: ns, filename: "<cell>" });
      self.postMessage({ id, type: "done", out: out.join(""), images: figures() });
    } finally {
      ns.destroy();
    }
  } catch (e) {
    self.postMessage({ id, type: "error", out: out.join(""), error: cleanTraceback(e), images: figures() });
  }
};
