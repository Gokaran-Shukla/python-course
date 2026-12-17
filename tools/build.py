#!/usr/bin/env python3
"""Static-site builder for the Python Mastery course.

Reads content/NN-slug.md files and produces a self-contained website in docs/
(served by GitHub Pages).  No runtime server is needed.

Custom markdown syntax (on top of standard Markdown):

    ```python            runnable + editable in the browser, tested by tools/check.py
    ```python viz        same, plus a "Visualize memory" step-through button
    ```python error      runnable, expected to raise (the traceback is the lesson)
    ```python norun      displayed only (threads, files, input(), ...) - syntax checked

    :::quiz single       one correct answer         :::quiz multi    several correct answers
    Question text (markdown)
    - [ ] wrong option
    - [x] correct option
    > Explanation shown after answering
    :::

    :::answer Optional summary            collapsible full solution
    ...markdown...
    :::

    :::note / :::warn / :::deep / :::tip   callout boxes (optional title after the keyword)
    :::
"""
from __future__ import annotations

import html
import json
import re
import shutil
import sys
from pathlib import Path

import markdown
from pygments import highlight
from pygments.formatters import HtmlFormatter
from pygments.lexers import get_lexer_by_name, TextLexer

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "content"
ASSETS = ROOT / "assets"
OUT = ROOT / "docs"

SITE_TITLE = "Python Mastery"
SITE_TAGLINE = "From first principles to expert: data structures, memory and performance"

MD_EXT = ["tables", "sane_lists", "attr_list", "md_in_html"]


# --------------------------------------------------------------------------- parsing
def parse_frontmatter(text: str) -> tuple[dict, str]:
    meta: dict = {}
    if text.startswith("---"):
        _, fm, body = text.split("---", 2)
        for line in fm.strip().splitlines():
            if ":" in line:
                k, v = line.split(":", 1)
                meta[k.strip()] = v.strip()
        return meta, body
    return meta, text


def split_tests(lines: list[str]) -> list[str]:
    """Split a tests block into individual tests: each top-level statement (plus its indented
    continuation lines) is one test. Lines starting with '#' are ignored."""
    tests: list[list[str]] = []
    for ln in lines:
        if not ln.strip() or ln.lstrip().startswith("#") and not ln.startswith(" "):
            continue
        cont = re.match(r"(except\b|else\s*:|elif\b|finally\s*:)", ln)
        prev = tests[-1][-1] if tests else ""
        if tests and (ln[0] in " \t" or cont or prev.lstrip().startswith("@")
                      or prev.rstrip().endswith(("(", "[", "{", ",", "\\"))):
            tests[-1].append(ln)
        else:
            tests.append([ln])
    return ["\n".join(t) for t in tests]


def slugify(s: str) -> str:
    s = re.sub(r"<[^>]+>", "", s)
    s = re.sub(r"[^\w\s.-]", "", s).strip().lower()
    return re.sub(r"[\s.]+", "-", s)


def md_inline(s: str) -> str:
    out = markdown.markdown(s, extensions=MD_EXT)
    if out.startswith("<p>") and out.endswith("</p>") and out.count("<p>") == 1:
        out = out[3:-4]
    return out


class Renderer:
    def __init__(self, module_id: str):
        self.module_id = module_id
        self.placeholders: dict[str, str] = {}
        self.quiz_count = 0
        self.code_count = 0
        self.quizzes: list[dict] = []
        self.exercises: list[str] = []
        self.current_concept = ""

    # placeholder mechanism keeps our HTML away from the markdown converter
    def ph(self, html_str: str) -> str:
        key = f"PHX{len(self.placeholders):05d}X"
        self.placeholders[key] = html_str
        return f"\n\n{key}\n\n"

    def render(self, body: str) -> str:
        text = self.process(body.splitlines())
        out = markdown.markdown(text, extensions=MD_EXT)
        # replace placeholders (possibly nested several levels)
        for _ in range(6):
            changed = False
            for k, v in self.placeholders.items():
                if k in out:
                    out = out.replace(f"<p>{k}</p>", v).replace(k, v)
                    changed = True
            if not changed:
                break
        return out

    def process(self, lines: list[str]) -> str:
        out: list[str] = []
        i = 0
        while i < len(lines):
            line = lines[i]
            # concept headings get anchors
            m = re.match(r"^##\s+(.*)$", line)
            if m:
                self.current_concept = m.group(1).strip()
            fm = re.match(r"^```(\w+)?\s*(\w+)?\s*$", line)
            if fm:
                lang, mode = fm.group(1) or "text", fm.group(2) or ""
                j = i + 1
                code_lines = []
                while j < len(lines) and not lines[j].startswith("```"):
                    code_lines.append(lines[j])
                    j += 1
                out.append(self.ph(self.code_block("\n".join(code_lines), lang, mode)))
                i = j + 1
                continue
            bm = re.match(r"^:::(\w+)\s*(.*)$", line)
            if bm:
                kind, arg = bm.group(1), bm.group(2).strip()
                depth, j, inner = 1, i + 1, []
                in_code = False
                while j < len(lines):
                    l2 = lines[j]
                    if l2.startswith("```"):
                        in_code = not in_code
                    elif not in_code:
                        if re.match(r"^:::\w+", l2):
                            depth += 1
                        elif l2.strip() == ":::":
                            depth -= 1
                            if depth == 0:
                                break
                    inner.append(l2)
                    j += 1
                if depth != 0:
                    raise SyntaxError(f"{self.module_id}: unclosed :::{kind} at line {i+1}")
                out.append(self.ph(self.block(kind, arg, inner)))
                i = j + 1
                continue
            out.append(line)
            i += 1
        return "\n".join(out)

    def sub_render(self, lines: list[str]) -> str:
        text = self.process(lines)
        return markdown.markdown(text, extensions=MD_EXT)

    # ------------------------------------------------------------------ blocks
    def code_block(self, code: str, lang: str, mode: str) -> str:
        self.code_count += 1
        try:
            lexer = get_lexer_by_name(lang)
        except Exception:
            lexer = TextLexer()
        hl = highlight(code, lexer, HtmlFormatter(nowrap=True))
        lines = hl.rstrip("\n").split("\n")
        body = "".join(f'<span class="ln">{l}\n</span>' for l in lines)
        runnable = lang == "python" and mode in ("", "viz", "error")
        cls = "code" + (" runnable" if runnable else "") + (" viz" if mode == "viz" else "")
        label = {"python": "Python", "text": "Output", "bash": "Shell", "toml": "TOML",
                 "json": "JSON"}.get(lang, lang)
        if mode == "norun":
            label += " · display only"
        if mode == "error":
            label += " · raises on purpose"
        raw = html.escape(code)
        return (f'<div class="{cls}" data-lang="{lang}">'
                f'<div class="code-head"><span class="code-label">{label}</span>'
                f'<span class="code-actions"></span></div>'
                f'<pre><code>{body}</code></pre>'
                f'<textarea class="raw" hidden>{raw}</textarea></div>')

    def block(self, kind: str, arg: str, inner: list[str]) -> str:
        if kind == "quiz":
            return self.quiz(arg or "single", inner)
        if kind == "exercise":
            return self.exercise(arg, inner)
        if kind == "answer":
            summary = html.escape(arg) if arg else "Show full answer (line by line)"
            return (f'<details class="answer"><summary>{summary}</summary>'
                    f'<div class="answer-body">{self.sub_render(inner)}</div></details>')
        if kind in ("note", "warn", "deep", "tip"):
            titles = {"note": "Note", "warn": "Watch out", "deep": "Under the hood",
                      "tip": "Pro tip"}
            title = html.escape(arg) if arg else titles[kind]
            return (f'<aside class="callout {kind}"><div class="callout-title">{title}</div>'
                    f'{self.sub_render(inner)}</aside>')
        raise SyntaxError(f"{self.module_id}: unknown block :::{kind}")

    def exercise(self, title: str, lines: list[str]) -> str:
        """Auto-graded exercise: prompt + ```python starter / solution / tests blocks."""
        eid = f"{self.module_id}-ex{len(self.exercises) + 1}"
        self.exercises.append(eid)
        parts: dict[str, list[str]] = {}
        prompt: list[str] = []
        i = 0
        while i < len(lines):
            m = re.match(r"^```python\s+(starter|solution|tests)\s*$", lines[i])
            if m:
                j = i + 1
                body = []
                while not lines[j].startswith("```"):
                    body.append(lines[j]); j += 1
                parts[m.group(1)] = body
                i = j + 1
                continue
            prompt.append(lines[i]); i += 1
        for need in ("starter", "solution", "tests"):
            if need not in parts:
                raise SyntaxError(f"{eid}: exercise missing ```python {need} block")
        tests = split_tests(parts["tests"])
        shown = [t for t in tests if re.search(r"\bassert\b", t)]
        test_list = "".join(f"<li><code>{html.escape(t.splitlines()[0][:150])}</code></li>" for t in shown)
        return (f'<div class="exercise" data-eid="{eid}">'
                f'<div class="ex-head"><span class="ex-tag">Exercise · auto-graded</span>'
                f'<span class="ex-title">{html.escape(title)}</span><span class="ex-status">not solved yet</span></div>'
                f'<div class="ex-prompt">{self.sub_render(prompt)}</div>'
                f'<textarea class="ex-starter" hidden>{html.escape(chr(10).join(parts["starter"]))}</textarea>'
                f'<textarea class="ex-tests" hidden>{html.escape(json.dumps(tests))}</textarea>'
                f'<div class="ex-editor-wrap"></div>'
                f'<div class="ex-actions"><button class="btn ex-run">▶ Run tests</button>'
                f'<button class="btn ghost ex-reset">↺ Reset</button>'
                f'<span class="hint">Ctrl+Enter runs the tests · your code is saved in this browser</span></div>'
                f'<div class="ex-results" hidden></div>'
                f'<details class="answer"><summary>The {len(shown)} tests your code must pass</summary>'
                f'<div class="answer-body"><ul>{test_list}</ul></div></details>'
                f'<details class="answer"><summary>Reference solution (try first!)</summary><div class="answer-body">'
                f'{self.code_block(chr(10).join(parts["solution"]), "python", "")}</div></details>'
                f'</div>')

    def quiz(self, qtype: str, lines: list[str]) -> str:
        if qtype not in ("single", "multi"):
            raise SyntaxError(f"{self.module_id}: quiz type must be single|multi, got {qtype}")
        self.quiz_count += 1
        qid = f"{self.module_id}-q{self.quiz_count}"
        q_lines, opts, expl = [], [], []
        in_code = False
        for l in lines:
            if l.startswith("```"):
                in_code = not in_code
            m = re.match(r"^- \[([ xX])\]\s+(.*)$", l) if not in_code else None
            if m:
                opts.append((m.group(1).lower() == "x", m.group(2)))
            elif not in_code and l.startswith(">"):
                expl.append(l[1:].lstrip())
            elif opts and not in_code and l.strip() == "":
                continue
            elif not opts:
                q_lines.append(l)
            else:
                expl.append(l)
        n_correct = sum(c for c, _ in opts)
        if len(opts) < 2:
            raise SyntaxError(f"{qid}: needs >=2 options")
        if qtype == "single" and n_correct != 1:
            raise SyntaxError(f"{qid}: single-answer quiz must have exactly one [x] (has {n_correct})")
        if qtype == "multi" and n_correct < 1:
            raise SyntaxError(f"{qid}: multi quiz needs at least one [x]")
        q_html = self.sub_render(q_lines)
        e_html = self.sub_render(expl) if expl else ""
        inp = "radio" if qtype == "single" else "checkbox"
        badge = "Single answer" if qtype == "single" else "Multiple answers — select all that apply"
        opt_html = "".join(
            f'<label class="opt" data-correct="{int(c)}"><input type="{inp}" name="{qid}">'
            f'<span class="opt-text">{md_inline(t)}</span></label>'
            for c, t in opts)
        self.quizzes.append({
            "id": qid, "type": qtype, "concept": self.current_concept,
            "q": q_html, "options": [md_inline(t) for _, t in opts],
            "correct": [i for i, (c, _) in enumerate(opts) if c], "explain": e_html,
        })
        return (f'<div class="quiz" data-qid="{qid}" data-type="{qtype}">'
                f'<div class="quiz-head"><span class="quiz-tag">Quiz</span>'
                f'<span class="quiz-badge {qtype}">{badge}</span></div>'
                f'<div class="quiz-q">{q_html}</div><div class="opts">{opt_html}</div>'
                f'<div class="quiz-actions"><button class="btn check">Check answer</button>'
                f'<button class="btn ghost retry" hidden>Try again</button>'
                f'<span class="verdict" aria-live="polite"></span></div>'
                f'<div class="explain" hidden>{e_html}</div></div>')


# --------------------------------------------------------------------------- page shell
def page(title: str, body: str, nav: str, depth: str = "", extra_head: str = "",
         page_id: str = "") -> str:
    return f"""<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(title)} · {SITE_TITLE}</title>
<meta name="claude:search" content="An interactive Python course from beginner to research level, with 29 modules, quizzes after every concept, auto-graded exercises, projects and challenge problems with line-by-line solutions. Readers run and edit code in the browser and step through a memory visualizer showing names, frames and heap objects. Similar to an online textbook or tutorial site.">
<meta name="description" content="{SITE_TAGLINE}">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><text y='.9em' font-size='90'>🐍</text></svg>">
<script>try{{var t=localStorage.getItem('pm-theme');if(t)document.documentElement.dataset.theme=t;else if(matchMedia('(prefers-color-scheme: dark)').matches)document.documentElement.dataset.theme='dark';}}catch(e){{}}</script>
<link rel="stylesheet" href="{depth}assets/style.css">
<link rel="stylesheet" href="{depth}assets/pygments.css">
{extra_head}
</head>
<body data-page="{page_id}" data-root="{depth}">
<div class="progress-bar" id="readbar"></div>
<header class="topbar">
  <button class="icon-btn" id="menu-btn" aria-label="Open navigation">☰</button>
  <a class="brand" href="{depth}index.html">🐍 <span>{SITE_TITLE}</span></a>
  <div class="search-wrap">
    <input id="search" type="search" placeholder="Search the course…  ( / )" autocomplete="off" aria-label="Search">
    <div id="search-results" class="search-results" hidden></div>
  </div>
  <nav class="top-links">
    <a href="{depth}playground.html">Playground</a>
    <a href="{depth}arena.html">Practice Arena</a>
    <a href="{depth}progress.html">Progress</a>
  </nav>
  <button class="icon-btn" id="theme-btn" aria-label="Toggle dark mode">◐</button>
</header>
<div class="layout">
  <aside class="sidebar" id="sidebar">{nav}</aside>
  <main class="content" id="main">{body}</main>
</div>
<div id="toast" class="toast" hidden></div>
<script src="{depth}assets/search-index.js" defer></script>
<script src="{depth}assets/visualizer.js" defer></script>
<script src="{depth}assets/app.js" defer></script>
</body>
</html>"""


def sidebar(modules: list[dict], active: str, depth: str) -> str:
    items = []
    for m in modules:
        cls = "active" if m["id"] == active else ""
        items.append(
            f'<li class="{cls}"><a href="{depth}modules/{m["id"]}.html" data-mod="{m["id"]}">'
            f'<span class="mnum">{m["num"]}</span><span class="mtitle">{html.escape(m["title"])}</span>'
            f'<span class="mprog" data-mod="{m["id"]}"></span></a></li>')
    return (f'<div class="side-head">Course modules</div><ol class="modlist">{"".join(items)}</ol>'
            f'<div class="side-foot"><a href="{depth}index.html#plan">Study plan</a> · '
            f'<a href="{depth}cheatsheet.html">Cheat sheet</a></div>')


def card_html(m: dict) -> str:
    focus = f'<span class="pill focus">{html.escape(m["focus"])}</span>' if m["focus"] else ""
    return (f'<a class="card" href="modules/{m["id"]}.html" data-mod="{m["id"]}">'
            f'<div class="card-top"><span class="cnum">{m["num"]:02d}</span>{focus}</div>'
            f'<h3>{html.escape(m["title"])}</h3><p>{html.escape(m["summary"])}</p>'
            f'<div class="card-foot"><span>{len(m["quizzes"])} quizzes · {len(m["exercises"])} exercises · {m["time"]}</span>'
            f'<span class="ring" data-mod="{m["id"]}"></span></div></a>')


def text_of(html_str: str) -> str:
    t = re.sub(r"<(script|style|textarea)[^>]*>.*?</\1>", " ", html_str, flags=re.S)
    t = re.sub(r'<a class="anchor"[^>]*>#</a>', "", t)
    t = re.sub(r"<[^>]+>", " ", t)
    return re.sub(r"\s+", " ", html.unescape(t)).strip()


# --------------------------------------------------------------------------- build
def build() -> None:
    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / "modules").mkdir(parents=True)
    shutil.copytree(ASSETS, OUT / "assets")
    (OUT / "assets" / "pygments.css").write_text(
        HtmlFormatter(style="friendly").get_style_defs(":root[data-theme=light] .code pre")
        + "\n" + HtmlFormatter(style="monokai").get_style_defs(":root[data-theme=dark] .code pre"))
    (OUT / ".nojekyll").write_text("")

    files = sorted(CONTENT.glob("[0-9][0-9]-*.md"))
    modules = []
    for f in files:
        meta, body = parse_frontmatter(f.read_text())
        mid = f.stem
        modules.append({"id": mid, "num": int(mid[:2]), "title": meta.get("title", mid),
                        "summary": meta.get("summary", ""), "focus": meta.get("focus", ""), "part": meta.get("part", ""),
                        "time": meta.get("time", ""), "body": body})

    search_docs, quizbank, manifest = [], [], []
    total_quiz = 0
    for idx, m in enumerate(modules):
        r = Renderer(m["id"])
        content_html = r.render(m["body"])
        # anchors + concept TOC
        toc = []

        def add_anchor(match):
            level, inner = match.group(1), match.group(2)
            sid = slugify(inner)
            if level == "2":
                toc.append((sid, re.sub(r"<[^>]+>", "", inner)))
            return f'<h{level} id="{sid}"><a class="anchor" href="#{sid}">#</a>{inner}</h{level}>'

        content_html = re.sub(r"<h([23])>(.*?)</h\1>", add_anchor, content_html)
        # search entries per section
        for sec in re.split(r'(?=<h2 id=")', content_html):
            hm = re.match(r'<h2 id="([^"]+)">.*?</a>(.*?)</h2>', sec, re.S)
            sid, stitle = (hm.group(1), text_of(hm.group(2))) if hm else ("", m["title"])
            search_docs.append({"m": m["id"], "mt": f'{m["num"]:02d}. {m["title"]}',
                                "s": sid, "t": stitle, "x": text_of(sec)[:2500]})
        for q in r.quizzes:
            q["module"] = m["id"]
            q["moduleTitle"] = m["title"]
        quizbank.extend(r.quizzes)
        total_quiz += r.quiz_count
        manifest.append({"id": m["id"], "num": m["num"], "title": m["title"],
                         "summary": m["summary"], "focus": m["focus"], "time": m["time"], "part": m["part"],
                         "quizzes": [q["id"] for q in r.quizzes], "exercises": r.exercises,
                         "concepts": [{"id": s, "title": t} for s, t in toc]})
        prev_m = modules[idx - 1] if idx > 0 else None
        next_m = modules[idx + 1] if idx + 1 < len(modules) else None
        pn = '<nav class="prevnext">'
        pn += (f'<a class="prev" href="{prev_m["id"]}.html">← {prev_m["num"]:02d}. {html.escape(prev_m["title"])}</a>'
               if prev_m else '<span></span>')
        pn += (f'<a class="next" href="{next_m["id"]}.html">{next_m["num"]:02d}. {html.escape(next_m["title"])} →</a>'
               if next_m else '<a class="next" href="../progress.html">See your progress →</a>')
        pn += "</nav>"
        toc_html = "".join(f'<li><a href="#{s}">{html.escape(t)}</a></li>' for s, t in toc)
        focus = f'<span class="pill focus">{html.escape(m["focus"])}</span>' if m["focus"] else ""
        tm = f'<span class="pill">⏱ {html.escape(m["time"])}</span>' if m["time"] else ""
        body = f"""
<article class="module" data-module="{m['id']}">
  <div class="module-hero">
    <div class="kicker">Module {m['num']:02d} {focus}{tm}<span class="pill">{r.quiz_count} quizzes</span><span class="pill">{len(r.exercises)} exercises</span></div>
    <h1>{html.escape(m['title'])}</h1>
    <p class="lede">{html.escape(m['summary'])}</p>
    <div class="mod-score" data-mod="{m['id']}"></div>
  </div>
  <details class="toc" open><summary>In this module</summary><ol>{toc_html}</ol></details>
  {content_html}
  <div class="module-done"><button class="btn" id="mark-done" data-mod="{m['id']}">Mark module as completed ✓</button></div>
  {pn}
</article>"""
        (OUT / "modules" / f"{m['id']}.html").write_text(
            page(m["title"], body, sidebar(modules, m["id"], "../"), "../", page_id="module"))

    # data files
    (OUT / "assets" / "search-index.js").write_text(
        "window.PM_SEARCH=" + json.dumps(search_docs, ensure_ascii=False) + ";\n"
        "window.PM_MANIFEST=" + json.dumps(manifest, ensure_ascii=False) + ";\n"
        "window.PM_TRACER=" + json.dumps((ASSETS / "tracer.py").read_text()) + ";\n")
    (OUT / "assets" / "quizbank.js").write_text(
        "window.PM_QUIZBANK=" + json.dumps(quizbank, ensure_ascii=False) + ";\n")

    nav = sidebar(modules, "", "")
    # ---------------- index
    cards_parts = []
    last_part = None
    for m in manifest:
        if m["part"] and m["part"] != last_part:
            cards_parts.append(f'<h3 class="part-title">{html.escape(m["part"])}</h3>')
            last_part = m["part"]
        cards_parts.append(card_html(m))
    cards = "".join(cards_parts)
    _unused = "".join(f"""
<a class="card" href="modules/{m['id']}.html" data-mod="{m['id']}">
  <div class="card-top"><span class="cnum">{m['num']:02d}</span>
  {'<span class="pill focus">'+html.escape(m['focus'])+'</span>' if m['focus'] else ''}</div>
  <h3>{html.escape(m['title'])}</h3><p>{html.escape(m['summary'])}</p>
  <div class="card-foot"><span>{len(m['quizzes'])} quizzes · {len(m['concepts'])} sections</span>
  <span class="ring" data-mod="{m['id']}"></span></div>
</a>""" for m in manifest)
    plan = (ROOT / "content" / "_plan.md")
    plan_html = markdown.markdown(plan.read_text(), extensions=MD_EXT) if plan.exists() else ""
    index_body = f"""
<section class="hero">
  <h1>Python Mastery</h1>
  <p class="lede">{SITE_TAGLINE}. {len(modules)} modules, {total_quiz} interactive quizzes, a project and
  challenge problems with line-by-line solutions after every module. You can run and edit every
  example in your browser, and watch the memory model step by step.</p>
  <div class="hero-cta">
    <a class="btn big" id="continue-btn" href="modules/{modules[0]['id']}.html">Start the course →</a>
    <a class="btn ghost big" href="playground.html">Open the playground</a>
  </div>
  <div class="hero-stats" id="hero-stats"></div>
</section>
<section class="features">
  <div><b>▶ Run everything</b><span>Real CPython (WebAssembly) in your browser. Edit, run, reset.</span></div>
  <div><b>🧠 See memory</b><span>Step through code and watch names, objects and references change.</span></div>
  <div><b>✅ Quiz every concept</b><span>Single- and multiple-answer questions with explanations.</span></div>
  <div><b>🛠 Build projects</b><span>A guided project and hard challenges at the end of each module.</span></div>
</section>
<h2 class="section-title">The modules</h2>
<div class="cards">{cards}</div>
<section id="plan" class="plan">{plan_html}</section>
"""
    (OUT / "index.html").write_text(page("Home", index_body, nav, "", page_id="home"))

    # ---------------- playground
    pg = """
<h1>Playground</h1>
<p class="lede">Write any Python here. Press <kbd>Ctrl</kbd>+<kbd>Enter</kbd> to run, or click
<b>Visualize memory</b> to step through the code and watch names and objects. Your code is saved in this browser.</p>
<div class="code runnable viz playground" data-lang="python" id="pg">
<div class="code-head"><span class="code-label">Python · playground</span><span class="code-actions"></span></div>
<pre><code></code></pre>
<textarea class="raw" hidden>a = [1, 2, 3]
b = a            # b is another NAME for the same list object
b.append(4)
c = a[:]         # c is a NEW list (shallow copy)
c.append(99)
print(a, b, c)
print(a is b, a is c)</textarea>
</div>
<h3>Examples to load</h3><div class="examples" id="pg-examples"></div>
"""
    (OUT / "playground.html").write_text(page("Playground", pg, nav, "", page_id="playground"))

    # ---------------- arena
    arena = """
<h1>Practice Arena</h1>
<p class="lede">Random questions drawn from the whole course. Choose the modules and the number of questions,
then test yourself under exam conditions. Wrong answers go into your <b>review deck</b>.</p>
<div class="arena-setup" id="arena-setup"></div>
<div id="arena"></div>
"""
    (OUT / "arena.html").write_text(page("Practice Arena", arena, nav, "",
                                         extra_head='<script src="assets/quizbank.js" defer></script>',
                                         page_id="arena"))
    # ---------------- progress
    prog = """
<h1>Your progress</h1>
<p class="lede">Your progress is stored only in this browser. Export it to move to another device.</p>
<div id="progress-dash"></div>
<div class="prog-actions">
  <button class="btn" id="export-prog">Export progress</button>
  <label class="btn ghost">Import progress<input type="file" id="import-prog" accept=".json" hidden></label>
  <button class="btn danger" id="reset-prog">Reset everything</button>
</div>
"""
    (OUT / "progress.html").write_text(page("Progress", prog, nav, "", page_id="progress"))

    # ---------------- cheat sheet
    cs = CONTENT / "_cheatsheet.md"
    if cs.exists():
        r = Renderer("cheatsheet")
        (OUT / "cheatsheet.html").write_text(
            page("Cheat sheet", '<article class="module">' + r.render(cs.read_text()) + "</article>",
                 nav, "", page_id="cheatsheet"))

    print(f"built {len(modules)} modules, {total_quiz} quizzes, {sum(len(m['exercises']) for m in manifest)} exercises, "
          f"{sum(1 for q in quizbank if q['type']=='multi')} multi-answer → {OUT}")


if __name__ == "__main__":
    try:
        build()
    except SyntaxError as e:
        print("BUILD ERROR:", e, file=sys.stderr)
        sys.exit(1)
