/* Python Mastery – front-end application.
 * Everything is defensive: every feature is wrapped so one failure never breaks the page. */
(function () {
  "use strict";
  const ROOT = document.body.dataset.root || "";
  const PAGE = document.body.dataset.page || "";
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const safe = (name, fn) => { try { fn(); } catch (e) { console.error("[PM] " + name + " failed:", e); } };

  /* ------------------------------------------------------------ storage */
  const KEY = "pm-progress-v1";
  let memStore = null;
  const Store = {
    load() {
      try { return JSON.parse(localStorage.getItem(KEY)) || {}; }
      catch (e) { return memStore || {}; }
    },
    save(d) {
      try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { memStore = d; }
    },
    update(fn) { const d = data(); fn(d); this.save(d); return d; },
  };
  function data() {
    const d = Store.load();
    d.quiz = d.quiz || {}; d.done = d.done || {}; d.review = d.review || []; d.code = d.code || {}; d.ex = d.ex || {};
    return d;
  }

  /* ------------------------------------------------------------ toast */
  let toastTimer;
  function toast(msg) {
    const t = $("#toast"); if (!t) return;
    t.textContent = msg; t.hidden = false; t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.classList.remove("show"); setTimeout(() => (t.hidden = true), 300); }, 2200);
  }
  window.PMToast = toast;

  /* ------------------------------------------------------------ chrome */
  safe("theme", () => {
    $("#theme-btn").addEventListener("click", () => {
      const cur = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = cur;
      try { localStorage.setItem("pm-theme", cur); } catch (e) {}
    });
  });
  safe("menu", () => {
    const sb = $("#sidebar");
    $("#menu-btn").addEventListener("click", () => sb.classList.toggle("open"));
    document.addEventListener("click", (e) => {
      if (sb.classList.contains("open") && !sb.contains(e.target) && e.target.id !== "menu-btn") sb.classList.remove("open");
    });
  });
  safe("readbar", () => {
    const bar = $("#readbar");
    const upd = () => {
      const h = document.documentElement.scrollHeight - innerHeight;
      bar.style.width = (h > 0 ? (scrollY / h) * 100 : 0) + "%";
    };
    addEventListener("scroll", upd, { passive: true }); upd();
  });

  /* ------------------------------------------------------------ Python engine (worker) */
  const Py = {
    worker: null, state: "idle", pending: new Map(), seq: 0, readyPromise: null, listeners: [],
    onState(fn) { this.listeners.push(fn); },
    setState(s, info) { this.state = s; this.listeners.forEach((f) => { try { f(s, info); } catch (e) {} }); },
    start() {
      if (this.readyPromise) return this.readyPromise;
      this.setState("loading");
      this.readyPromise = new Promise((resolve, reject) => {
        let w;
        try { w = new Worker(ROOT + "assets/py-worker.js"); }
        catch (e) {
          this.setState("failed", "Your browser blocked the Python worker (open the site over http(s), not file://).");
          this.readyPromise = null; return reject(e);
        }
        this.worker = w;
        const bootTimer = setTimeout(() => {
          this.setState("failed", "Python took too long to download. Check your connection and retry.");
          w.terminate(); this.worker = null; this.readyPromise = null; reject(new Error("timeout"));
        }, 90000);
        w.onmessage = (ev) => {
          const m = ev.data;
          if (m.type === "ready") { clearTimeout(bootTimer); this.setState("ready", m.version); resolve(); return; }
          if (m.type === "fatal") {
            clearTimeout(bootTimer); this.setState("failed", "Could not load Python: " + m.error);
            this.readyPromise = null; reject(new Error(m.error)); return;
          }
          const p = this.pending.get(m.id);
          if (p) { this.pending.delete(m.id); clearTimeout(p.timer); p.resolve(m); }
        };
        w.onerror = (e) => {
          clearTimeout(bootTimer);
          this.setState("failed", "Python worker error: " + (e.message || "unknown"));
          this.readyPromise = null; reject(e);
        };
        w.postMessage({ type: "init", tracer: window.PM_TRACER || "" });
      });
      return this.readyPromise;
    },
    restart(reason) {
      if (this.worker) this.worker.terminate();
      this.worker = null; this.readyPromise = null;
      for (const [, p] of this.pending) { clearTimeout(p.timer); p.resolve({ type: "killed", error: reason }); }
      this.pending.clear();
      this.setState("idle");
    },
    async run(code, mode = "run", timeoutMs = 12000, tests = null) {
      await this.start();
      const id = ++this.seq;
      // Heavy scientific packages (numpy, pandas, scipy, matplotlib) download on first import:
      // give those cells a longer budget before declaring an infinite loop.
      if (/^\s*(import|from)\s+(pandas|scipy|matplotlib|sklearn)/m.test(code)) timeoutMs = Math.max(timeoutMs, 90000);
      else if (/^\s*(import|from)\s+numpy/m.test(code)) timeoutMs = Math.max(timeoutMs, 45000);
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          this.restart("Stopped: the code ran longer than " + Math.round(timeoutMs / 1000) + " s (infinite loop?). Python was restarted.");
        }, timeoutMs);
        this.pending.set(id, { resolve, timer });
        this.worker.postMessage({ id, code, mode, tests });
      });
    },
    stop() { this.restart("Stopped by you. Python was restarted."); },
  };
  window.PMPy = Py;

  // global status pill
  safe("pystatus", () => {
    const pill = document.createElement("div");
    pill.className = "py-status"; pill.hidden = true;
    document.body.appendChild(pill);
    Py.onState((s, info) => {
      pill.hidden = false;
      pill.dataset.state = s;
      pill.textContent = { loading: "⏳ Loading Python (first time ~10 MB)…", ready: "🐍 Python " + (info || "") + " ready",
        failed: "⚠ " + info, idle: "Python idle" }[s] || s;
      if (s === "ready") setTimeout(() => (pill.hidden = true), 2500);
    });
  });

  /* ------------------------------------------------------------ code blocks */
  function imagesHtml(imgs) {
    if (!imgs || !imgs.length) return "";
    return '<div class="figs">' + imgs.map((b, i) => `<img alt="Figure ${i + 1}" src="data:image/png;base64,${b}">`).join("") + "</div>";
  }
  window.PMImagesHtml = imagesHtml;
  function escapeHtml(s) { return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

  function setupCode(block, idx) {
    const raw = $("textarea.raw", block);
    if (!raw) return;
    const original = raw.value;
    const actions = $(".code-actions", block);
    const pre = $("pre", block);
    const btn = (label, cls, title) => {
      const b = document.createElement("button");
      b.className = "cbtn " + (cls || ""); b.textContent = label; if (title) b.title = title;
      actions.appendChild(b); return b;
    };
    const copyBtn = btn("Copy", "", "Copy code");
    copyBtn.addEventListener("click", async () => {
      const text = editor ? editor.value : original;
      try { await navigator.clipboard.writeText(text); toast("Copied ✓"); }
      catch (e) { const ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove(); toast("Copied ✓"); }
    });
    if (!block.classList.contains("runnable")) return;

    const storeKey = (PAGE === "playground") ? "playground" : (location.pathname.split("/").pop() + "#" + idx);
    let editor = null;
    const editBtn = btn("✎ Edit", "", "Edit this code");
    const resetBtn = btn("↺ Reset", "", "Restore original code"); resetBtn.hidden = true;
    let vizBtn = null;
    if (block.classList.contains("viz")) vizBtn = btn("🧠 Visualize memory", "viz-btn", "Step through and watch names and objects");
    const runBtn = btn("▶ Run", "run", "Run (Ctrl+Enter)");
    const stopBtn = btn("■ Stop", "stop", "Stop execution"); stopBtn.hidden = true;
    const outEl = document.createElement("div"); outEl.className = "output"; outEl.hidden = true;
    block.appendChild(outEl);
    const vizEl = document.createElement("div"); vizEl.className = "viz-panel"; vizEl.hidden = true;
    block.appendChild(vizEl);

    function openEditor(text) {
      if (editor) return;
      editor = document.createElement("textarea");
      editor.className = "editor"; editor.spellcheck = false; editor.value = text;
      editor.setAttribute("aria-label", "Code editor");
      const fit = () => { editor.style.height = "auto"; editor.style.height = Math.max(80, editor.scrollHeight + 4) + "px"; };
      editor.addEventListener("input", () => {
        fit();
        Store.update((d) => { d.code = d.code || {}; d.code[storeKey] = editor.value; });
      });
      editor.addEventListener("keydown", (e) => {
        if (e.key === "Tab") {
          e.preventDefault();
          const s = editor.selectionStart, en = editor.selectionEnd;
          editor.value = editor.value.slice(0, s) + "    " + editor.value.slice(en);
          editor.selectionStart = editor.selectionEnd = s + 4; fit();
        } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); execute(); }
        else if (e.key === "Enter" && e.shiftKey && vizBtn) { e.preventDefault(); visualize(); }
      });
      pre.hidden = true; block.insertBefore(editor, pre.nextSibling);
      fit(); editBtn.textContent = "✓ Editing"; editBtn.disabled = true; resetBtn.hidden = false;
    }
    const saved = data().code[storeKey];
    if (PAGE === "playground") openEditor(saved != null ? saved : original);
    else if (saved != null && saved !== original) openEditor(saved);

    editBtn.addEventListener("click", () => { openEditor(original); editor.focus(); });
    resetBtn.addEventListener("click", () => {
      if (editor) { editor.value = original; editor.dispatchEvent(new Event("input")); }
      Store.update((d) => { if (d.code) delete d.code[storeKey]; });
      toast("Code reset");
    });
    block.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); execute(); } });

    const code = () => (editor ? editor.value : original);
    let busy = false;
    async function execute() {
      if (busy) return;
      busy = true; runBtn.disabled = true; stopBtn.hidden = false;
      outEl.hidden = false; outEl.className = "output running";
      outEl.textContent = Py.state === "ready" ? "Running…" : "Starting Python in your browser (first run downloads ~10 MB, later runs are instant)…";
      const t0 = performance.now();
      try {
        const r = await Py.run(code(), "run");
        const ms = Math.round(performance.now() - t0);
        if (r.type === "done") {
          outEl.className = "output ok";
          const hasImg = r.images && r.images.length;
          outEl.innerHTML = (r.out ? escapeHtml(r.out) : (hasImg ? "" : '<span class="muted">(no output)</span>')) + imagesHtml(r.images) + `<span class="timing">✓ ${ms} ms</span>`;
        } else if (r.type === "error") {
          outEl.className = "output err";
          outEl.innerHTML = (r.out ? escapeHtml(r.out) : "") + imagesHtml(r.images) + '<span class="tb">' + escapeHtml(r.error) + "</span>";
        } else {
          outEl.className = "output err"; outEl.textContent = r.error || "Stopped.";
        }
      } catch (e) {
        outEl.className = "output err";
        outEl.textContent = "Python could not start here (" + (e.message || e) + "). You can still copy the code and run it locally with python3.";
      } finally {
        busy = false; runBtn.disabled = false; stopBtn.hidden = true;
      }
    }
    async function visualize() {
      if (busy) return;
      busy = true; vizBtn.disabled = true;
      vizEl.hidden = false; vizEl.innerHTML = '<div class="muted pad">Tracing execution…</div>';
      try {
        const r = await Py.run(code(), "trace", 15000);
        if (r.type !== "trace") throw new Error(r.error || "trace failed");
        window.PMViz.render(vizEl, JSON.parse(r.data), code());
      } catch (e) {
        vizEl.innerHTML = '<div class="output err">Visualizer error: ' + escapeHtml(String(e.message || e)) + "</div>";
      } finally { busy = false; vizBtn.disabled = false; }
    }
    runBtn.addEventListener("click", execute);
    stopBtn.addEventListener("click", () => Py.stop());
    if (vizBtn) vizBtn.addEventListener("click", visualize);
  }

  safe("code", () => $$(".code").forEach((b, i) => safe("code#" + i, () => setupCode(b, i))));

  /* ------------------------------------------------------------ auto-graded exercises */
  function setupExercise(el) {
    const eid = el.dataset.eid;
    const starter = $("textarea.ex-starter", el).value;
    let tests = [];
    try { tests = JSON.parse($("textarea.ex-tests", el).value); } catch (e) {}
    const wrap = $(".ex-editor-wrap", el);
    const status = $(".ex-status", el);
    const results = $(".ex-results", el);
    const runBtn = $(".ex-run", el), resetBtn = $(".ex-reset", el);
    const key = "ex:" + eid;
    const ed = document.createElement("textarea");
    ed.className = "editor"; ed.spellcheck = false; ed.setAttribute("aria-label", "Exercise code editor");
    const saved = data().code[key];
    ed.value = saved != null ? saved : starter;
    const fit = () => { ed.style.height = "auto"; ed.style.height = Math.max(110, ed.scrollHeight + 4) + "px"; };
    ed.addEventListener("input", () => { fit(); Store.update((d) => { d.code[key] = ed.value; }); });
    ed.addEventListener("keydown", (e) => {
      if (e.key === "Tab") {
        e.preventDefault();
        const st = ed.selectionStart, en = ed.selectionEnd;
        ed.value = ed.value.slice(0, st) + "    " + ed.value.slice(en);
        ed.selectionStart = ed.selectionEnd = st + 4; fit();
      } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); grade(); }
    });
    wrap.appendChild(ed); setTimeout(fit, 0);
    const markSolved = () => { status.textContent = "✓ Solved"; status.className = "ex-status solved"; el.classList.add("solved"); };
    if (data().ex && data().ex[eid]) markSolved();
    resetBtn.addEventListener("click", () => {
      if (ed.value !== starter && !confirm("Replace your code with the starter code?")) return;
      ed.value = starter; ed.dispatchEvent(new Event("input"));
    });
    let busy = false;
    async function grade() {
      if (busy) return;
      busy = true; runBtn.disabled = true;
      results.hidden = false; results.className = "ex-results running";
      results.textContent = Py.state === "ready" ? "Running the tests…" : "Starting Python in your browser (first run downloads ~10 MB)…";
      try {
        const r = await Py.run(ed.value, "test", 30000, tests);
        if (r.type === "killed" || (r.type === "error" && !r.results)) {
          results.className = "ex-results err";
          results.innerHTML = '<span class="tb">' + escapeHtml(r.error || "Stopped.") + "</span>";
          return;
        }
        // Setup lines (no assert) are executed but only reported if they fail.
        const res = (r.results || []).filter(([src, ok]) => /\bassert\b/.test(src) || !ok);
        const passed = res.filter((x) => x[1]).length;
        let html = "";
        if (r.error) {
          html += `<div class="ex-sum bad">Your code raised an error before the tests could run.</div><span class="tb">${escapeHtml(r.error)}</span>`;
        } else {
          const all = passed === res.length && res.length > 0;
          html += `<div class="ex-sum ${all ? "good" : "bad"}">${all ? "🎉 All " + res.length + " tests passed!" : passed + " / " + res.length + " tests passed"}</div>`;
          html += '<ul class="ex-list">' + res.map(([src, ok, msg]) =>
            `<li class="${ok ? "pass" : "fail"}"><span class="ex-mark">${ok ? "✓" : "✗"}</span><code>${escapeHtml(src.split("\n")[0].slice(0, 140))}</code>${ok ? "" : `<div class="ex-msg">${escapeHtml(msg)}</div>`}</li>`).join("") + "</ul>";
          if (all) {
            Store.update((d) => { d.ex = d.ex || {}; d.ex[eid] = Date.now(); });
            markSolved(); refreshScores(); toast("🎉 Exercise solved!");
          }
        }
        if (r.out) html += `<div class="ex-out"><div class="col-title">Printed output</div><pre>${escapeHtml(r.out)}</pre></div>`;
        html += imagesHtml(r.images);
        results.className = "ex-results"; results.innerHTML = html;
      } catch (e) {
        results.className = "ex-results err";
        results.textContent = "Python could not start here (" + (e.message || e) + "). Copy the code and the tests below and run them locally.";
      } finally { busy = false; runBtn.disabled = false; }
    }
    runBtn.addEventListener("click", grade);
  }
  safe("exercises", () => $$(".exercise").forEach((el) => safe("ex", () => setupExercise(el))));

  /* ------------------------------------------------------------ quizzes */
  function gradeQuiz(el) {
    const opts = $$(".opt", el);
    const chosen = opts.map((o) => $("input", o).checked);
    if (!chosen.some(Boolean)) { toast("Pick an answer first"); return null; }
    const ok = opts.every((o, i) => (o.dataset.correct === "1") === chosen[i]);
    opts.forEach((o, i) => {
      const c = o.dataset.correct === "1";
      o.classList.toggle("correct", c);
      o.classList.toggle("wrong", chosen[i] && !c);
      o.classList.toggle("missed", !chosen[i] && c && el.dataset.type === "multi");
      $("input", o).disabled = true;
    });
    return ok;
  }
  function showVerdict(el, ok) {
    const v = $(".verdict", el);
    v.textContent = ok ? "✓ Correct!" : (el.dataset.type === "multi" ? "✗ Not quite: the correct set is highlighted." : "✗ Not quite.");
    v.className = "verdict " + (ok ? "good" : "bad");
    $(".explain", el).hidden = false;
    $(".check", el).hidden = true;
    const retry = $(".retry", el); if (retry) retry.hidden = false;
    el.classList.add("answered");
  }
  function resetQuiz(el) {
    $$(".opt", el).forEach((o) => { o.classList.remove("correct", "wrong", "missed"); const i = $("input", o); i.disabled = false; i.checked = false; });
    $(".verdict", el).textContent = ""; $(".explain", el).hidden = true;
    $(".check", el).hidden = false;
    const retry = $(".retry", el); if (retry) retry.hidden = true;
    el.classList.remove("answered");
  }
  window.PMQuiz = { gradeQuiz, showVerdict, resetQuiz };

  safe("quiz", () => {
    $$(".quiz").forEach((el) => {
      const qid = el.dataset.qid;
      $(".check", el).addEventListener("click", () => {
        const ok = gradeQuiz(el); if (ok === null) return;
        showVerdict(el, ok);
        Store.update((d) => {
          d.quiz = d.quiz || {}; d.review = d.review || [];
          const prev = d.quiz[qid] || { tries: 0 };
          d.quiz[qid] = { ok: prev.ok || ok, first: prev.tries === 0 ? ok : prev.first, tries: prev.tries + 1, t: Date.now() };
          if (!ok && !d.review.includes(qid)) d.review.push(qid);
          if (ok) d.review = d.review.filter((x) => x !== qid);
        });
        refreshScores();
      });
      $(".retry", el).addEventListener("click", () => resetQuiz(el));
      const st = data().quiz[qid];
      if (st && st.ok) el.classList.add("was-correct");
    });
  });

  /* ------------------------------------------------------------ progress widgets */
  function modStats(m, d) {
    const exs = m.exercises || [];
    const qok = m.quizzes.filter((q) => d.quiz[q] && d.quiz[q].ok).length;
    const exok = exs.filter((e) => d.ex[e]).length;
    const total = m.quizzes.length + exs.length;
    const ok = qok + exok;
    const tried = m.quizzes.filter((q) => d.quiz[q]).length;
    return { total, ok, qok, exok, qtotal: m.quizzes.length, extotal: exs.length, tried,
             pct: total ? Math.round((ok / total) * 100) : 0, done: !!d.done[m.id] };
  }
  function ring(pct, done) {
    const r = 14, c = 2 * Math.PI * r;
    return `<svg viewBox="0 0 36 36" class="ringsvg${done ? " done" : ""}"><circle cx="18" cy="18" r="${r}" class="bg"/>` +
      `<circle cx="18" cy="18" r="${r}" class="fg" stroke-dasharray="${(c * pct) / 100} ${c}"/>` +
      `<text x="18" y="21.5">${done ? "✓" : pct}</text></svg>`;
  }
  function refreshScores() {
    const M = window.PM_MANIFEST || []; const d = data();
    M.forEach((m) => {
      const s = modStats(m, d);
      $$(`.mprog[data-mod="${m.id}"]`).forEach((e) => { e.textContent = s.done ? "✓" : s.ok ? s.pct + "%" : ""; e.classList.toggle("done", s.done); });
      $$(`.ring[data-mod="${m.id}"]`).forEach((e) => (e.innerHTML = ring(s.pct, s.done)));
      $$(`.mod-score[data-mod="${m.id}"]`).forEach((e) => {
        e.innerHTML = `<div class="meter"><div style="width:${s.pct}%"></div></div><span>${s.qok}/${s.qtotal} quizzes · ${s.exok}/${s.extotal} exercises${s.done ? " · module completed ✓" : ""}</span>`;
      });
    });
    safe("hero", () => {
      const hs = $("#hero-stats"); if (!hs) return;
      const all = M.reduce((a, m) => a + m.quizzes.length, 0);
      const ok = Object.values(d.quiz).filter((q) => q.ok).length;
      const done = Object.keys(d.done).length;
      const allEx = M.reduce((a, m) => a + (m.exercises || []).length, 0);
      const exDone = Object.keys(d.ex).length;
      hs.innerHTML = `<div><b>${ok}</b><span>/ ${all} quizzes solved</span></div><div><b>${exDone}</b><span>/ ${allEx} exercises passed</span></div><div><b>${done}</b><span>/ ${M.length} modules done</span></div><div><b>${d.review.length}</b><span>in review deck</span></div>`;
      const cont = $("#continue-btn");
      if (d.last && cont) {
        const m = M.find((x) => x.id === d.last);
        if (m) { cont.href = "modules/" + m.id + ".html"; cont.textContent = `Continue: ${String(m.num).padStart(2, "0")}. ${m.title} →`; }
      }
    });
  }
  safe("scores", refreshScores);

  safe("lastvisit", () => {
    const art = $("article.module[data-module]");
    if (art) Store.update((d) => (d.last = art.dataset.module));
  });
  safe("markdone", () => {
    const b = $("#mark-done"); if (!b) return;
    const mod = b.dataset.mod;
    const upd = () => { const done = !!data().done[mod]; b.textContent = done ? "Completed ✓ (click to undo)" : "Mark module as completed ✓"; b.classList.toggle("ghost", done); };
    b.addEventListener("click", () => {
      Store.update((d) => { if (d.done[mod]) delete d.done[mod]; else { d.done[mod] = Date.now(); } });
      upd(); refreshScores(); if (data().done[mod]) toast("🎉 Module completed!");
    });
    upd();
  });

  /* ------------------------------------------------------------ search */
  safe("search", () => {
    const inp = $("#search"), box = $("#search-results");
    const docs = window.PM_SEARCH || [];
    let sel = -1;
    function run() {
      const q = inp.value.trim().toLowerCase();
      if (q.length < 2) { box.hidden = true; return; }
      const terms = q.split(/\s+/);
      const res = [];
      for (const d of docs) {
        const t = d.t.toLowerCase(), x = d.x.toLowerCase();
        let score = 0, ok = true;
        for (const term of terms) {
          const inT = t.includes(term), cnt = x.split(term).length - 1;
          if (!inT && !cnt) { ok = false; break; }
          score += (inT ? 20 : 0) + Math.min(cnt, 10);
        }
        if (ok) res.push({ d, score });
      }
      res.sort((a, b) => b.score - a.score);
      sel = -1;
      if (!res.length) { box.innerHTML = '<div class="sr-empty">No results</div>'; box.hidden = false; return; }
      box.innerHTML = res.slice(0, 12).map(({ d }) => {
        const x = d.x, i = x.toLowerCase().indexOf(terms[0]);
        const snip = escapeHtml(x.slice(Math.max(0, i - 50), i + 110)).replace(new RegExp("(" + terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")", "gi"), "<mark>$1</mark>");
        return `<a class="sr" href="${ROOT}modules/${d.m}.html${d.s ? "#" + d.s : ""}"><span class="sr-mod">${escapeHtml(d.mt)}</span><b>${escapeHtml(d.t)}</b><span class="sr-snip">…${snip}…</span></a>`;
      }).join("");
      box.hidden = false;
    }
    let deb; inp.addEventListener("input", () => { clearTimeout(deb); deb = setTimeout(run, 120); });
    inp.addEventListener("keydown", (e) => {
      const items = $$(".sr", box);
      if (e.key === "ArrowDown") { sel = Math.min(sel + 1, items.length - 1); e.preventDefault(); }
      else if (e.key === "ArrowUp") { sel = Math.max(sel - 1, 0); e.preventDefault(); }
      else if (e.key === "Enter" && items[Math.max(sel, 0)]) { location.href = items[Math.max(sel, 0)].href; return; }
      else if (e.key === "Escape") { box.hidden = true; inp.blur(); return; }
      items.forEach((it, i) => it.classList.toggle("sel", i === sel));
    });
    document.addEventListener("click", (e) => { if (!box.contains(e.target) && e.target !== inp) box.hidden = true; });
    document.addEventListener("keydown", (e) => {
      const tag = (document.activeElement || {}).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "/") { e.preventDefault(); inp.focus(); }
      if (e.key === "n" || e.key === "p") {
        const a = $(e.key === "n" ? ".prevnext .next" : ".prevnext .prev"); if (a && a.href) location.href = a.href;
      }
    });
  });

  /* ------------------------------------------------------------ playground examples */
  safe("playground", () => {
    if (PAGE !== "playground") return;
    const ex = {
      "Aliasing vs copying": "a = [1, 2, 3]\nb = a\nc = list(a)\nb.append(4)\nprint(a, b, c)\nprint(a is b, a is c)",
      "Mutable default argument trap": "def add(item, bucket=[]):\n    bucket.append(item)\n    return bucket\n\nx = add(1)\ny = add(2)\nprint(x, y, x is y)",
      "Nested list trap": "grid = [[0] * 3] * 3\ngrid[0][0] = 1\nprint(grid)\nok = [[0] * 3 for _ in range(3)]\nok[0][0] = 1\nprint(ok)",
      "Linked list": "class Node:\n    def __init__(self, val, nxt=None):\n        self.val = val\n        self.next = nxt\n\nhead = Node(1, Node(2, Node(3)))\nprev, cur = None, head\nwhile cur:\n    cur.next, prev, cur = prev, cur, cur.next\nhead = prev\nprint(head.val, head.next.val)",
      "Recursion & frames": "def fact(n):\n    if n <= 1:\n        return 1\n    return n * fact(n - 1)\n\nprint(fact(4))",
      "Closures": "def counter():\n    count = 0\n    def inc():\n        nonlocal count\n        count += 1\n        return count\n    return inc\n\nc = counter()\nc(); c()\nprint(c())",
    };
    const box = $("#pg-examples");
    Object.entries(ex).forEach(([name, code]) => {
      const b = document.createElement("button"); b.className = "btn ghost small"; b.textContent = name;
      b.addEventListener("click", () => {
        const ed = $("#pg .editor"); if (!ed) return;
        ed.value = code; ed.dispatchEvent(new Event("input")); ed.focus(); window.scrollTo({ top: 0, behavior: "smooth" });
      });
      box.appendChild(b);
    });
  });

  /* ------------------------------------------------------------ progress page */
  safe("progresspage", () => {
    if (PAGE !== "progress") return;
    const M = window.PM_MANIFEST || [];
    const render = () => {
      const d = data();
      const rows = M.map((m) => {
        const s = modStats(m, d);
        return `<tr><td>${String(m.num).padStart(2, "0")}</td><td><a href="modules/${m.id}.html">${escapeHtml(m.title)}</a></td>` +
          `<td><div class="meter"><div style="width:${s.pct}%"></div></div></td><td>${s.qok}/${s.qtotal}</td><td>${s.exok}/${s.extotal}</td><td>${s.done ? "✓" : ""}</td></tr>`;
      }).join("");
      const all = M.reduce((a, m) => a + m.quizzes.length, 0);
      const ok = Object.values(d.quiz).filter((q) => q.ok).length;
      const first = Object.values(d.quiz).filter((q) => q.first).length;
      const tried = Object.keys(d.quiz).length;
      $("#progress-dash").innerHTML =
        `<div class="stat-row"><div><b>${ok}/${all}</b><span>quizzes solved</span></div>` +
        `<div><b>${tried ? Math.round((first / tried) * 100) : 0}%</b><span>right on first try</span></div>` +
        `<div><b>${Object.keys(d.done).length}/${M.length}</b><span>modules completed</span></div>` +
        `<div><b>${Object.keys(d.ex).length}/${M.reduce((a, m) => a + (m.exercises || []).length, 0)}</b><span>exercises passed</span></div>` +
        `<div><b>${d.review.length}</b><span>questions to review <a href="arena.html#review">→ practise</a></span></div></div>` +
        `<table class="prog-table"><thead><tr><th>#</th><th>Module</th><th>Mastery</th><th>Quizzes</th><th>Exercises</th><th>Done</th></tr></thead><tbody>${rows}</tbody></table>`;
    };
    render();
    $("#export-prog").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(data(), null, 1)], { type: "application/json" });
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "python-mastery-progress.json"; a.click();
    });
    $("#import-prog").addEventListener("change", async (e) => {
      try {
        const f = e.target.files[0]; const d = JSON.parse(await f.text());
        if (typeof d !== "object" || !d) throw new Error("bad file");
        Store.save(d); render(); refreshScores(); toast("Progress imported ✓");
      } catch (err) { toast("Could not import that file"); }
    });
    $("#reset-prog").addEventListener("click", () => {
      if (confirm("Erase all quiz results, completed modules and saved code in this browser?")) { Store.save({}); render(); refreshScores(); toast("Progress reset"); }
    });
  });

  /* ------------------------------------------------------------ practice arena */
  safe("arena", () => {
    if (PAGE !== "arena") return;
    const start = () => {
      const bank = window.PM_QUIZBANK; const M = window.PM_MANIFEST || [];
      if (!bank) { setTimeout(start, 100); return; }
      const setup = $("#arena-setup"), arena = $("#arena");
      setup.innerHTML =
        `<div class="arena-mods">${M.map((m) => `<label><input type="checkbox" value="${m.id}" checked> ${String(m.num).padStart(2, "0")}. ${escapeHtml(m.title)}</label>`).join("")}</div>` +
        `<div class="arena-opts"><button class="btn ghost small" id="ar-all">All</button><button class="btn ghost small" id="ar-none">None</button>` +
        `<label>Questions <select id="ar-n"><option>10</option><option selected>20</option><option>40</option><option value="9999">All</option></select></label>` +
        `<label>Pool <select id="ar-pool"><option value="all">All questions</option><option value="review">My review deck (got wrong)</option><option value="new">Not answered yet</option><option value="multi">Multiple-answer only</option></select></label>` +
        `<button class="btn" id="ar-go">Start ▶</button></div>`;
      if (location.hash === "#review") $("#ar-pool").value = "review";
      $("#ar-all").onclick = () => $$(".arena-mods input").forEach((i) => (i.checked = true));
      $("#ar-none").onclick = () => $$(".arena-mods input").forEach((i) => (i.checked = false));
      $("#ar-go").onclick = () => {
        const mods = new Set($$(".arena-mods input:checked").map((i) => i.value));
        const d = data(); const pool = $("#ar-pool").value;
        let qs = bank.filter((q) => mods.has(q.module));
        if (pool === "review") qs = qs.filter((q) => d.review.includes(q.id));
        if (pool === "new") qs = qs.filter((q) => !d.quiz[q.id]);
        if (pool === "multi") qs = qs.filter((q) => q.type === "multi");
        for (let i = qs.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [qs[i], qs[j]] = [qs[j], qs[i]]; }
        qs = qs.slice(0, +$("#ar-n").value);
        if (!qs.length) { toast("No questions match that selection"); return; }
        setup.hidden = true; play(qs, arena);
      };
    };
    function play(qs, arena) {
      let i = 0, score = 0; const results = [];
      const show = () => {
        if (i >= qs.length) return finish();
        const q = qs[i];
        const order = q.options.map((_, k) => k);
        for (let k = order.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [order[k], order[j]] = [order[j], order[k]]; }
        const inp = q.type === "single" ? "radio" : "checkbox";
        arena.innerHTML = `<div class="arena-top"><span>Question ${i + 1} / ${qs.length}</span><span>Score ${score}</span><div class="meter"><div style="width:${(i / qs.length) * 100}%"></div></div></div>` +
          `<div class="quiz" data-qid="${q.id}" data-type="${q.type}"><div class="quiz-head"><span class="quiz-tag">${escapeHtml(q.moduleTitle)}</span>` +
          `<span class="quiz-badge ${q.type}">${q.type === "single" ? "Single answer" : "Multiple answers — select all that apply"}</span></div>` +
          `<div class="quiz-q">${q.q}</div><div class="opts">${order.map((k) => `<label class="opt" data-correct="${q.correct.includes(k) ? 1 : 0}"><input type="${inp}" name="a"><span class="opt-text">${q.options[k]}</span></label>`).join("")}</div>` +
          `<div class="quiz-actions"><button class="btn check">Check answer</button><button class="btn next-q" hidden>Next →</button><span class="verdict"></span>` +
          `<a class="muted small" href="${ROOT}modules/${q.module}.html">open lesson ↗</a></div><div class="explain" hidden>${q.explain}</div></div>`;
        const el = $(".quiz", arena);
        $(".check", el).onclick = () => {
          const ok = window.PMQuiz.gradeQuiz(el); if (ok === null) return;
          window.PMQuiz.showVerdict(el, ok); $(".next-q", el).hidden = false;
          if (ok) score++;
          results.push({ q, ok });
          Store.update((d) => {
            const prev = d.quiz[q.id] || { tries: 0 };
            d.quiz[q.id] = { ok: prev.ok || ok, first: prev.tries === 0 ? ok : prev.first, tries: prev.tries + 1, t: Date.now() };
            d.review = d.review || [];
            if (!ok && !d.review.includes(q.id)) d.review.push(q.id);
            if (ok) d.review = d.review.filter((x) => x !== q.id);
          });
          $(".next-q", el).focus();
        };
        $(".next-q", el).onclick = () => { i++; show(); window.scrollTo({ top: 0 }); };
      };
      const finish = () => {
        const pct = Math.round((score / qs.length) * 100);
        const missed = results.filter((r) => !r.ok);
        arena.innerHTML = `<div class="arena-done"><h2>${pct >= 90 ? "🏆" : pct >= 70 ? "🎯" : "📚"} ${score} / ${qs.length} (${pct}%)</h2>` +
          `<p>${pct >= 90 ? "Excellent: you have mastered this material." : pct >= 70 ? "Solid. Review the misses below." : "Revisit the lessons linked below, then try again."}</p>` +
          (missed.length ? `<h3>Review these</h3><ul>${missed.map((r) => `<li><a href="${ROOT}modules/${r.q.module}.html">${escapeHtml(r.q.moduleTitle)}</a>: ${r.q.q.replace(/<[^>]+>/g, "").slice(0, 120)}…</li>`).join("")}</ul>` : "") +
          `<button class="btn" onclick="location.reload()">New round</button></div>`;
        refreshScores();
      };
      show();
    }
    start();
  });
})();
