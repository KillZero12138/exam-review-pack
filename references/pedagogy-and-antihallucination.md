# Zero-Foundation Pedagogy & Anti-Hallucination Rules

## 1. Reader Persona & Writing Style

Write for a **zero-foundation student with limited attention span** studying alone:

- **First-mention gloss**: Every time a technical term appears for the first time, immediately attach a one-sentence plain-language explanation (e.g., "页表：一张记录『虚拟页号 → 物理页号』的对照表" / "无偏估计：重复抽样无数次，算出来的平均值正好等于真参数").
- **Fixed 5-part structure for every core concept**:
  1. **一句话说人话**（核心直觉）
  2. **为什么需要它**（不解决会出什么问题）
  3. **底层一步步怎么运作**（配一个带具体数字的小例子，逐步算、逐步推）
  4. **考试怎么考**（题型、常考变式、得分关键词）
  5. **出处页码**（例如 `[1-4.条件概率 p.12]` / `[教材 §4.2 p.115]` / `[23242真题 二(1)]`）
- **Micro-chunks**: Paragraphs **<= 4 lines**; one main idea per subsection; end every subsection with **「一句话带走」**; put all comparisons in Markdown tables; zero fluff and zero hype adjectives (clarity comes from concrete examples).
- **Zero placeholders**: Never leave `TODO`, `TBD`, `FIXME`, `待补充`, `待完善`, or standalone `略`. When something has no reliable source, write `未找到可靠出处`.
- **Table safety**: Inside Markdown table cells, never use raw `|` inside math or text (use `\mid` for conditional probability / set-builder bars and `\lvert x \rvert` for absolute value).

## 2. Standard Module Note Blueprint

Every module note (`01..0N`) contains:

1. **Opening**: 3-sentence module summary + how this module connects to the previous/next modules (plus prominent notice if official slides are missing for any chapter).
2. **Per-chapter sections** (explicit `{#sec-x-y}` anchors matching `syllabus.txt`):
   - Core mechanisms & principles (with the 5-part pedagogy)
   - Must-memorize structures, formulas, and comparison tables
   - Key APIs / theorems / distribution decision table (as applicable to the course)
   - Worked slide/textbook/past-exam examples (6–8 classic exercises walked step by step; for CS courses, line-by-line code analysis)
   - Common pitfalls table & syllabus checklist for that chapter
3. **Self-test questions**: injected solely via `<!-- QUESTIONS:Mx -->` and `<!-- ANSWERS:Mx -->` (separated so students cannot accidentally peek). Target 8–10 questions per module: conceptual/MCQ (3–4) + calculation/trace (2–3) + find-the-bug/fill-in (2–3).
4. **High-frequency traps supplement**: wrong写法 vs right写法 + exact source citation.

## 3. Anti-Hallucination Hard Rules

1. **Evidence tags on claims**:
   - `【课件原文】` — directly from official course slides
   - `【教材原文】` — directly from the course textbook or official solution manual
   - `【真题】` — directly from a verified past exam for this course
   - `【课程说明】` — from syllabus / course README / MOOC outline
   - `【补充讲义】` — from third-party/unofficial cram notes (cross-checked against official textbook)
   - `【助教推断】` — explanatory intuition or priority heuristic only
2. **Strict boundary for `【助教推断】`**: NEVER place `【助教推断】` inside must-memorize formulas, official conclusions, or `# R` grading rubrics. The build validator rejects `# R` lines containing `【助教推断】`.
3. **Importance scoring transparency**: Document the exact importance formula (e.g., exam appearance × slide/textbook depth × prerequisite centrality), and honestly state sample size (e.g., "仅 1 份回忆版，样本有限" or "基于近 7 份完整真题").
4. **Exact API/symbol fidelity**: Function names, parameters, return values, theorem hypotheses, and quantile conventions (upper-tail vs lower-tail!) must match course slides/textbook.
5. **Independent computation & tracing**:
   - `math_mode`: write a standalone `_work/verify_mX.py` using Python/SymPy/`mpmath` to verify **every** worked example, integral normalization, quantile, and question answer.
   - `code_mode`: compile and run code examples whenever the target toolchain is available; otherwise trace twice independently and label `未实际运行验证`.
6. **Honest errata tracking**: Original slides, textbooks, and solution manuals frequently contain typos or wrong calculations. When independent verification catches one, never silently copy the wrong answer — report the exact page, what the original printed, and the verified correction in a clearly labeled errata note.
7. **No fake personalization**:
   - `05_错题本.md` starts with **zero** fabricated student mistakes (only instructions, blank template matching HTML export columns, and cited general traps).
   - `06_专题攻坚_*.md` and `MOCK2` must explicitly state they are grounded in past exams and course focus (or isomorphic variants), **not** tailored to personal wrong answers.
   - `我的弱点` view in HTML displays `还没有记录` when the student has no attempts.
