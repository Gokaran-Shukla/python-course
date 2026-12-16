/* Memory-model visualizer: renders the trace produced by tracer.py.
 * Left: the code with the current line. Middle: frames (names). Right: heap (objects).
 * SVG arrows go from each name to the object it references. */
(function () {
  "use strict";
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function valHtml(v, srcKey) {
    if (!v) return "";
    if ("p" in v) return `<span class="vprim t-${esc(v.t)}">${esc(v.p)}</span>`;
    return `<span class="vref" data-from="${srcKey}" data-to="${esc(v.r)}">●</span>`;
  }

  function render(panel, trace, code) {
    const steps = trace.steps || [];
    const lines = code.split("\n");
    if (!steps.length) {
      panel.innerHTML = `<div class="output err">${esc(trace.error || "Nothing to show.")}</div>`;
      return;
    }
    panel.innerHTML = `
      <div class="viz-controls">
        <button class="cbtn" data-a="first" title="First step">⏮</button>
        <button class="cbtn" data-a="prev" title="Previous step (←)">◀</button>
        <input type="range" min="0" max="${steps.length - 1}" value="0" aria-label="Step">
        <button class="cbtn" data-a="next" title="Next step (→)">▶</button>
        <button class="cbtn" data-a="last" title="Last step">⏭</button>
        <button class="cbtn" data-a="play" title="Auto-play">⏵ Play</button>
        <span class="viz-step"></span>
        <button class="cbtn" data-a="close" title="Close">✕</button>
      </div>
      <div class="viz-grid">
        <div class="viz-code"></div>
        <div class="viz-mem"><div class="viz-frames"></div><div class="viz-heap"></div><svg class="viz-arrows"></svg></div>
      </div>
      <div class="viz-out"></div>
      <div class="viz-legend">Names live in <b>frames</b>; objects live on the <b>heap</b>. An arrow means "this name refers to that object".
      Two arrows to one box = aliasing. Small immutable values (ints, strs, None) are drawn inline for clarity, but they are objects too.</div>
      ${trace.error ? `<div class="output err">${esc(trace.error)}</div>` : ""}`;
    const slider = panel.querySelector("input[type=range]");
    const codeEl = panel.querySelector(".viz-code");
    const framesEl = panel.querySelector(".viz-frames");
    const heapEl = panel.querySelector(".viz-heap");
    const svg = panel.querySelector(".viz-arrows");
    const memEl = panel.querySelector(".viz-mem");
    const outEl = panel.querySelector(".viz-out");
    const stepEl = panel.querySelector(".viz-step");
    let cur = 0, timer = null;

    function draw(i) {
      cur = Math.max(0, Math.min(steps.length - 1, i));
      slider.value = cur;
      const s = steps[cur];
      const prevLine = cur > 0 ? steps[cur - 1].line : null;
      stepEl.textContent = `Step ${cur + 1} / ${steps.length}` + (s.event === "return" ? " · returning" : "");
      codeEl.innerHTML = lines.map((l, k) => {
        const n = k + 1;
        const cls = n === s.line ? "cur" : n === prevLine ? "prev" : "";
        return `<div class="vl ${cls}"><span class="vn">${n}</span><span class="vtxt">${esc(l) || " "}</span></div>`;
      }).join("");
      let k = 0;
      framesEl.innerHTML = '<div class="col-title">Frames</div>' + s.frames.map((f, fi) => `
        <div class="vframe ${fi === s.frames.length - 1 ? "active" : ""}"><div class="vframe-name">${esc(f.name)}</div>
        ${f.vars.map(([n, v]) => `<div class="vvar"><span class="vname">${esc(n)}</span><span class="vslot">${valHtml(v, "f" + k++)}</span></div>`).join("") || '<div class="muted small">(no names yet)</div>'}
        </div>`).join("");
      heapEl.innerHTML = '<div class="col-title">Heap objects</div>' + s.heap.map((o) => {
        let inner = "";
        if (o.k === "seq" || o.k === "set") {
          inner = `<div class="vcells ${o.k}">${o.items.map((v, j) => `<div class="vcell"><span class="vidx">${o.k === "seq" ? j : ""}</span>${valHtml(v, "h" + k++)}</div>`).join("") || '<span class="muted small">empty</span>'}${o.more ? `<div class="vcell more">+${o.more}</div>` : ""}</div>`;
        } else if (o.k === "map") {
          inner = `<div class="vmap">${o.items.map(([kk, vv]) => `<div class="vrow"><span class="vkey">${valHtml(kk, "h" + k++)}</span><span class="vval">${valHtml(vv, "h" + k++)}</span></div>`).join("") || '<span class="muted small">empty</span>'}</div>`;
        } else {
          inner = `<div class="vlabel">${esc(o.label || "")}</div>`;
        }
        return `<div class="vobj k-${o.k}" data-key="${esc(o.key)}"><div class="vobj-head"><span class="vtype">${esc(o.inst ? o.t + " instance" : o.t)}</span><span class="vid">${esc(o.id)}</span></div>${inner}</div>`;
      }).join("");
      outEl.innerHTML = s.out ? `<div class="col-title">Printed output</div><pre>${esc(s.out)}</pre>` : "";
      requestAnimationFrame(arrows);
      const curLine = codeEl.querySelector(".cur");
      if (curLine) curLine.scrollIntoView({ block: "nearest" });
    }

    function arrows() {
      const box = memEl.getBoundingClientRect();
      svg.setAttribute("width", memEl.scrollWidth); svg.setAttribute("height", memEl.scrollHeight);
      let paths = '<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" class="ahead"/></marker></defs>';
      memEl.querySelectorAll(".vref").forEach((dot) => {
        const tgt = memEl.querySelector(`.vobj[data-key="${CSS.escape(dot.dataset.to)}"]`);
        if (!tgt) return;
        const a = dot.getBoundingClientRect(), b = tgt.getBoundingClientRect();
        const x1 = a.left + a.width / 2 - box.left + memEl.scrollLeft, y1 = a.top + a.height / 2 - box.top + memEl.scrollTop;
        const toLeft = b.left - box.left + memEl.scrollLeft;
        const x2 = x1 < toLeft ? toLeft - 2 : b.right - box.left + memEl.scrollLeft + 2;
        const y2 = b.top - box.top + memEl.scrollTop + 14;
        const dx = Math.max(30, Math.abs(x2 - x1) / 2);
        const c1 = x1 + dx, c2 = x2 < x1 ? x2 + dx : x2 - dx;
        paths += `<path d="M${x1},${y1} C${c1},${y1} ${c2},${y2} ${x2},${y2}" class="arrow" marker-end="url(#ah)"/>`;
      });
      svg.innerHTML = paths;
    }

    panel.querySelector(".viz-controls").addEventListener("click", (e) => {
      const a = e.target.dataset && e.target.dataset.a; if (!a) return;
      if (a === "first") draw(0);
      if (a === "prev") draw(cur - 1);
      if (a === "next") draw(cur + 1);
      if (a === "last") draw(steps.length - 1);
      if (a === "close") { clearInterval(timer); panel.hidden = true; panel.innerHTML = ""; }
      if (a === "play") {
        if (timer) { clearInterval(timer); timer = null; e.target.textContent = "⏵ Play"; return; }
        e.target.textContent = "⏸ Pause";
        timer = setInterval(() => { if (cur >= steps.length - 1) { clearInterval(timer); timer = null; e.target.textContent = "⏵ Play"; return; } draw(cur + 1); }, 700);
      }
    });
    slider.addEventListener("input", () => draw(+slider.value));
    panel.tabIndex = 0;
    panel.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") { e.preventDefault(); draw(cur + 1); }
      if (e.key === "ArrowLeft") { e.preventDefault(); draw(cur - 1); }
    });
    window.addEventListener("resize", () => requestAnimationFrame(arrows));
    memEl.addEventListener("scroll", () => requestAnimationFrame(arrows));
    draw(0);
    panel.focus({ preventScroll: true });
  }
  window.PMViz = { render };
})();
