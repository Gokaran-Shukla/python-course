/* Web Worker that hosts Pyodide (CPython compiled to WebAssembly).
 * Running Python off the main thread means an infinite loop can never freeze
 * the page: the main thread simply terminates this worker and starts a new one. */
const PYODIDE_VERSION = "0.27.2";
const CDN = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;
let pyodide = null;
let tracerLoaded = false;

async function boot(tracerSrc) {
  importScripts(CDN + "pyodide.js");
  pyodide = await loadPyodide({ indexURL: CDN });
  pyodide.setStdin({ error: true });
  if (tracerSrc) {
    pyodide.runPython(tracerSrc);
    tracerLoaded = true;
  }
}

let ready = null;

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
  const { id, code, mode } = msg;
  let out = [];
  const push = (s) => {
    out.push(s);
    if (out.length > 4000) out.splice(0, out.length - 4000);
  };
  pyodide.setStdout({ batched: (s) => push(s + "\n") });
  pyodide.setStderr({ batched: (s) => push(s + "\n") });
  try {
    try {
      await pyodide.loadPackagesFromImports(code, { messageCallback: () => {} });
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
      await pyodide.runPythonAsync(runnable, { globals: ns, filename: "<cell>" });
      self.postMessage({ id, type: "done", out: out.join("") });
    } finally {
      ns.destroy();
    }
  } catch (e) {
    // Trim Pyodide's internal frames from the traceback so learners see only their code.
    let msgText = String(e.message || e);
    const idx = msgText.indexOf('File "<cell>"');
    if (idx >= 0) msgText = "Traceback (most recent call last):\n  " + msgText.slice(idx);
    self.postMessage({ id, type: "error", out: out.join(""), error: msgText });
  }
};
