"""Config-driven review pack build pipeline (exam-review-pack).

Reads notes/_build/course.json so the exact same pipeline works for any course.

Usage (run with -I):
  python -I notes/_build/build.py questions   # questions/*.txt -> questions.json (strict validation)
  python -I notes/_build/build.py md          # src/*.md + syllabus.txt + questions.json -> notes/*.md
  python -I notes/_build/build.py html        # notes/*.md + questions.json + syllabus.txt + interactive/*.txt -> offline HTML
  python -I notes/_build/build.py check       # full audit: anchors, coverage, mock sums, MD/HTML parity, placeholders, rules, MathML
"""
import importlib.util
import json
import os
import re
import sys

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')
if hasattr(sys.stderr, 'reconfigure'):
    sys.stderr.reconfigure(encoding='utf-8')

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
B = os.path.join(ROOT, 'notes', '_build')
SRC_DIR = os.path.join(B, 'src')
Q_DIR = os.path.join(B, 'questions')
INTERACTIVE_DIR = os.path.join(B, 'interactive')
NOTES = os.path.join(ROOT, 'notes')
SYLLABUS_PATH = os.path.join(B, 'syllabus.txt')
QUESTIONS_JSON = os.path.join(B, 'questions.json')
CONFIG_PATH = os.path.join(B, 'course.json')


def _default_config():
    return {
        'course_name': '课程复习',
        'short_brand': '课程复习',
        'sub_brand': '零基础互动学',
        'school': '',
        'description': '零基础离线互动学习应用：学习清单、考纲地图、专注卡片精读、互动精讲、刷题与模拟卷按点录分、错题闪卡、弱点统计与速查打印。',
        'storage_prefix': 'exam-review',
        'export_prefix': '学习记录',
        'output_html': '课程复习_互动学习.html',
        'math_mode': False,
        'code_mode': False,
        'study_days': 30,
        'search_placeholder': '例如：核心概念、公式、题型…',
        'widgets': [],
        'modules': [],
        'topics': [],
        'mocks': [],
        'extra_notes': {
            'map': {'id': '00', 'file': '00_考纲地图与学习清单.md', 'title': '考纲地图与学习清单'},
            'wrong': {'id': '05', 'file': '05_错题本.md', 'title': '错题本模板与说明'},
            'cheat': {'id': '07', 'file': '07_考前终极速查表.md', 'title': '考前终极速查表'},
            'mock': {'id': '08', 'file': '08_全真模拟卷.md', 'title': '全真模拟卷'},
        },
        'glossary': [],
    }


def load_config(required=True):
    if not os.path.isfile(CONFIG_PATH):
        if required:
            raise SystemExit(
                f'missing config file: {CONFIG_PATH}\n'
                'Run init_course.py first to create notes/_build/course.json.'
            )
        return _default_config()
    cfg = _default_config()
    import json as _json
    raw = _json.load(open(CONFIG_PATH, encoding='utf-8'))
    cfg.update(raw)
    if 'extra_notes' in raw and isinstance(raw['extra_notes'], dict):
        merged = _default_config()['extra_notes']
        merged.update(raw['extra_notes'])
        cfg['extra_notes'] = merged
    return cfg


CONFIG = load_config(required=True)
MATH_MODE = bool(CONFIG.get('math_mode', False))
HTML_OUT = os.path.join(NOTES, CONFIG.get('output_html') or (CONFIG['course_name'] + '_互动学习.html'))

MODULES = CONFIG.get('modules', [])
TOPICS = CONFIG.get('topics', [])
MOCKS = CONFIG.get('mocks', [])
EXTRA_NOTES = CONFIG.get('extra_notes', {})

VALID_SETS = tuple(
    [m['id'] for m in MODULES]
    + [t['id'] for t in TOPICS]
    + [k['id'] for k in MOCKS]
)
SET_LABELS = {}
MODULE_NAMES = {}
BRANCH_NAMES = {}
MOCK_TOTALS = {}
MOCK_SET_IDS = tuple(k['id'] for k in MOCKS)

for m in MODULES:
    mid = m['id']
    SET_LABELS[mid] = m.get('label') or f"{m.get('title', mid)}自测"
    MODULE_NAMES[mid] = m.get('title', mid)
    BRANCH_NAMES[mid] = m.get('short') or m.get('title', mid)
for t in TOPICS:
    tid = t['id']
    SET_LABELS[tid] = t.get('label') or t.get('title', tid)
    BRANCH_NAMES[tid] = t.get('short') or t.get('title', tid)
for k in MOCKS:
    kid = k['id']
    SET_LABELS[kid] = k.get('label') or kid
    MOCK_TOTALS[kid] = float(k.get('total_score', 100.0))

# Output specs: (short_id, output_filename, fallback_prefixes, title, kind, short_label)
OUTPUT_SPECS = []
if EXTRA_NOTES.get('map'):
    e = EXTRA_NOTES['map']
    nid = str(e.get('id', '00'))
    OUTPUT_SPECS.append((nid, e['file'], (nid, '00'), e.get('title', '考纲地图与学习清单'), 'map', e.get('short', '考纲地图')))
for m in MODULES:
    nid = str(m['note_id'])
    stem = os.path.splitext(m['file'])[0]
    OUTPUT_SPECS.append((nid, m['file'], (nid, stem), m['title'], 'mod', m.get('short_label') or f"{m['id']} {m.get('short', m['title'])[:8]}"))
if EXTRA_NOTES.get('wrong'):
    e = EXTRA_NOTES['wrong']
    nid = str(e.get('id', '05'))
    OUTPUT_SPECS.append((nid, e['file'], (nid, '05'), e.get('title', '错题本'), 'wrong', e.get('short', '错题本')))
for t in TOPICS:
    nid = str(t['note_id'])
    stem = os.path.splitext(t['file'])[0]
    OUTPUT_SPECS.append((nid, t['file'], (nid, stem), t['title'], 'topic', t.get('short_label') or f"{t['id']} {t.get('short', t['title'])[:8]}"))
if EXTRA_NOTES.get('cheat'):
    e = EXTRA_NOTES['cheat']
    nid = str(e.get('id', '07'))
    OUTPUT_SPECS.append((nid, e['file'], (nid, '07'), e.get('title', '考前终极速查表'), 'cheat', e.get('short', '速查表')))
if EXTRA_NOTES.get('mock'):
    e = EXTRA_NOTES['mock']
    nid = str(e.get('id', '08'))
    OUTPUT_SPECS.append((nid, e['file'], (nid, '08'), e.get('title', '全真模拟卷'), 'mock', e.get('short', '模拟卷')))

NOTE_BY_NUM = {spec[0]: spec[1] for spec in OUTPUT_SPECS}
MOCK_FILE = EXTRA_NOTES['mock']['file'] if EXTRA_NOTES.get('mock') else ''
INTERNAL_TOKENS = ('REVIEWFENCE', 'REVIEWMATH', 'REVIEWDOLLARESCTOK', 'REVIEWFILLBLANKTOK')

IMP_MAP = {
    '3': '★★★',
    '2': '★★',
    '1': '★',
    '0': '待确认',
    '★★★': '★★★',
    '★★': '★★',
    '★': '★',
    '待确认': '待确认',
}

LETTERS = 'ABCDEFGH'
CHOICE_TYPES = {'选择', '选择题', '单选', '单选题'}
HEAD_RE = re.compile(r'^(#{1,6})\s+(.*)$')
EXPLICIT_ID_RE = re.compile(r'\s*\{#([A-Za-z0-9_.:-]+)\}\s*$')
FENCE_RE = re.compile(r'^(\s*)(`{3,}|~{3,})(.*)$')
FORBIDDEN_RUBRIC_TAG = '【助教推断】'


# ---------------------------------------------------------------- syllabus

def load_syllabus(required=False):
    if not os.path.exists(SYLLABUS_PATH):
        if required:
            raise SystemExit(f'missing syllabus file: {SYLLABUS_PATH}')
        return []
    nodes = []
    with open(SYLLABUS_PATH, encoding='utf-8') as f:
        for line in f:
            raw = line.strip()
            if not raw or raw.startswith('#'):
                continue
            parts = [p.strip() for p in raw.split('|')]
            while len(parts) < 7:
                parts.append('')
            nid, name, imp, ev, tpl, anchor, flag = parts[:7]
            if not nid or nid.lower() == 'id':
                continue
            nodes.append(dict(
                id=nid,
                name=name,
                imp=IMP_MAP.get(imp, imp),
                imp_raw=imp,
                ev=ev,
                tpl=tpl,
                anchor=anchor,
                flag=flag,
            ))
    return nodes


def children_of(nodes):
    kids = {n['id']: [] for n in nodes}
    for n in nodes:
        i = n['id'].rfind('.')
        if i > 0:
            parent = n['id'][:i]
            if parent in kids:
                kids[parent].append(n['id'])
    return kids


def leaf_nodes(nodes):
    kids = children_of(nodes)
    return [n for n in nodes if not kids[n['id']]]


# ---------------------------------------------------------------- anchors

def strip_heading_id(title):
    """Return (clean_title, explicit_id_or_None)."""
    m = EXPLICIT_ID_RE.search(title.strip())
    if m:
        return title[:m.start()].strip(), m.group(1)
    return title.strip(), None


def auto_anchor_ids(clean_title):
    """Generate candidate anchor IDs for a heading (supports sec-1-4, 1.4, slug)."""
    cands = []
    # Match leading numbering like "1.4 条件概率", "§1.4 ...", "3.2.1 ..."
    m = re.match(r'^(?:§\s*)?(\d+(?:\.\d+)*)(?:[.\s、:：]|$)', clean_title)
    if m:
        num = m.group(1)
        cands.append('sec-' + num.replace('.', '-'))
        cands.append(num)
    # Match Chinese chapter/section like "第 1 章" or "专题一"
    slug = re.sub(r'[\s`*_]+', '-', clean_title.strip())
    slug = re.sub(r'[^\w\u4e00-\u9fff\-.]', '', slug).strip('-')
    if slug:
        cands.append(slug[:60])
        cands.append(slug.lower()[:60])
    return cands


def note_headings(fname):
    """List of (level, clean_title, explicit_id, candidate_ids) for a note in notes/."""
    path = os.path.join(NOTES, fname)
    if not os.path.exists(path):
        return None
    out = []
    fence = None
    with open(path, encoding='utf-8') as f:
        for ln in f:
            ln = ln.rstrip('\r\n')
            fm = FENCE_RE.match(ln)
            if fm:
                tok = (fm.group(2)[0], len(fm.group(2)))
                if fence is None:
                    fence = tok
                elif tok[0] == fence[0] and tok[1] >= fence[1] and not fm.group(3).strip():
                    fence = None
                continue
            if fence:
                continue
            hm = HEAD_RE.match(ln)
            if hm:
                clean, eid = strip_heading_id(hm.group(2))
                cands = []
                if eid:
                    cands.append(eid)
                cands.extend(auto_anchor_ids(clean))
                out.append((len(hm.group(1)), clean, eid, cands))
    return out


def anchor_parts(anchor):
    """'01_模块一.md#sec-1-4' or '01#1.4' -> (filename, fragment)."""
    left, _, frag = (anchor or '').partition('#')
    left = left.strip()
    frag = frag.strip()
    fname = NOTE_BY_NUM.get(left, left)
    return fname, frag


def resolve_anchor(anchor, cache=None):
    """Return (fname, full_heading_text_or_None, short_display_or_None)."""
    if cache is None:
        cache = {}
    fname, frag = anchor_parts(anchor)
    if not fname:
        return '', None, None
    if fname not in cache:
        cache[fname] = note_headings(fname)
    heads = cache[fname]
    if heads is None:
        return fname, None, None
    num = fname[:2]
    if not frag:
        first = heads[0][1] if heads else fname
        return fname, first, num + ' 概览'

    # Pass 1: exact explicit ID match
    for _, clean, eid, _ in heads:
        if eid and eid == frag:
            return fname, clean, _short_label(num, clean)
    # Pass 2: exact candidate ID match (e.g. auto sec-1-4 or 1.4)
    frag_low = frag.lower()
    for _, clean, _, cands in heads:
        if frag in cands or frag_low in [c.lower() for c in cands]:
            return fname, clean, _short_label(num, clean)
    # Pass 3: exact or prefix title match
    for _, clean, _, _ in heads:
        if clean == frag or clean.startswith(frag):
            return fname, clean, _short_label(num, clean)
    # Pass 4: numeric sec-x-y loose match against heading containing x.y
    m = re.match(r'^sec-(\d+(?:-\d+)*)$', frag_low)
    if m:
        dotted = m.group(1).replace('-', '.')
        for _, clean, _, _ in heads:
            if re.match(r'^(?:§\s*)?' + re.escape(dotted) + r'(?:[.\s、:：]|$)', clean):
                return fname, clean, _short_label(num, clean)
    return fname, None, None


def _short_label(num, clean_title):
    m = re.match(r'^(?:§\s*)?(\d+(?:\.\d+)*)(?:[.\s、:：]|$)', clean_title)
    if m:
        return f'{num} §{m.group(1)}'
    if clean_title.startswith('模块') or clean_title.startswith('专题'):
        return f'{num} 概览'
    return f'{num} §{clean_title[:12]}'


def md_link_for_node(anchor, cache=None):
    fname, text, short = resolve_anchor(anchor, cache)
    if text is None:
        return f'`{anchor}`（待对齐）' if anchor else '未标注'
    _, frag = anchor_parts(anchor)
    target = f'{fname}#{frag}' if frag else fname
    return f'[{short}]({target})'


# ---------------------------------------------------------------- questions

def parse_questions():
    qs = []
    if not os.path.isdir(Q_DIR):
        return qs
    for fn in sorted(os.listdir(Q_DIR)):
        if not fn.endswith('.txt'):
            continue
        path = os.path.join(Q_DIR, fn)
        text = open(path, encoding='utf-8').read()
        # Only split on column-0 "@@ "; ignore prelude comment lines before first "@@ ".
        parts = re.split(r'(?m)^@@ ', text)
        for blk in parts[1:]:
            if not blk.strip():
                continue
            lines = blk.splitlines()
            head = [x.strip() for x in lines[0].split('|')]
            while len(head) < 8:
                head.append('')
            raw_score = head[3]
            try:
                score = float(raw_score)
            except ValueError:
                score = -1.0
            q = dict(
                id=head[0],
                set=head[1],
                type=head[2],
                score=score,
                score_raw=raw_score,
                kp=[x.strip() for x in head[4].split(',') if x.strip()],
                anchor=head[5],
                source=head[6],
                verify=head[7],
                file=fn,
            )
            sec = None
            buf = {}
            for ln in lines[1:]:
                sm = re.match(r'^# ([A-Z])$', ln.strip())
                if sm:
                    sec = sm.group(1)
                    buf[sec] = []
                    continue
                if sec is None:
                    continue
                buf[sec].append(ln)

            def get(k):
                return '\n'.join(buf.get(k, [])).strip('\n').strip()

            q['q'] = get('Q')
            raw_opts = [l.strip() for l in get('O').splitlines() if l.strip()]
            q['options'], q['answer'] = [], None
            for o in raw_opts:
                if o.startswith('*'):
                    if q['answer'] is None:
                        q['answer'] = len(q['options'])
                    o = o[1:].strip()
                q['options'].append(o)
            q['a'] = get('A')
            q['rubric'] = []
            q['rubric_bad_lines'] = []
            for l in get('R').splitlines():
                ls = l.strip()
                if not ls:
                    continue
                if '|' not in ls:
                    q['rubric_bad_lines'].append(ls)
                    continue
                t, s = ls.rsplit('|', 1)
                try:
                    sv = float(s.strip())
                except ValueError:
                    q['rubric_bad_lines'].append(ls)
                    continue
                q['rubric'].append(dict(point=t.strip(), score=sv))
            q['explain'] = get('E')
            q['trap'] = get('T')
            qs.append(q)
    return qs


def validate_questions(qs, nodes):
    errs = []
    warns = []
    ids = set()
    node_ids = {n['id'] for n in nodes}
    if not nodes:
        warns.append('syllabus.txt 尚不存在或为空，跳过 kp 节点存在性校验')
    for q in qs:
        qid = q['id'] or f"(empty id in {q.get('file', '?')})"
        if not q['id']:
            errs.append(f'{qid}: 题目 id 不能为空')
        elif q['id'] in ids:
            errs.append(f'{qid}: 重复题目 id')
        ids.add(q['id'])

        if q['set'] not in VALID_SETS:
            errs.append(f"{qid}: 非法 set '{q['set']}'，允许值为 {', '.join(VALID_SETS)}")
        if q['score'] < 0:
            errs.append(f"{qid}: 非法分值 '{q.get('score_raw')}'")
        if q.get('rubric_bad_lines'):
            errs.append(f"{qid}: # R 行格式错误（应为 '得分点 | 分值'）：{q['rubric_bad_lines']}")
        s = sum(r['score'] for r in q['rubric'])
        if abs(s - q['score']) > 1e-6:
            errs.append(f"{qid}: 评分要点之和 {s:g} != 题目分值 {q['score']:g}")
        if not q['q']:
            errs.append(f'{qid}: 缺少题干 # Q')
        if not q['a']:
            errs.append(f'{qid}: 缺少标准答案 # A')
        if not q['explain']:
            errs.append(f'{qid}: 缺少详细解析 # E')
        if not q['source']:
            errs.append(f'{qid}: 缺少题目来源 source')
        if q['type'] in CHOICE_TYPES and (len(q['options']) < 2 or q['answer'] is None):
            errs.append(f"{qid}: 选择题至少需要 2 个选项且必须用 * 标出正确选项")
        if node_ids:
            if not q['kp']:
                errs.append(f'{qid}: 缺少知识点 kp')
            for k in q['kp']:
                if k not in node_ids:
                    errs.append(f'{qid}: 未知考纲节点 {k}')
        for r in q['rubric']:
            if FORBIDDEN_RUBRIC_TAG in r['point']:
                errs.append(f'{qid}: # R 评分要点中禁止出现 {FORBIDDEN_RUBRIC_TAG}: {r["point"]}')
    return errs, warns


def cmd_questions():
    qs = parse_questions()
    nodes = load_syllabus(required=False)
    errs, warns = validate_questions(qs, nodes)
    # Strip internal parser metadata before saving
    clean_qs = []
    for q in qs:
        cq = {k: v for k, v in q.items() if k not in ('score_raw', 'rubric_bad_lines')}
        clean_qs.append(cq)
    data = dict(version=1, generated='build.py', questions=clean_qs)
    os.makedirs(B, exist_ok=True)
    with open(QUESTIONS_JSON, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    by = {}
    score_by = {}
    for q in clean_qs:
        by[q['set']] = by.get(q['set'], 0) + 1
        score_by[q['set']] = score_by.get(q['set'], 0.0) + q['score']
    print(f'questions: {len(clean_qs)} -> {os.path.relpath(QUESTIONS_JSON, ROOT)}')
    for s in VALID_SETS:
        if s in by:
            print(f'  {s}: {by[s]} 题, {score_by[s]:g} 分')
    for w in warns:
        print('  WARN:', w)
    if errs:
        print(f'ERRORS ({len(errs)}):')
        for e in errs:
            print('  ', e)
        sys.exit(1)


def load_questions():
    if not os.path.exists(QUESTIONS_JSON):
        return []
    return json.load(open(QUESTIONS_JSON, encoding='utf-8')).get('questions', [])


# ---------------------------------------------------------------- interactive

def load_interactive():
    """Parse notes/_build/interactive/*.txt (and optional legacy interactive.txt)."""
    files = []
    if os.path.isdir(INTERACTIVE_DIR):
        for fn in sorted(os.listdir(INTERACTIVE_DIR)):
            if fn.endswith('.txt'):
                files.append(os.path.join(INTERACTIVE_DIR, fn))
    legacy = os.path.join(B, 'interactive.txt')
    if os.path.isfile(legacy):
        files.append(legacy)
    items = []
    for path in files:
        fn = os.path.basename(path)
        text = open(path, encoding='utf-8').read()
        parts = re.split(r'(?m)^@@ ', text)
        for blk in parts[1:]:
            if not blk.strip():
                continue
            lines = blk.splitlines()
            head = [x.strip() for x in lines[0].split('|')]
            while len(head) < 7:
                head.append('')
            sec = None
            buf = {}
            for ln in lines[1:]:
                sm = re.match(r'^# ([A-Z])$', ln.strip())
                if sm:
                    sec = sm.group(1)
                    buf[sec] = []
                    continue
                if sec is not None:
                    buf[sec].append(ln)

            def get(k):
                return '\n'.join(buf.get(k, [])).strip('\n').strip()

            items.append(dict(
                id=head[0],
                module=head[1],
                title=head[2],
                kp=[x.strip() for x in head[3].split(',') if x.strip()],
                anchor=head[4],
                source=head[5],
                verify=head[6],
                file=fn,
                scene=get('S'),
                prompt=get('P') or get('Q'),
                answer=get('A'),
                warn=get('W'),
                checks=[l.strip() for l in get('K').splitlines() if l.strip()],
            ))
    return items


# ---------------------------------------------------------------- md injection helpers

def format_option_label(opt, idx):
    letter = LETTERS[idx] if idx < len(LETTERS) else str(idx + 1)
    if re.match(r'^[A-Ha-h][.、)）]\s*', opt):
        return opt
    return f'{letter}. {opt}'


def render_questions_block(setname, qs):
    sel = [q for q in qs if q['set'] == setname]
    if not sel:
        return f'> 题集 `{setname}` 暂未录入题目。'
    total = sum(q['score'] for q in sel)
    is_mock = setname in MOCK_SET_IDS
    out = [f'> 本组共 **{len(sel)} 题**，合计 **{total:g} 分**。先合上答案独立作答，做完再到「对答案区」逐点对照。', '']
    if is_mock:
        groups = []
        seen_types = []
        for q in sel:
            if q['type'] not in seen_types:
                seen_types.append(q['type'])
                groups.append((q['type'], [x for x in sel if x['type'] == q['type']]))
        cn_nums = ('一', '二', '三', '四', '五', '六')
        for gi, (tname, grp) in enumerate(groups):
            gsum = sum(x['score'] for x in grp)
            cn = cn_nums[gi] if gi < len(cn_nums) else str(gi + 1)
            out.append(f'### {cn}、{tname}（{len(grp)} 题，共 {gsum:g} 分）')
            out.append('')
            for i, q in enumerate(grp, 1):
                out.append(f'#### {tname} {i}（{q["id"]}，{q["score"]:g} 分）')
                out.append('')
                out.append(q['q'])
                out.append('')
                if q['options']:
                    for j, o in enumerate(q['options']):
                        out.append(f'- {format_option_label(o, j)}')
                    out.append('')
        return '\n'.join(out).rstrip()

    for i, q in enumerate(sel, 1):
        out.append(f'#### 题 {i}（{q["type"]}，{q["score"]:g} 分，{q["id"]}）')
        out.append('')
        out.append(q['q'])
        out.append('')
        if q['options']:
            for j, o in enumerate(q['options']):
                out.append(f'- {format_option_label(o, j)}')
            out.append('')
        kp_str = '、'.join(q['kp']) if q['kp'] else '未标注'
        out.append(f'> 对应知识点：`{kp_str}` ｜ 写完再翻到「对答案区」。')
        out.append('')
    return '\n'.join(out).rstrip()


def render_answers_block(setname, qs, nodes):
    sel = [q for q in qs if q['set'] == setname]
    if not sel:
        return f'> 题集 `{setname}` 暂未录入答案。'
    node_map = {n['id']: n['name'] for n in nodes}
    out = ['> 评分方式：按点给分。每个得分点写到位才得分，“意思差不多但漏条件/漏结论”不给该点分。', '']
    for i, q in enumerate(sel, 1):
        out.append(f'#### 题 {i} 答案（{q["id"]}，{q["type"]}，{q["score"]:g} 分）')
        out.append('')
        if q['options'] and q['answer'] is not None:
            letter = LETTERS[q['answer']] if q['answer'] < len(LETTERS) else str(q['answer'] + 1)
            out.append(f'**正确选项**：{letter}')
            out.append('')
        out.append(q['a'])
        out.append('')
        if q['rubric']:
            out.append(f'**评分要点（合计 {q["score"]:g} 分）**')
            out.append('')
            for r in q['rubric']:
                out.append(f'- {r["point"]} —— {r["score"]:g} 分')
            out.append('')
        if q['explain']:
            out.append(f'**详细思路**：{q["explain"]}')
            out.append('')
        if q['trap']:
            out.append(f'**易错提示**：{q["trap"]}')
            out.append('')
        kps = [f'{k} {node_map.get(k, "?")}' for k in q['kp']]
        anchor_disp = md_link_for_node(q['anchor']) if q['anchor'] else '未标注'
        out.append(f'**知识点**：{"；".join(kps) if kps else "未标注"}　｜　**锚点**：{anchor_disp}')
        out.append('')
        verify_str = f'　｜　**验证**：{q["verify"]}' if q.get('verify') else ''
        out.append(f'**来源**：{q["source"]}{verify_str}')
        out.append('')
    return '\n'.join(out).rstrip()


def ev_display(ev):
    if not ev or ev == '-':
        return '暂无直接真题'
    return ev


def syllabus_table_md(nodes, cache=None):
    if not nodes:
        return '> `syllabus.txt` 尚未生成。'
    if cache is None:
        cache = {}
    out = [
        '| 模块 | 节点编号 | 知识点 | 重要度 | 真题证据 | 模板 | 笔记锚点 | 说明 |',
        '|---|---|---|---|---|---|---|---|',
    ]
    for n in nodes:
        mod = n['id'].split('.')[0]
        depth = max(0, n['id'].count('.') - 1)
        prefix = ('　' * depth + '└ ') if depth else ''
        name = (prefix + n['name']).replace('|', '\\|')
        tpl = n['tpl'].replace(';', ' ').replace('|', '/') if n['tpl'] not in ('', '-') else '—'
        flag = n['flag'].replace('|', '/') if n['flag'] else '—'
        ev = ev_display(n['ev']).replace('|', '/')
        anchor_link = md_link_for_node(n['anchor'], cache)
        out.append(f'| {mod} | `{n["id"]}` | {name} | {n["imp"]} | {ev} | {tpl} | {anchor_link} | {flag} |')
    return '\n'.join(out)


def attack_list_md(nodes, cache=None):
    if cache is None:
        cache = {}
    hits = [n for n in leaf_nodes(nodes) if n['imp'] == '★★★']
    if not hits:
        return '> 暂无标注为 ★★★ 的叶子节点。'
    out = [
        '| 模块 | 节点 | 重要度 | 真题证据 | 模板 | 笔记锚点 |',
        '|---|---|---|---|---|---|',
    ]
    for n in hits:
        mod = n['id'].split('.')[0]
        name = n['name'].replace('|', '\\|')
        tpl = n['tpl'].replace(';', ' ') if n['tpl'] not in ('', '-') else '—'
        ev = ev_display(n['ev']).replace('|', '/')
        out.append(f'| {mod} | `{n["id"]}` {name} | {n["imp"]} | {ev} | {tpl} | {md_link_for_node(n["anchor"], cache)} |')
    return '\n'.join(out)


def questions_for_leaf(node_id, qs):
    direct, indirect = [], []
    for q in qs:
        is_direct = any(k == node_id or k.startswith(node_id + '.') for k in q['kp'])
        is_indirect = (not is_direct) and any(node_id.startswith(k + '.') for k in q['kp'])
        if is_direct:
            direct.append(q['id'])
        elif is_indirect:
            indirect.append(q['id'])
    return direct, indirect


def coverage_report(nodes, qs, cache=None):
    if cache is None:
        cache = {}
    leaves = leaf_nodes(nodes)
    rows, gap, weak = [], [], []
    for n in leaves:
        _, text, short = resolve_anchor(n['anchor'], cache)
        direct, indirect = questions_for_leaf(n['id'], qs)
        rows.append((n['id'], n['name'], n['imp'], short if text else None, direct, indirect))
        if text is None or not (direct or indirect):
            gap.append(n['id'])
        elif not direct:
            weak.append(n['id'])
    return rows, gap, weak


def coverage_matrix_md(nodes, qs, cache=None):
    rows, _, _ = coverage_report(nodes, qs, cache)
    out = [
        '| 节点 | 重要度 | 笔记小节 | 直接对应题目 | 上级关联题数 |',
        '|---|---|---|---|---|',
    ]
    for nid, name, imp, short, direct, indirect in rows:
        safe_name = name.replace('|', '\\|')
        shown = '、'.join(direct[:5]) + (f'…（共 {len(direct)} 题）' if len(direct) > 5 else '')
        out.append(f'| `{nid}` {safe_name} | {imp} | {short or "未找到"} | {shown or "无"} | {len(indirect)} |')
    return '\n'.join(out)


def gap_list_md(nodes, qs, cache=None):
    rows, gap, weak = coverage_report(nodes, qs, cache)
    if not gap and not weak:
        return f'脚本核对结果：考纲全部 {len(rows)} 个叶子节点均已覆盖笔记锚点与至少一道直接题目，**未覆盖项为 0**。'
    out = []
    if gap:
        out.append(f'脚本核对结果：以下 **{len(gap)}** 个叶子节点缺少笔记锚点或题目：')
        out.append('')
        for nid, name, _, short, direct, indirect in rows:
            if nid in gap:
                out.append(f'- `{nid}` {name}：笔记锚点 {short or "未找到"}；题目 {"、".join(direct + indirect) or "无"}')
    if weak:
        out.append('')
        out.append(f'以下 **{len(weak)}** 个叶子节点仅通过上级节点间接关联题目（建议补直接题）：')
        out.append('')
        for nid, name, _, short, _, indirect in rows:
            if nid in weak:
                out.append(f'- `{nid}` {name}：笔记锚点 {short or "未找到"}；间接题目 {"、".join(indirect)}')
    return '\n'.join(out).strip()


def question_stats_md(qs):
    out = ['| 题集 | 题数 | 合计分数 |', '|---|---|---|']
    total_n = 0
    total_s = 0.0
    for s in VALID_SETS:
        sel = [q for q in qs if q['set'] == s]
        if sel:
            sc = sum(q['score'] for q in sel)
            total_n += len(sel)
            total_s += sc
            out.append(f'| {SET_LABELS[s]}（{s}） | {len(sel)} | {sc:g} |')
    out.append(f'| **合计** | **{total_n}** | **{total_s:g}** |')
    return '\n'.join(out)


def find_src_files(out_fname, prefixes):
    """Locate source markdown file(s) for an output note."""
    if not os.path.isdir(SRC_DIR):
        return []
    exact = os.path.join(SRC_DIR, out_fname)
    if os.path.isfile(exact):
        return [exact]
    all_md = sorted(f for f in os.listdir(SRC_DIR) if f.endswith('.md'))
    for p in prefixes:
        # Match exact p.md or p_*.md (e.g. 01.md or 01_a.md + 01_b.md), avoiding 06 matching 06a wrongly
        hits = []
        for fn in all_md:
            if fn == f'{p}.md' or fn.startswith(f'{p}_'):
                hits.append(os.path.join(SRC_DIR, fn))
        if hits:
            return hits
    return []


MARKER_RE = re.compile(r'<!--\s*([A-Z0-9_:-]+)\s*-->')


def inject_markers(text, nodes, qs, cache):
    def repl(m):
        tag = m.group(1).strip()
        if tag == 'SYLLABUS_TABLE':
            return syllabus_table_md(nodes, cache)
        if tag == 'ATTACK_LIST':
            return attack_list_md(nodes, cache)
        if tag == 'COVERAGE_MATRIX':
            return coverage_matrix_md(nodes, qs, cache)
        if tag == 'COVERAGE_GAP':
            return gap_list_md(nodes, qs, cache)
        if tag == 'QUESTION_STATS':
            return question_stats_md(qs)
        if tag.startswith('QUESTIONS:'):
            setname = tag.split(':', 1)[1].strip()
            return render_questions_block(setname, qs)
        if tag.startswith('ANSWERS:'):
            setname = tag.split(':', 1)[1].strip()
            return render_answers_block(setname, qs, nodes)
        return m.group(0)

    return MARKER_RE.sub(repl, text)


def cmd_md():
    nodes = load_syllabus(required=False)
    qs = load_questions()
    os.makedirs(NOTES, exist_ok=True)
    built = []
    skipped = []
    cache = {}
    # Two-pass if syllabus links reference files built in this run: build raw first, then refresh overview/cheat?
    # Better: write all present notes first, then re-render files that contain SYLLABUS_TABLE / COVERAGE_MATRIX / ANSWERS.
    pending_refresh = []
    for _, out_fname, prefixes, _, _, _ in OUTPUT_SPECS:
        src_files = find_src_files(out_fname, prefixes)
        if not src_files:
            skipped.append(out_fname)
            continue
        raw = '\n\n'.join(open(p, encoding='utf-8').read().rstrip('\n') for p in src_files) + '\n'
        needs_second_pass = any(k in raw for k in ('SYLLABUS_TABLE', 'ATTACK_LIST', 'COVERAGE_MATRIX', 'COVERAGE_GAP', 'ANSWERS:'))
        out_text = inject_markers(raw, nodes, qs, cache)
        with open(os.path.join(NOTES, out_fname), 'w', encoding='utf-8', newline='\n') as f:
            f.write(out_text)
        built.append((out_fname, [os.path.basename(p) for p in src_files]))
        if needs_second_pass:
            pending_refresh.append((out_fname, raw))

    # Second pass with cleared heading cache so cross-file links & coverage reflect newly written files.
    cache.clear()
    for out_fname, raw in pending_refresh:
        out_text = inject_markers(raw, nodes, qs, cache)
        with open(os.path.join(NOTES, out_fname), 'w', encoding='utf-8', newline='\n') as f:
            f.write(out_text)

    for out_fname, srcs in built:
        print(f'built {out_fname} <- {", ".join(srcs)}')
    if skipped:
        print(f'skipped ({len(skipped)} 尚未产出 src 文件):')
        for fn in skipped:
            print('  -', fn)


# ---------------------------------------------------------------- audit (check)

MD_LINK_SCAN_RE = re.compile(r'\[[^\]]+\]\(([^)\s]+)\)')
PLACEHOLDER_RE = re.compile(r'(?:\bTODO\b|\bTBD\b|\bFIXME\b|待补充|待完善|待定占位)', re.I)
STANDALONE_LUE_RE = re.compile(r'^\s*(?:[-*+]\s*)?略[。.]?\s*$')
TABLE_LUE_RE = re.compile(r'\|\s*略\s*\|')
MERROR_RE = re.compile(r'<merror[\s>]|katex-error', re.I)


def strip_code_and_html_meta(html_text):
    """Remove script/style/pre/code/annotation blocks when auditing rendered HTML for leaked $."""
    s = re.sub(r'<script\b[^>]*>.*?</script>', '', html_text, flags=re.S | re.I)
    s = re.sub(r'<style\b[^>]*>.*?</style>', '', s, flags=re.S | re.I)
    s = re.sub(r'<annotation\b[^>]*>.*?</annotation>', '', s, flags=re.S | re.I)
    s = re.sub(r'<pre\b[^>]*>.*?</pre>', '', s, flags=re.S | re.I)
    s = re.sub(r'<code\b[^>]*>.*?</code>', '', s, flags=re.S | re.I)
    s = re.sub(r'<!--.*?-->', '', s, flags=re.S)
    return s


def scan_placeholders_in_text(text, label):
    hits = []
    fence = None
    for lineno, ln in enumerate(text.splitlines(), 1):
        fm = FENCE_RE.match(ln)
        if fm:
            tok = (fm.group(2)[0], len(fm.group(2)))
            if fence is None:
                fence = tok
            elif tok[0] == fence[0] and tok[1] >= fence[1] and not fm.group(3).strip():
                fence = None
            continue
        if fence:
            continue
        if PLACEHOLDER_RE.search(ln):
            hits.append(f'{label}:{lineno} 占位符: {ln.strip()[:60]}')
        elif STANDALONE_LUE_RE.match(ln) or TABLE_LUE_RE.search(ln):
            hits.append(f'{label}:{lineno} 疑似单独“略”: {ln.strip()[:60]}')
    return hits


def cmd_check():
    nodes = load_syllabus(required=False)
    qs = load_questions()
    inters = load_interactive()
    errs = []
    warns = []
    cache = {}

    # 1. Syllabus & question validation
    q_errs, q_warns = validate_questions(qs, nodes)
    errs.extend([f'[questions] {e}' for e in q_errs])
    warns.extend([f'[questions] {w}' for w in q_warns])

    for n in nodes:
        if n['imp'] not in IMP_MAP:
            errs.append(f"[syllabus] 非法重要度 {n['id']}: {n['imp_raw']}")
        if not n['anchor']:
            errs.append(f"[syllabus] 缺少锚点 {n['id']}")
        else:
            fname, text, _ = resolve_anchor(n['anchor'], cache)
            if text is None:
                errs.append(f"[anchor] syllabus 死链 {n['id']} -> {n['anchor']}")

    # 2. Question & interactive anchors
    for q in qs:
        if q['anchor']:
            _, text, _ = resolve_anchor(q['anchor'], cache)
            if text is None:
                errs.append(f"[anchor] 题目死链 {q['id']} -> {q['anchor']}")
        else:
            warns.append(f"[anchor] 题目未标锚点 {q['id']}")

    for it in inters:
        if it['anchor']:
            _, text, _ = resolve_anchor(it['anchor'], cache)
            if text is None:
                errs.append(f"[anchor] 互动精讲死链 {it['id']} -> {it['anchor']}")

    # 3. Markdown internal links & placeholder scan
    md_headings_total = 0
    existing_notes = []
    for _, fname, _, _, kind, _ in OUTPUT_SPECS:
        path = os.path.join(NOTES, fname)
        if not os.path.isfile(path):
            warns.append(f'[md] 尚未生成 {fname}')
            continue
        existing_notes.append(fname)
        text = open(path, encoding='utf-8').read()
        heads = note_headings(fname) or []
        if kind != 'mock':
            md_headings_total += len(heads)
        # Internal MD links
        fence = None
        for lineno, ln in enumerate(text.splitlines(), 1):
            fm = FENCE_RE.match(ln)
            if fm:
                tok = (fm.group(2)[0], len(fm.group(2)))
                if fence is None:
                    fence = tok
                elif tok[0] == fence[0] and tok[1] >= fence[1] and not fm.group(3).strip():
                    fence = None
                continue
            if fence:
                continue
            for lm in MD_LINK_SCAN_RE.finditer(ln):
                href = lm.group(1)
                if href.startswith(('http://', 'https://', 'mailto:', 'file://')):
                    continue
                if '.md' not in href and not href.startswith('#'):
                    continue
                target = (fname + href) if href.startswith('#') else href
                tf, _, _ = resolve_anchor(target, cache)
                _, resolved, _ = resolve_anchor(target, cache)
                if resolved is None:
                    errs.append(f'[link] {fname}:{lineno} 死链 -> {href}')
        warns_ph = scan_placeholders_in_text(text, fname)
        errs.extend([f'[placeholder] {h}' for h in warns_ph])

        # Unreplaced markers
        for mm in MARKER_RE.finditer(text):
            tag = mm.group(1)
            if tag in ('SYLLABUS_TABLE', 'ATTACK_LIST', 'COVERAGE_MATRIX', 'COVERAGE_GAP', 'QUESTION_STATS') or tag.startswith(('QUESTIONS:', 'ANSWERS:')):
                errs.append(f'[marker] {fname} 存在未替换标记 <!-- {tag} -->')

    # Check placeholders in questions and interactive
    for q in qs:
        for field in ('q', 'a', 'explain'):
            for h in scan_placeholders_in_text(q.get(field, ''), f'{q["id"]}.{field}'):
                errs.append(f'[placeholder] {h}')
        for r in q.get('rubric', []):
            if FORBIDDEN_RUBRIC_TAG in r['point']:
                errs.append(f'[rule] {q["id"]} # R 评分要点包含 {FORBIDDEN_RUBRIC_TAG}')
    for it in inters:
        for field in ('scene', 'prompt', 'answer', 'warn'):
            for h in scan_placeholders_in_text(it.get(field, ''), f'{it["id"]}.{field}'):
                errs.append(f'[placeholder] {h}')

    # 4. Mock exam total score checks (configured in course.json)
    for mset in MOCK_SET_IDS:
        expected = MOCK_TOTALS.get(mset, 100.0)
        sel = [q for q in qs if q['set'] == mset]
        if sel:
            tot = sum(q['score'] for q in sel)
            if abs(tot - expected) > 1e-6:
                errs.append(f'[mock] {mset} 总分 {tot:g} != {expected:g}')
            else:
                print(f'mock check OK: {mset} = {len(sel)} 题, {tot:g} 分')
        else:
            warns.append(f'[mock] {mset} 尚未录入题目')

    # 5. Coverage matrix
    if nodes:
        rows, gap, weak = coverage_report(nodes, qs, cache)
        print(f'coverage: {len(nodes)} 节点, {len(rows)} 叶子, 未覆盖 {len(gap)}, 仅上级间接覆盖 {len(weak)}')
        if gap:
            for gid in gap:
                errs.append(f'[coverage] 未覆盖叶子节点: {gid}')
        if weak:
            warns.append(f'[coverage] 仅上级间接覆盖叶子节点: {", ".join(weak)}')

    # 6. MD vs HTML consistency & MathML audit
    if os.path.isfile(HTML_OUT):
        html_raw = open(HTML_OUT, encoding='utf-8').read()
        # Check leftover internal placeholders & external resource URLs (always)
        for tok in INTERNAL_TOKENS:
            if tok in html_raw:
                errs.append(f'[html] 存在残留内部占位符 {tok}')
        ext_hits = re.findall(r'<(?:script|link|img|iframe)\b[^>]*\b(?:src|href)\s*=\s*["\']https?://', html_raw, flags=re.I)
        if ext_hits:
            errs.append(f'[offline] 发现 {len(ext_hits)} 处外部网络资源标签')

        # Check MathML errors across entire file (when math_mode=true)
        merr_hits = MERROR_RE.findall(html_raw) if MATH_MODE else []
        if MATH_MODE and merr_hits:
            errs.append(f'[mathml] 发现 {len(merr_hits)} 处 <merror> 或 katex-error')

        # Extract app-data JSON & card templates to check parity + leaked $
        dm = re.search(r'<script type="application/json" id="app-data">(.*?)</script>', html_raw, flags=re.S)
        if not dm:
            errs.append('[html] 缺少 #app-data JSON 载荷')
        else:
            payload = dm.group(1).replace('<\\/', '</')
            data = json.loads(payload)
            hq = len(data.get('questions', []))
            ha = sum(1 for x in data.get('questions', []) if x.get('a', '').strip())
            hi = len(data.get('interactive', []))
            if hq != len(qs):
                errs.append(f'[parity] HTML 题数 {hq} != questions.json 题数 {len(qs)}')
            if ha != len(qs):
                errs.append(f'[parity] HTML 有答案题数 {ha} != 题数 {len(qs)}')
            if hi != len(inters):
                errs.append(f'[parity] HTML 互动卡数 {hi} != interactive 源数 {len(inters)}')
            html_heading_count = sum(n.get('hcount', 0) for n in data.get('notes', []))
            if md_headings_total and html_heading_count != md_headings_total:
                warns.append(f'[parity] HTML 标题统计 {html_heading_count} vs MD 标题总数 {md_headings_total}')

            tpl_html = '\n'.join(re.findall(r'<template class="card-t"[^>]*>(.*?)</template>', html_raw, flags=re.S))
            if MATH_MODE:
                cleaned_tpl = strip_code_and_html_meta(tpl_html)
                raw_dollars = cleaned_tpl.count('$')
                if raw_dollars:
                    snippets = [m.group(0) for m in re.finditer(r'.{0,15}\$.{0,15}', cleaned_tpl)][:5]
                    errs.append(f'[mathml] 笔记卡片 HTML 存在 {raw_dollars} 处裸 $ 泄漏: {snippets}')

                q_leaks = 0
                q_samples = []
                for qq in data.get('questions', []):
                    for field in ('q', 'a', 'explain', 'trap'):
                        cf = strip_code_and_html_meta(qq.get(field, ''))
                        if '$' in cf:
                            q_leaks += cf.count('$')
                            if len(q_samples) < 5:
                                q_samples.append(f'{qq["id"]}.{field}')
                    for op in qq.get('options', []):
                        cf = strip_code_and_html_meta(op)
                        if '$' in cf:
                            q_leaks += cf.count('$')
                            if len(q_samples) < 5:
                                q_samples.append(f'{qq["id"]}.opt')
                if q_leaks:
                    errs.append(f'[mathml] 题目 HTML 存在 {q_leaks} 处裸 $ 泄漏: {q_samples}')

                i_leaks = 0
                for it in data.get('interactive', []):
                    for field in ('scene', 'prompt', 'answer', 'warn'):
                        cf = strip_code_and_html_meta(it.get(field, ''))
                        if '$' in cf:
                            i_leaks += cf.count('$')
                if i_leaks:
                    errs.append(f'[mathml] 互动精讲 HTML 存在 {i_leaks} 处裸 $ 泄漏')

            math_count = len(re.findall(r'<math[\s>]', tpl_html)) + sum(
                len(re.findall(r'<math[\s>]', qq.get('q', '') + qq.get('a', '') + qq.get('explain', '')))
                for qq in data.get('questions', [])
            )
            print(f'html check: {len(existing_notes)} md files, {hq} questions, {hi} interactive, {math_count} <math> nodes, {len(merr_hits)} math errors, math_mode={MATH_MODE}')
    else:
        warns.append(f'[html] 尚未生成 {os.path.basename(HTML_OUT)}')

    print(f'summary: errors={len(errs)}, warnings={len(warns)}')
    for w in warns:
        print('  WARN:', w)
    if errs:
        print('ERRORS:')
        for e in errs:
            print('  ERR:', e)
        sys.exit(1)
    return errs


def load_py(name):
    """Load a sibling helper module under python -I (script dir not on sys.path)."""
    spec = importlib.util.spec_from_file_location(name[:-3], os.path.join(B, name))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'md'
    dispatch = {
        'questions': cmd_questions,
        'md': cmd_md,
        'check': cmd_check,
        'html': lambda: load_py('htmlbuild.py').main(),
    }
    if cmd not in dispatch:
        print('unknown cmd:', cmd, '| valid:', ', '.join(dispatch))
        sys.exit(2)
    dispatch[cmd]()
