# Audit & Headless Browser QA Checklist

Never ship a review pack just because files were written. Run all four verification layers.

## 1. Automated Pipeline Check (`build.py check`)

Must exit `0` with `errors=0` (review any `warnings`):
- Unique question IDs; valid `set` names; `# R` rubric point sum == `score` (tolerance `1e-6`).
- Zero `【助教推断】` inside `# R` rubric lines.
- Every mock exam sums to its exact configured `total_score` (default `100.0`).
- Zero dead internal Markdown links, syllabus anchors, question anchors, or interactive anchors.
- Full syllabus coverage matrix: every leaf node -> note section -> >= 1 direct question (or uncovered edge nodes explicitly listed in `00` and `07`).
- Zero placeholders (`TODO`, `TBD`, `FIXME`, `待补充`, `待完善`, isolated `略`).
- Zero unreplaced `<!-- MARKER -->` comments.
- MD ↔ HTML parity: question count, answer count, interactive card count, heading count.
- Offline safety: zero external `http(s)://` `<script>`/`<link>`/`<img>`/`<iframe>` tags.
- When `math_mode: true`: zero `<merror>`, zero `.katex-error`, zero leaked bare `$` outside code/escaped currency, zero leftover `REVIEWMATH`/`REVIEWDOLLAR`/`REVIEWFENCE`/`REVIEWFILLBLANK` tokens.

## 2. Independent Source Spot-Check (15 Claims per Module)

For every module note:
1. Randomly pick **15 cited claims/formulas/examples** carrying PDF page citations.
2. Open the exact PDF physical page (render to PNG if formula-heavy or scanned, especially solution manuals with garbled font layers).
3. Record: page number, claimed content, actual PDF content, verdict (`PASS` / `MISMATCH`).
4. Fix every mismatch in the source note and re-verify before signing off.

## 3. Independent Math / Code Re-Verification

- **Math/stats/physics (`math_mode: true`)**: write independent SymPy/NumPy/`mpmath` scripts verifying every worked example, integral normalization (`=1`), distribution mean/variance, quantile (cross-checked against textbook appendix tables!), and question answer. Check that choice question `*` answers are unique and balanced across A/B/C/D.
- **CS/engineering (`code_mode: true`)**: compile and run code examples when the toolchain is safe and available; otherwise perform two independent manual traces and mark `未实际运行验证`. Check memory/address arithmetic in Python.

## 4. Real Headless Browser QA (`scripts/run_qa.mjs`)

Run inside `<COURSE_DIR>`:

```bash
node _work/qa_browser/run_qa.mjs
```

The script auto-detects Chrome or Edge, serves `notes/` on an ephemeral `127.0.0.1:0` port, tests `file:///` direct load, and asserts:
1. `consoleErrors === 0`, `exceptions === 0`, `externalRequests === 0`, `failedRequests === 0`.
2. All 10 views render non-empty (`today`, `map`, `notes`, `interact`, `practice`, `wrong`, `weak`, `cheat`, `search`, `data`).
3. `我的弱点` shows honest empty state when no records exist.
4. Full wrong-answer persistence loop: rate a question `错` -> appears in `错题本与闪卡` -> `复制为 Markdown` matches `05` table header -> appears in `我的弱点` -> survives `Page.reload` (`localStorage`).
5. Full mock exam scoring: mixed rubric scores (full/partial/zero) compute exact expected total score and per-module loss breakdown without `NaN`.
6. Interactive guided drill: answer hidden initially -> revealed after clicking「想好了」.
7. `30 秒版 / 详解版` toggle hides `.c-full` in brief mode and restores in full mode; if `prob-dist-lab` widget is enabled, dragging slider updates SVG readout.
8. Search returns hits and clicking a hit lands cleanly without dead links.
9. When `math_mode: true`: `<merror> === 0`, `.katex-error === 0`, leaked bare `$ === 0` across templates, cheatsheet, and mock views.
10. Keyboard `Tab` focus movement works; native `<dialog>` opens on clear action with focus on `取消`, preserves data on cancel, clears cleanly on confirm.
11. Zero horizontal overflow at **both `1280×800` and `375×812`** across all 10 views (`scrollWidth <= innerWidth`).
12. `file:///` offline smoke load succeeds without crashing or showing `store-banner` error.

### Mandatory Visual Screenshot Inspection

Open the generated PNGs under `_work/qa_browser/` (`today_1280.png`, `notes_math_1280.png`, `cheat_1280.png`, `mock_1280.png`, `today_375.png`, `notes_math_375.png`, `cheat_375.png`) and inspect for real-browser glitches DOM checks miss:
- Chromium MathML collapsing `\underline{\qquad}` into tiny `_` (handled automatically by `render_math.mjs` post-processing).
- Markdown turning plain `____` fill-in blanks into `<em>` (handled automatically by `htmlbuild.py` `REVIEWFILLBLANKTOK`).
- Long display formulas overflowing/clipping unnecessarily on `1280px`.
- Mobile navigation bar scroll affordance & toast wrapping on `375px`.
- Light/dark theme contrast and clean `@media print` preview on `速查表`.

If any defect is found, fix it, re-run `build.py html` and `build.py check`, re-run `run_qa.mjs`, and re-inspect the updated screenshots before finalizing.
