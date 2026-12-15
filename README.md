# exam-review-pack

把任意大学课程/考试的课件、教材、真题、代码，做成一套**零基础也能一个人学完的复习包**：结构化 Markdown 笔记 + 单源题库 + **双击即开的离线单文件互动 HTML 学习应用**。

A reusable Agent Skill that turns any course's slides, textbooks, past exams, and code into a verified zero-foundation Markdown review pack and a **zero-CDN, single-file offline interactive HTML learning app**.

---

## 核心特性

- **不绑定学校与课程**：完全由 `notes/_build/course.json` 驱动（模块、专题、模拟卷分值、术语表、学习天数、是否开启 MathML / 代码模式、可选交互小组件均可配置）。
- **前置资料收集门禁（Intake Gate）**：动手搜索或写笔记前，**先提示用户**上传手头课件/教材/真题，或提供**学校 + 课程名/编号**供线上检索（也支持纯本地模式或标准教材模式）。
- **零基础五段式教学 + 强反幻觉**：术语首现必带大白话；每条结论带出处页码与证据标签（`【课件原文】`/`【教材原文】`/`【真题】`/`【助教推断】`）；严禁 `【助教推断】` 混入必背公式与评分要点；扫描/乱码 PDF 强制渲染 PNG 看图核对。
- **单一数据源**：所有题目（自测、拔高、模拟卷）和考纲节点只维护一份，脚本自动注入 Markdown 笔记与离线 HTML，并校验分值求和、死链、考纲覆盖率与 MD/HTML 一致性。
- **10 视图离线互动 HTML**（双击 `file://` 即开，零 CDN）：
  1. `今日`（可调开始日期的 N 天打卡清单 + 进度条）
  2. `考纲地图`（按模块 / 重要度 / 掌握状态筛选，直达笔记与题目）
  3. `精读笔记`（专注单卡、`30 秒版 / 详解` 切换、来源徽标、详例折叠、可选 SVG 交互小组件）
  4. `互动精讲`（先场景提问 → 点「想好了」再显示解析 → 自评）
  5. `刷题`（自测题 / 拔高题 / 模拟卷按评分要点逐点录分 + 各模块失分统计）
  6. `错题本与闪卡`（答错/半对自动入库、手写错因、再练一次、复制为 Markdown 表格）
  7. `我的弱点`（按真实刷题记录实时排行薄弱知识点，无记录不编造）
  8. `速查表`（`@media print` 干净 A4 打印样式）
  9. `搜索`（离线检索标题、正文、题目与公式并跳转）
  10. `数据`（`localStorage` 持久化 + JSON 导入/导出 + 原生 `<dialog>` 清空确认 + 番茄微专注 + 零基础术语弹层）
- **可选离线原生 MathML 渲染**：数学/统计/物理课程（`math_mode: true`）通过本地 `katex` 批量编译为原生 `<math>`（含 Chromium 填空下划线塌缩修复）；人文/纯 CS 课程（`math_mode: false`）零 Node 依赖纯 Python 构建。
- **自动化浏览器实机验收**：内置跨平台无头 Chrome/Edge CDP 验收脚本 `scripts/run_qa.mjs`，覆盖 18 项断言与 `1280×800` / `375×812` 双分辨率截图检查。

## 目录结构

```text
exam-review-pack/
├── SKILL.md                          # Agent Skill 主入口（含 Phase 0 资料询问门禁）
├── references/                       # 按需加载的方法论参考文档
│   ├── intake-and-research.md        # 资料收集、跨校检索、安全解包、PDF 看图/OCR
│   ├── pedagogy-and-antihallucination.md
│   ├── formats-and-schema.md         # course.json / syllabus / questions / interactive 规范
│   ├── swarm-and-goal-workflow.md    # 单 Agent 与 /swarm + /goal 并行协作指南
│   └── qa-and-audit-checklist.md     # 抽检 15 条原文、SymPy/代码验算、18 项 CDP 验收
├── scripts/
│   ├── init_course.py                # 在任意课程目录一键初始化脚手架
│   ├── build.py                      # questions / md / html / check 四合一管线
│   ├── htmlbuild.py                  # 离线单文件 HTML 生成器
│   ├── render_math.mjs               # 离线 KaTeX -> 原生 MathML 批量渲染器
│   ├── package.json                  # 可选 katex 依赖清单（仅 math_mode 需要）
│   └── run_qa.mjs                    # 跨平台无头 Chrome/Edge CDP 实机验收脚本
├── assets/html/                      # 参数化 HTML / CSS / JS 模板
└── examples/                         # course.json 示例（math / cs / general）
```

## 安装

### 方式 1：克隆到全局 Skills 目录（推荐）

```bash
# Windows PowerShell
git clone https://github.com/KillZero12138/exam-review-pack.git "$HOME\.agents\skills\exam-review-pack"

# macOS / Linux
git clone https://github.com/KillZero12138/exam-review-pack.git ~/.agents/skills/exam-review-pack
```

### 方式 2：项目级安装

将仓库克隆到目标课程目录的 `.agents/skills/exam-review-pack/` 下。

### 方式 3：使用 `npx skills`（如你的工具链支持）

```bash
npx skills add KillZero12138/exam-review-pack
```

## 快速开始

### 在 AI Agent 中调用

直接说出需求即可（Skill 会先询问你的资料与学校/课程信息）：

- 「用 `exam-review-pack` 帮我做这门课的期末复习包和交互 HTML」
- 「用 `exam-review-pack` + `/goal` 把我文件夹里的《线性代数》课件和真题做成 14 天冲刺包」
- 「我学校是 XX 大学，课程是《操作系统》，先帮我查一下公开真题再做复习包」

### 手动初始化构建脚手架

```bash
# 数学/统计类（启用离线 MathML）
python -I scripts/init_course.py --workspace ./my-course --course "线性代数" --brand "线代" --type math --days 14
npm --prefix ./my-course/notes/_build/mathml_tool install

# 概率统计类（额外开启正态/二项/拒绝域 SVG 交互滑块）
python -I scripts/init_course.py --workspace ./prob --course "概率论与数理统计" --brand "概率统计" --type math --widgets prob-dist-lab --days 30

# CS / 人文通用类（无需 Node/KaTeX）
python -I scripts/init_course.py --workspace ./os --course "操作系统原理" --brand "OS" --type cs --days 14
```

写完 `notes/_build/{syllabus.txt,src/*.md,questions/*.txt,interactive/*.txt}` 后：

```bash
python -I notes/_build/build.py questions
python -I notes/_build/build.py md
python -I notes/_build/build.py html
python -I notes/_build/build.py check
node _work/qa_browser/run_qa.mjs
```

## License

[MIT](./LICENSE) — 仅分享方法论、通用构建脚本与前端模板，不包含任何特定高校的课件、教材或真题内容。
