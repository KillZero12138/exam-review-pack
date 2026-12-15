---
name: exam-review-pack
description: >-
  Builds a zero-foundation final exam review pack (structured Markdown notes,
  syllabus map, study plan, wrong-answer log, topic deep-dives, cheatsheet,
  two mock exams, and a single-file offline interactive HTML learning app with
  optional KaTeX-to-MathML rendering and headless browser QA). Always prompts
  the user first for local materials (slides, textbooks, past exams, code)
  and/or their school and course name before searching online. Use when a user
  asks to create a systematic course review pack, exam study notes, mock exams,
  or an offline interactive HTML study site for any university or certification
  exam.
---

# Exam Review Pack

Create a complete, verified, zero-foundation review pack for **any** university course or exam:
structured Markdown notes + a single-source question bank + a **zero-CDN, double-click `file://` interactive HTML learning app** (10 working views, focus cards, `30 秒版 / 详解` toggle, wrongbook/flashcards, weakness tracker, mock exam rubric scorer, search, localStorage backup, print stylesheet, and optional offline MathML & interactive widgets).

This skill is **strictly school-agnostic and course-agnostic**. Never assume a fixed university, course, repo, or syllabus structure.

## Phase 0: Mandatory Pre-Flight Intake Gate

**STOP and ask the user BEFORE running any web search, cloning any repo, or drafting notes** — unless the user has already supplied those details in the current request (or explicitly passed `/goal` with complete inputs already attached):

Prompt the user concisely for these 4 items:

1. **Course materials you already own (preferred source of truth)**: Ask them to upload/attach or give paths to their slides (PDF/PPT), syllabus/outline, textbook, homework/solutions, past exams, or lab/code archives. Note that original files are strictly read-only.
2. **School & course info (only if they want online search)**: Ask for their **university name + course name (and optional course code / instructor / semester)** so you can search public course-sharing repos, MOOCs, syllabi, and exam recalls — OR confirm **local-only mode** (no web search) / **standard-textbook mode** (no local files or school specified).
3. **Course type & study horizon**: Confirm (or infer from files and state clearly):
   - `math`: math/physics/stats — enables offline KaTeX → native MathML rendering + Python/SymPy independent verification (plus optional `prob-dist-lab` SVG widget for probability/statistics courses).
   - `cs`: computer science/engineering — focuses on code walkthroughs, execution/trace checks, and diagrams (no KaTeX/Node required unless `math_mode` is also needed).
   - `general`: humanities, law, medicine, business, or conceptual courses — pure Python build, zero Node dependency.
   - Timeline: default `30` days (adaptable to `7`, `14`, or custom `N` days).
4. **Module split & unattended mode**: Confirm target workspace folder (default current workspace), and whether to run sequentially or with parallel subagents / `/swarm` + `/goal`.

Read [intake-and-research.md](./references/intake-and-research.md) for safe archive unpacking (including GBK zip filenames), school-agnostic online search strategies, and visual PDF/OCR reading rules.

## Workflow Overview

### Stage 1: Scaffold the Workspace

Run [init_course.py](./scripts/init_course.py) to generate `notes/_build/course.json` and copy the config-driven build pipeline, HTML templates, optional MathML renderer, and CDP QA runner into the user's workspace:

```bash
python -I "<SKILL_DIR>/scripts/init_course.py" \
  --workspace "<COURSE_DIR>" \
  --course "<课程名称>" \
  --brand "<短名>" \
  --type math \
  --school "<学校名称，可留空>" \
  --days 30
```

Add `--widgets prob-dist-lab` **only** for probability/statistics courses. Add `--modules "模块一,模块二,模块三,模块四"` or `--topics "专题一,专题二"` to customize module/topic names right away, or edit `notes/_build/course.json` afterwards.

If `math_mode` is `true` in `course.json`, install the local offline KaTeX renderer once:

```bash
npm --prefix "<COURSE_DIR>/notes/_build/mathml_tool" install
```

### Stage 2: Source Inventory, Past Exams & Syllabus Map (`00`)

1. Safely unpack any archives into `<COURSE_DIR>/_work/zip_unpacked/` (read-only originals; handle GBK/CP437 zip filenames in Python).
2. Inspect every PDF's text layer vs scanned/formula-heavy pages. **Never guess formulas or tables from garbled text layers** — render formula, diagram, table, and scanned pages to 150–200 DPI PNGs and read them visually.
3. If the user provided a school + course, search GitHub, university MOOCs, and public web sources for syllabi, past exams, and grading schemes. Record exact URLs, fetch dates, and reliability grades (official / student recall / repost / unrelated course).
4. Produce:
   - `_work/inventory.json` (physical page counts, exact textbook chapter/appendix page ranges, missing slides/materials, misnamed files).
   - `_work/exams_transcribed.md` (representative past exams transcribed with file + page + question citations, real question-type/point structure, verified duration or `"未找到"`).
   - `notes/_build/syllabus.txt` (every leaf node mapped to planned `#sec-x-y` anchors, evidence, templates, and importance).
   - `notes/_build/src/00_考纲地图与学习清单.md` (3-sentence summary, evidence table, exam transcription, structure & duration, `<!-- SYLLABUS_TABLE -->`, template library `T01..Tn`, `Day 1..N` study checklist, progress ledger, open questions for instructor, and 3 reusable follow-up prompts for the student).

See [formats-and-schema.md](./references/formats-and-schema.md) for exact schemas and injection markers.

### Stage 3: Write Module Notes, Questions, Interactive Cards & Synthesis Files

Follow [pedagogy-and-antihallucination.md](./references/pedagogy-and-antihallucination.md) rigorously:

- **Zero-foundation 5-part pedagogy**: Every core concept gets (1) plain-language one-liner, (2) why it exists / what breaks without it, (3) step-by-step concrete worked example, (4) how it is tested, (5) exact source citation. First mention of any term gets an immediate plain-language gloss. Paragraphs <= 4 lines; tables for comparisons; `一句话带走` at each subsection end; zero placeholders (`TODO`, `待补充`, isolated `略`).
- **Evidence & anti-hallucination tags**: `【课件原文】` / `【教材原文】` / `【真题】` / `【课程说明】` / `【补充讲义】` / `【助教推断】`. Never put `【助教推断】` inside must-memorize formulas or `# R` grading rubrics. Flag verified errata in original slides/textbooks/solutions explicitly.
- **Single source of truth**: Put **all** questions (module self-tests, topic advanced problems, mock exams) in `notes/_build/questions/*.txt` and interactive guided drills in `notes/_build/interactive/*.txt`. Inject them into Markdown via `<!-- QUESTIONS:SET -->` / `<!-- ANSWERS:SET -->` — never hand-duplicate questions between MD and HTML.
- **Independent verification**: Recompute every math derivation/example/question with Python/SymPy (`math` mode), run or double-trace every code example (`cs` mode), and verify every claim against its cited page.
- **Optional parallel execution**: For multi-module courses or `/swarm` + `/goal` runs, follow [swarm-and-goal-workflow.md](./references/swarm-and-goal-workflow.md) for disjoint file ownership, peer handoffs (`author -> math-verifier`), and quota recovery.

Standard output set (customizable in `course.json`):
- `00` syllabus map & `N`-day plan
- `01..0N` module notes (each with self-test questions + interactive cards + high-frequency traps)
- `05` blank wrong-answer log (matching HTML Markdown export columns; **zero** fabricated personal mistakes)
- `06a/b/...` topic deep-dives (solving templates, top 5 evidence-backed traps, 5 advanced synthesis questions explicitly labeled non-personal)
- `07` exam-eve cheatsheet (`<!-- COVERAGE_GAP -->`, `<!-- QUESTION_STATS -->`, master comparison tables, general TOP 10 traps)
- `08` 2 full mock exams matching verified exam structure & duration (Mock 2 explicitly labeled isomorphic variant, not tailored to personal mistakes)

### Stage 4: Build & Automated Audit

Run inside `<COURSE_DIR>`:

```bash
python -I notes/_build/build.py questions
python -I notes/_build/build.py md
python -I notes/_build/build.py html
python -I notes/_build/build.py check
```

Resolve every error/warning reported by `check` (unique IDs, rubric sums == score, zero `【助教推断】` in `# R`, zero dead links/anchors, `MOCK` sums matching `total_score`, 100% syllabus leaf coverage or documented gaps, zero placeholders, MD↔HTML parity, zero `<merror>` / raw `$` leaks when `math_mode` is `true`, zero unreplaced tokens).

### Stage 5: Independent Audit & Headless Browser QA

Follow [qa-and-audit-checklist.md](./references/qa-and-audit-checklist.md):

1. **Source spot-check**: Randomly sample 15 cited claims per module note, open the referenced PDF physical page (PNG if scanned/formula-heavy), verify exact fidelity, and fix every mismatch.
2. **Live browser QA**: Run the generated CDP acceptance script against a temporary ephemeral HTTP server and `file://`:
   ```bash
   node "<COURSE_DIR>/_work/qa_browser/run_qa.mjs"
   ```
   Checks all 10 views, 0 console errors, 0 external network requests, `wrong -> wrongbook -> copy MD -> weakness -> reload` persistence, full mock rubric scoring, interactive reveal, `30 秒版 / 详解` toggle, search jump, `<dialog>` cancel/confirm clear, keyboard `Tab`, MathML error/leak checks (if `math_mode`), and `1280×800` + `375×812` zero horizontal overflow with PNG screenshots.
3. Visually inspect the captured screenshots for layout, contrast, formulas, tables, blank lines (`____`), and mobile navigation. Fix any issue, rebuild, and re-run until all checks pass.
4. Deliver a concise final report with clickable file links, how to start using the HTML (`今日` view), audit & QA results, unverified items / missing materials, and questions to ask the instructor.
