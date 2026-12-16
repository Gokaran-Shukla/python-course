# Memory-model tracer used by the "Visualize memory" button.
# Runs user code under sys.settrace and records, at every line, the frames
# (names) and the heap (objects) they refer to.  Pure standard library, so it
# works both in CPython and in Pyodide.
import sys, io, json, types, traceback

_PRIMS = (bool, int, float, complex, str, bytes, type(None))
_SKIP_NAMES = {"__builtins__", "__name__", "__doc__", "__package__", "__loader__",
               "__spec__", "__annotations__", "__file__", "__cached__"}


def _pm_trace(src, max_steps=400, prims_as_objects=False):
    steps = []
    out = io.StringIO()
    try:
        code = compile(src, "<pm>", "exec")
    except SyntaxError as e:
        return json.dumps({"error": f"SyntaxError: {e.msg} (line {e.lineno})", "steps": []})

    def short(v, n=40):
        r = repr(v)
        return r if len(r) <= n else r[: n - 1] + "…"

    def snapshot(frame, line, event, retval=None):
        heap = {}
        order = []

        def enc(v, depth=0):
            if isinstance(v, _PRIMS) and not (prims_as_objects and isinstance(v, (int, float, str))):
                return {"p": short(v), "t": type(v).__name__}
            if isinstance(v, types.ModuleType):
                return {"p": f"<module {v.__name__}>", "t": "module"}
            oid = str(id(v))
            if oid in heap or depth > 6:
                return {"r": oid}
            node = {"t": type(v).__name__, "id": hex(id(v))}
            heap[oid] = node
            order.append(oid)
            try:
                if isinstance(v, (list, tuple)):
                    node["k"] = "seq"
                    node["items"] = [enc(x, depth + 1) for x in v[:12]]
                    node["more"] = max(0, len(v) - 12)
                elif isinstance(v, (set, frozenset)):
                    node["k"] = "set"
                    items = list(v)[:12]
                    node["items"] = [enc(x, depth + 1) for x in items]
                    node["more"] = max(0, len(v) - 12)
                elif isinstance(v, dict):
                    node["k"] = "map"
                    node["items"] = [[enc(k, depth + 1), enc(val, depth + 1)]
                                     for k, val in list(v.items())[:12]]
                    node["more"] = max(0, len(v) - 12)
                elif isinstance(v, (types.FunctionType, types.BuiltinFunctionType)):
                    node["k"] = "func"
                    node["label"] = f"function {v.__name__}"
                elif isinstance(v, type):
                    node["k"] = "func"
                    node["label"] = f"class {v.__name__}"
                elif isinstance(v, types.ModuleType):
                    node["k"] = "func"
                    node["label"] = f"module {v.__name__}"
                elif isinstance(v, (int, float, str)):
                    node["k"] = "prim"
                    node["label"] = short(v)
                elif hasattr(v, "__dict__") or hasattr(type(v), "__slots__"):
                    node["k"] = "map"
                    attrs = {}
                    if hasattr(v, "__dict__"):
                        attrs.update(vars(v))
                    for s in getattr(type(v), "__slots__", ()):
                        if hasattr(v, s):
                            attrs[s] = getattr(v, s)
                    node["items"] = [[{"p": k, "t": "attr"}, enc(val, depth + 1)]
                                     for k, val in list(attrs.items())[:12]]
                    node["inst"] = True
                else:
                    node["k"] = "func"
                    node["label"] = short(v)
            except Exception:
                node["k"] = "func"
                node["label"] = "<unrepresentable>"
            return {"r": oid}

        frames = []
        f = frame
        stack = []
        while f is not None:
            if f.f_code.co_filename == "<pm>":
                stack.append(f)
            f = f.f_back
        for fr in reversed(stack):
            name = "Global frame" if fr.f_code.co_name == "<module>" else fr.f_code.co_name + "()"
            vars_ = []
            for k, v in fr.f_locals.items():
                if k in _SKIP_NAMES or k.startswith("_pm_"):
                    continue
                vars_.append([k, enc(v)])
            frames.append({"name": name, "vars": vars_})
        if event == "return" and frames and frame.f_code.co_name != "<module>":
            frames[-1]["vars"].append(["⮐ return", enc(retval)])
        return {"line": line, "event": event, "frames": frames,
                "heap": [dict(heap[o], key=o) for o in order], "out": out.getvalue()}

    class Stop(Exception):
        pass

    def local_tracer(frame, event, arg):
        if frame.f_code.co_filename != "<pm>":
            return None
        if event in ("line", "return"):
            if len(steps) >= max_steps:
                raise Stop()
            steps.append(snapshot(frame, frame.f_lineno, event, arg))
        return local_tracer

    def global_tracer(frame, event, arg):
        if frame.f_code.co_filename == "<pm>":
            return local_tracer
        return None

    g = {"__name__": "__main__"}
    old_out = sys.stdout
    err = None
    sys.stdout = out
    sys.settrace(global_tracer)
    try:
        exec(code, g)
    except Stop:
        err = f"Stopped after {max_steps} steps (visualizer limit)."
    except BaseException as e:  # noqa: BLE001 - show any error to the learner
        tb = traceback.extract_tb(e.__traceback__)
        ln = next((t.lineno for t in reversed(tb) if t.filename == "<pm>"), None)
        err = f"{type(e).__name__}: {e}" + (f" (line {ln})" if ln else "")
    finally:
        sys.settrace(None)
        sys.stdout = old_out
    if steps:
        steps[-1]["out"] = out.getvalue()
    return json.dumps({"error": err, "steps": steps})
