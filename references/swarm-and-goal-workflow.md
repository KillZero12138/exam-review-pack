# Execution Modes: Single-Agent vs `/swarm` + `/goal`

## Single-Agent Mode (Small Courses / 1–3 Modules)

Run stages sequentially:
1. Phase 0 Intake Gate -> confirm materials, school/course search choice, `course_type`, `study_days`.
2. `init_course.py` -> unpack & inventory -> transcribe exams -> `syllabus.txt` + `00` draft.
3. Read **one PDF at a time**, finish each module note + `questions/q_mX.txt` + `interactive/i_mX.txt` + verification script before starting the next.
4. Write `05`, `06*`, `07`, `08`, update `00` ledger.
5. `build.py questions -> md -> html -> check` -> source spot-check -> `run_qa.mjs` -> visual screenshot review -> final report.

## Parallel `/swarm` + `/goal` Mode (Large Courses / Unattended Overnight Runs)

Keep coordinator turns lightweight and enforce **strictly disjoint file ownership** so two workers never edit the same file:

### Wave 1 (Foundation — Parallel)
- `prep-exams`: owns `_work/zip_unpacked/`, `_work/course_repo/`, `_work/inventory.json`, `_work/exams_transcribed.md`, `syllabus.txt`, `src/00_*.md`.
- `build-infra`: owns `notes/_build/course.json`, `build.py`, `htmlbuild.py`, `html/*`, `mathml_tool/*`, `_work/mwg_notes.md`. Runs `init_course.py`, verifies KaTeX (if `math_mode`), and smoke-tests build pipeline on a temporary fixture (cleaned before Wave 2).

### Wave 2 (Core Modules + Continuous Independent Audit — Parallel)
- `mod1`, `mod2`, ..., `modN` (one worker per module): each owns strictly its own `src/0X_*.md`, `questions/q_mX.txt`, `interactive/i_mX.txt`, `_work/slides_png/mX/`, and `_work/verify_mX.py`.
- `math-verifier` (read-only on all author files; writes only to `_work/audit/`): audits each module immediately upon peer handoff (`@math-verifier [ready] MX complete`). Returns fix lists directly to `@modX`; pings `@coordinator [done] MX audit passed` only at 100% pass.

### Wave 3 (Synthesis — Parallel, Reuse Waiting Workers)
- `topics-author`: owns `src/06_*.md` + `questions/q_t*.txt` + `_work/verify_topics.py`.
- `prep-exams` (context already warm): owns `src/05_*.md`, `src/08_*.md`, `questions/q_mock*.txt`, `_work/verify_mocks.py`, and final `src/00_*.md` progress ledger update.
- `cheatsheet-author`: owns `src/07_*.md` + `_work/verify_07.py`.

### Wave 4 (Build, Final Audit & Live Browser QA)
- `build-infra`: runs `build.py questions -> md -> html -> check`, fixes any pipeline/HTML issues, runs `_work/qa_browser/run_qa.mjs`, **visually inspects captured screenshots**, fixes rendering bugs (e.g., Chromium MathML quirks, Markdown blank-line parsing, mobile nav overflow), rebuilds, and re-tests to 100% PASS.
- `math-verifier`: generates `_work/audit/final_audit_report.md` summarizing file integrity, `build.py check` output, total PDF spot-checks, total SymPy/code assertions, coverage matrix, and discovered source errata.

### Operational Resilience Tips
- **Peer-to-peer handoffs**: workers `@mention` only the next actor (`author -> @math-verifier -> @author`), reserving `@coordinator` for `[done]` milestones and blockers.
- **Refer by board sequence number** (`#14`), never copy-paste large reports across posts.
- **Quota management**: if a worker hits `RESOURCE_EXHAUSTED` (429), check available model quotas, switch stalled waiting workers without killing them (preserving context), or resume cleanly when quota resets.
- **Progress ledger for compaction survival**: update `00` progress ledger at every stage boundary so interrupted runs resume without redoing completed work.
- **Stall monitor**: keep `monitor` alive until final report; post a single `[done] <summary>` line with no `@` before concluding.
