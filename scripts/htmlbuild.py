"""Config-driven single-file offline HTML builder (exam-review-pack).

Reads notes/_build/course.json via build.py.
When math_mode=true, uses offline KaTeX -> native MathML batch rendering (render_math.mjs).
When math_mode=false, builds cleanly with pure Python (zero Node/KaTeX dependency).
Zero CDN, zero external network dependencies, works directly via file://.
"""
import datetime
import html as H
import importlib.util
import json
import os
import re
import subprocess
import sys

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')
if hasattr(sys.stderr, 'reconfigure'):
    sys.stderr.reconfigure(encoding='utf-8')

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
NOTES = os.path.join(ROOT, 'notes')
_spec = importlib.util.spec_from_file_location('bp', os.path.join(HERE, 'build.py'))
bp = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(bp)

import markdown

CONFIG = bp.CONFIG
MATH_MODE = bp.MATH_MODE
WIDGETS = list(CONFIG.get('widgets') or [])
OUT = bp.HTML_OUT


def _find_math_script():
    candidates = [
        os.path.join(HERE, 'mathml_tool', 'render_math.mjs'),
        os.path.join(ROOT, '_work', 'mathml_tool', 'render_math.mjs'),
        os.path.join(HERE, 'render_math.mjs'),
    ]
    for p in candidates:
        if os.path.isfile(p):
            return p
    return candidates[0]


MATH_SCRIPT = _find_math_script()

# Only include non-mock notes in card templates (mock questions live in #app-data.questions)
NOTE_FILES = [
    (spec[0], spec[1], spec[3], spec[4], spec[5])
    for spec in bp.OUTPUT_SPECS
    if spec[4] != 'mock'
]
FILE_TO_ID = {spec[1]: spec[0] for spec in NOTE_FILES}
VIEWS = [
    ('today', '今日'),
    ('map', '考纲地图'),
    ('notes', '精读笔记'),
    ('interact', '互动精讲'),
    ('practice', '刷题'),
    ('wrong', '错题本与闪卡'),
    ('weak', '我的弱点'),
    ('cheat', '速查表'),
    ('search', '搜索'),
    ('data', '数据'),
]

MAX_CARD = 4200
TOPIC_CARD = 2000
CARD_TITLES = {}     # note_id -> list of card metadata dicts (filled pass 1)

FENCE_RE = re.compile(r'^(\s*)(`{3,}|~{3,})(.*)$')
HEAD_RE = re.compile(r'^(#{1,6})\s+(.*)$')
LI_RE = re.compile(r'^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$')
ENTITY_RE = re.compile(r'&([a-zA-Z]+;|#\d+;|#x[0-9a-fA-F]+;)')
INLINE_CODE_RE = re.compile(r'(`+[^`]*`+)')

FENCE_TOKEN = 'REVIEWFENCE%dEND'
MATH_TOKEN_FMT = 'REVIEWMATH%dEND'
MATH_TOKEN_RE = re.compile(r'REVIEWMATH(\d+)END')
DOLLAR_ESC_TOKEN = 'REVIEWDOLLARESCTOK'
FILL_BLANK_TOKEN = 'REVIEWFILLBLANKTOK'
DISPLAY_MARK_RE = re.compile(r'(?:<p>\s*)?(REVIEWMATH(\d+)END)(?:\s*</p>)?')


# ------------------------------------------------------------------ Math batch collector

class MathCollector:
    """Deduplicates LaTeX formulas across the whole build and renders them in one Node/KaTeX batch."""

    def __init__(self):
        self.key_to_id = {}
        self.items = []        # list of {'tex': str, 'display': bool}
        self.rendered = []     # populated by flush()

    def register(self, tex, display=False):
        tex = tex.strip()
        if not tex:
            return ''
        key = (tex, bool(display))
        if key not in self.key_to_id:
            idx = len(self.items)
            self.key_to_id[key] = idx
            self.items.append({'tex': tex, 'display': bool(display)})
        else:
            idx = self.key_to_id[key]
        return MATH_TOKEN_FMT % idx

    def is_display(self, idx):
        return self.items[idx]['display'] if 0 <= idx < len(self.items) else False

    def plain_tex(self, idx):
        return self.items[idx]['tex'] if 0 <= idx < len(self.items) else ''

    def flush(self):
        if not MATH_MODE or not self.items:
            self.rendered = []
            return
        if not os.path.isfile(MATH_SCRIPT):
            raise SystemExit(
                f'missing MathML renderer: {MATH_SCRIPT}\n'
                f'Install KaTeX via: npm --prefix "{os.path.dirname(MATH_SCRIPT)}" install'
            )
        nm_katex = os.path.join(os.path.dirname(MATH_SCRIPT), 'node_modules', 'katex')
        if not os.path.isdir(nm_katex):
            raise SystemExit(
                f'katex is not installed under {os.path.dirname(MATH_SCRIPT)}.\n'
                f'Run: npm --prefix "{os.path.dirname(MATH_SCRIPT)}" install'
            )
        proc = subprocess.run(
            ['node', MATH_SCRIPT],
            input=json.dumps(self.items, ensure_ascii=False),
            text=True,
            encoding='utf-8',
            capture_output=True,
            check=False,
        )
        if proc.returncode != 0:
            raise SystemExit(f'render_math.mjs failed ({proc.returncode}): {proc.stderr}')
        out = json.loads(proc.stdout)
        if len(out) != len(self.items):
            raise SystemExit(f'render_math.mjs count mismatch: {len(out)} != {len(self.items)}')
        self.rendered = out

    def substitute_html(self, s):
        if not s:
            return s
        # First unwrap standalone <p>REVIEWMATHnEND</p> for display formulas so HTML5 stays valid.
        def repl_para(m):
            idx = int(m.group(2))
            if self.is_display(idx):
                return f'<div class="math-block" tabindex="0" aria-label="数学公式">{self.rendered[idx]}</div>'
            return m.group(0)

        s = DISPLAY_MARK_RE.sub(repl_para, s)

        def repl_any(m):
            idx = int(m.group(1))
            if self.is_display(idx):
                return f'<span class="math-block math-block-inline">{self.rendered[idx]}</span>'
            return f'<span class="math-inline">{self.rendered[idx]}</span>'

        s = MATH_TOKEN_RE.sub(repl_any, s)
        # Escaped dollar \$ becomes &#36; so it renders identically as "$" while raw "$" leak checks stay strict.
        s = s.replace(DOLLAR_ESC_TOKEN, '&#36;')
        s = s.replace(FILL_BLANK_TOKEN, '<span class="fill-blank" aria-label="填空"></span>')
        return s

    def substitute_plain(self, s):
        if not s:
            return s
        s = MATH_TOKEN_RE.sub(lambda m: self.plain_tex(int(m.group(1))), s)
        s = s.replace(DOLLAR_ESC_TOKEN, '$')
        s = s.replace(FILL_BLANK_TOKEN, '____')
        return s


MATH = MathCollector()


# ------------------------------------------------------------------ Math-safe scanner

def protect_math(text):
    if not MATH_MODE:
        return text
    """Replace $...$, $$...$$, \\(...\\), \\[...\\] and \\$ outside inline code with tokens.

    Assumes fenced code blocks have ALREADY been lifted out into FENCE_TOKEN placeholders.
    Preserves <, >, &, |, _, * inside LaTeX so Markdown parsing and HTML escaping cannot corrupt them.
    """
    out = []
    i = 0
    n = len(text)
    while i < n:
        ch = text[i]
        # 1. Inline code span (`...` or ``...``) — skip verbatim
        if ch == '`':
            j = i
            while j < n and text[j] == '`':
                j += 1
            ticks = j - i
            close = text.find('`' * ticks, j)
            # Ensure closing run is exact length
            pos = j
            found = -1
            while close != -1:
                end_run = close + ticks
                if (end_run >= n or text[end_run] != '`') and text[close - 1] != '`':
                    found = end_run
                    break
                pos = close + 1
                close = text.find('`' * ticks, pos)
            if found != -1:
                out.append(text[i:found])
                i = found
                continue
            out.append(text[i:j])
            i = j
            continue

        # 2. Escaped dollar \$ and LaTeX \(...\) / \[...\]
        if ch == '\\' and i + 1 < n:
            nxt = text[i + 1]
            if nxt == '$':
                out.append(DOLLAR_ESC_TOKEN)
                i += 2
                continue
            if nxt == '[':
                end = text.find('\\]', i + 2)
                if end != -1:
                    tok = MATH.register(text[i + 2:end], display=True)
                    out.append(tok)
                    i = end + 2
                    continue
            if nxt == '(':
                end = text.find('\\)', i + 2)
                if end != -1:
                    tok = MATH.register(text[i + 2:end], display=False)
                    out.append(tok)
                    i = end + 2
                    continue
            out.append(text[i:i + 2])
            i += 2
            continue

        # 3. Display math $$...$$ (single or multi-line, cannot cross fence placeholder)
        if ch == '$' and i + 1 < n and text[i + 1] == '$':
            # Scan forward for unescaped $$
            j = i + 2
            end = -1
            while j < n - 1:
                if text[j] == '\\':
                    j += 2
                    continue
                if text[j] == '$' and text[j + 1] == '$':
                    end = j
                    break
                j += 1
            if end != -1:
                tex = text[i + 2:end]
                if tex.strip() and 'REVIEWFENCE' not in tex:
                    tok = MATH.register(tex, display=True)
                    out.append(tok)
                    i = end + 2
                    continue
            out.append('$$')
            i += 2
            continue

        # 4. Inline math $...$ (Pandoc-safe: no leading/trailing space, no blank line, closing $ not followed by digit)
        if ch == '$' and i + 1 < n and not text[i + 1].isspace() and text[i + 1] != '$':
            j = i + 1
            end = -1
            while j < n:
                cj = text[j]
                if cj == '\\':
                    j += 2
                    continue
                if cj == '\n' and j + 1 < n and text[j + 1] == '\n':
                    break
                if cj == '\r' and j + 3 < n and text[j + 1] == '\n' and text[j + 2] == '\r' and text[j + 3] == '\n':
                    break
                if cj == '$':
                    if j > i + 1 and not text[j - 1].isspace():
                        if j + 1 >= n or not text[j + 1].isdigit():
                            end = j
                            break
                    break
                j += 1
            if end != -1:
                tex = text[i + 1:end]
                if 'REVIEWFENCE' not in tex:
                    tok = MATH.register(tex, display=False)
                    out.append(tok)
                    i = end + 1
                    continue

        out.append(ch)
        i += 1
    return ''.join(out)


# ------------------------------------------------------------------ markdown helpers

def escape_prose(ln):
    """Escape bare < and & outside inline code (math is already tokenized); protect inline ____ blanks."""
    is_hr = bool(re.match(r'^\s*_{3,}\s*$', ln))
    parts = INLINE_CODE_RE.split(ln)
    for i in range(0, len(parts), 2):
        parts[i] = ENTITY_RE.sub(lambda mm: '\x00' + mm.group(1), parts[i])
        parts[i] = parts[i].replace('&', '&amp;').replace('<', '&lt;').replace('\x00', '&')
        if not is_hr:
            parts[i] = re.sub(r'_{3,}', FILL_BLANK_TOKEN, parts[i])
    return ''.join(parts)


def _dedent(line, n):
    k = 0
    while k < n and k < len(line) and line[k] == ' ':
        k += 1
    return line[k:]


def closes(m, fence):
    return bool(m) and m.group(2)[0] == fence[0] and len(m.group(2)) >= fence[1] and not m.group(3).strip()


def lift_fences(lines):
    """Extract fenced code blocks into placeholders before math protection."""
    out, blocks, cols = [], [], []
    i, n = 0, len(lines)
    while i < n:
        ln = lines[i]
        m = FENCE_RE.match(ln)
        if m:
            ind = len(m.group(1))
            while cols and ind < cols[-1]:
                cols.pop()
            j = i + 1
            while j < n and not closes(FENCE_RE.match(lines[j]), (m.group(2)[0], len(m.group(2)))):
                j += 1
            info = m.group(3).strip().split(' ')[0] if m.group(3).strip() else ''
            lang = re.sub(r'[^\w+-]', '', info)
            blocks.append((lang, '\n'.join(_dedent(c, ind) for c in lines[i + 1:j])))
            if out and out[-1].strip():
                out.append('')
            out.append(' ' * ind + FENCE_TOKEN % (len(blocks) - 1))
            out.append('')
            i = j + 1
            continue
        out.append(ln)
        i += 1
    return out, blocks


def prep(lines):
    """Lift code fences -> protect math (supports multi-line $$...$$) -> re-indent lists -> escape < &."""
    raw_lines, blocks = lift_fences(lines)
    protected_text = protect_math('\n'.join(raw_lines))
    plines = protected_text.split('\n')

    # Ensure standalone display math tokens get surrounding blank lines so Markdown emits <p>REVIEWMATHnEND</p>.
    spaced = []
    for ln in plines:
        sm = re.match(r'^(\s*)(REVIEWMATH(\d+)END)\s*$', ln)
        if sm and MATH.is_display(int(sm.group(3))):
            if spaced and spaced[-1].strip():
                spaced.append('')
            spaced.append(ln)
            spaced.append('')
        else:
            spaced.append(ln)

    out, cols = [], []
    for ln in spaced:
        if not ln.strip():
            out.append('')
            continue
        ind = len(ln) - len(ln.lstrip(' '))
        lm = LI_RE.match(ln)
        prev = out[-1] if out else ''
        if lm and prev.strip() and not re.match(r'^\s*(?:[-*+]|\d{1,3}[.)])\s', prev) and not prev.lstrip().startswith(('|', '>', '#')):
            out.append('')
        if lm:
            mi = len(lm.group(1))
            while cols and mi < cols[-1]:
                cols.pop()
            rest = ln[mi + len(lm.group(2)):]
            mc = mi + len(lm.group(2)) + (len(rest) - len(rest.lstrip(' ')))
            cols.append(mc)
            ln = ln[mi:]
            out.append(' ' * (4 * (len(cols) - 1)) + escape_prose(ln))
        else:
            if cols and ind < cols[0]:
                cols = []
            elif cols:
                while len(cols) > 1 and ind < cols[-1]:
                    cols.pop()
            out.append(' ' * (4 * len(cols) if cols else ind) + escape_prose(ln.lstrip(' ')))
    return out, blocks


def shift_headings(lines, by=1):
    out = []
    for ln in lines:
        hm = re.match(r'^(\s*)(#{1,6})\s+(.*)$', ln)
        if hm:
            clean, _ = bp.strip_heading_id(hm.group(3))
            out.append(f'{hm.group(1)}{"#" * min(6, len(hm.group(2)) + by)} {clean}')
        else:
            out.append(ln)
    return out


def md_html(lines, shift_by=1):
    if not lines:
        return ''
    lines, blocks = prep(lines)
    if shift_by:
        lines = shift_headings(lines, shift_by)
    text = '\n'.join(lines).strip('\n')
    if not text.strip():
        return ''
    html_text = markdown.markdown(text, extensions=['tables', 'sane_lists'])
    for k, (lang, code) in enumerate(blocks):
        cls_attr = f' class="language-{lang}"' if lang else ''
        block = f'<div class="pre"><pre><code{cls_attr}>{H.escape(code)}\n</code></pre></div>'
        html_text = re.sub(r'(?:<p>\s*)?' + (FENCE_TOKEN % k) + r'(?:\s*</p>)?', lambda mm, b=block: b, html_text)
    return html_text


def inline_html(text):
    if not text:
        return ''
    protected = protect_math(text)
    escaped = escape_prose(protected)
    return re.sub(r'^<p>|</p>\n?$', '', markdown.markdown(escaped, extensions=[])).strip()


def inline_title_html(text):
    clean, _ = bp.strip_heading_id(text)
    protected = protect_math(clean)
    escaped = escape_prose(protected)
    return re.sub(r'`([^`]+)`', r'<code>\1</code>', escaped)


# ------------------------------------------------------------------ HTML post-processing

CITE_RULES = [
    ('slide', re.compile(r'【课件原文[^】]*】')),
    ('book', re.compile(r'【教材原文[^】]*】')),
    ('exam', re.compile(r'【真题[^】]*】')),
    ('course', re.compile(r'【课程说明[^】]*】')),
    ('infer', re.compile(r'【(?:助教|助教推断)[^】]*】')),
]
CITE_BRACKET = re.compile(r'\[(\d+-\d+[^\]\n<]{0,24}?\s+p\.\d+[^\]\n<]*)\]')
CITE_ANY = re.compile(r'【[^】\n]{1,80}】')


def add_cites(html_text):
    def repl(mm):
        tok = mm.group(0)
        for cls, rx in CITE_RULES:
            if rx.match(tok):
                return f'<mark class="cite cite-{cls}">{tok}</mark>'
        return f'<mark class="cite cite-note">{tok}</mark>'

    parts = re.split(r'(<pre>.*?</pre>|<code>.*?</code>)', html_text, flags=re.S)
    for i in range(0, len(parts), 2):
        s = CITE_BRACKET.sub(lambda mm: f'<mark class="cite cite-slide">{mm.group(1)}</mark>', parts[i])
        parts[i] = CITE_ANY.sub(repl, s)
    return ''.join(parts)


def css_str(s):
    return s.replace('\\', '\\\\').replace("'", "\\'").replace('\n', ' ')


def wrap_tables(html_text):
    idx_counter = [0]

    def repl(mm):
        idx_counter[0] += 1
        table = mm.group(0)
        head = re.search(r'<thead>(.*?)</thead>', table, flags=re.S)
        ths = re.findall(r'<th[^>]*>(.*?)</th>', head.group(1) if head else table, flags=re.S)
        labels = []
        for i, t in enumerate(ths[:8]):
            plain = H.unescape(re.sub(r'<[^>]+>', '', t)).strip()
            plain = MATH.substitute_plain(plain)
            labels.append(f"--l{i + 1}:'{css_str(plain)}';")
        style = ' '.join(labels)
        kind = 'sl' if 0 < len(ths) <= 4 else 'wide'
        inner = table[len('<table>'):-len('</table>')] if table.startswith('<table>') else table
        return f'<div class="tbl {kind}" tabindex="0" role="region" aria-label="数据表 {idx_counter[0]}"><table style="{style}">{inner}</table></div>'

    return re.sub(r'<table>.*?</table>', repl, html_text, flags=re.S)


MD_LINK_RE = re.compile(r'<a href="([^"#]+\.md)(?:#([^"]+))?">([^<]*)</a>')
LOCAL_HASH_RE = re.compile(r'<a href="#(sec-[A-Za-z0-9_-]+)">([^<]*)</a>')
WEB_LINK_RE = re.compile(r'<a href="https?://[^"]+">')


def fix_links(html_text, current_note_id=None):
    def repl_md(mm):
        fname, frag, text = mm.group(1), mm.group(2) or '', mm.group(3)
        nid = FILE_TO_ID.get(fname)
        if not nid:
            return mm.group(0)
        _, card = resolve(fname, frag) if frag else (nid, 0)
        view = 'cheat' if nid == '07' else ('wrong' if nid == '05' else 'notes')
        if view == 'notes':
            c_param = f'&amp;c={card}' if card is not None else ''
            return f'<a class="jump" href="#v=notes&amp;n={nid}{c_param}">{text}</a>'
        return f'<a class="jump" href="#v={view}">{text}</a>'

    def repl_hash(mm):
        frag, text = mm.group(1), mm.group(2)
        if current_note_id:
            fname = next((f for i, f, _, _, _ in NOTE_FILES if i == current_note_id), None)
            if fname:
                _, card = resolve(fname, frag)
                if card is not None:
                    return f'<a class="jump" href="#v=notes&amp;n={current_note_id}&amp;c={card}">{text}</a>'
        return mm.group(0)

    html_text = MD_LINK_RE.sub(repl_md, html_text)
    html_text = LOCAL_HASH_RE.sub(repl_hash, html_text)
    return WEB_LINK_RE.sub(lambda mm: mm.group(0)[:-1] + ' target="_blank" rel="noopener noreferrer">', html_text)


def wrap_foldable_steps(html_text, kind):
    """Wrap worked solution/proof paragraphs in native <details> (Ctrl+F searchable) for mod/topic notes."""
    if kind not in ('mod', 'topic'):
        return html_text
    # Wrap paragraphs starting with <strong>解</strong>： or <strong>证明</strong>： or <strong>推导</strong>：
    # along with an immediately following math-block / list if present.
    rx = re.compile(
        r'(<p><strong>(解|证明|推导步骤|解答)</strong>[：:].*?</p>(?:\s*(?:<p>REVIEWMATH\d+END</p>|<ol>.*?</ol>|<ul>.*?</ul>))*)',
        flags=re.S
    )
    def repl(mm):
        label = '查看推导/证明' if mm.group(2) in ('证明', '推导步骤') else '查看详细解答步骤'
        return f'<details class="fold-step"><summary>{label}</summary><div class="fold-body">{mm.group(1)}</div></details>'

    return rx.sub(repl, html_text)


def close_spans(html_text):
    out = []
    depth = 0
    for tok in re.split(r'(</p>|</li>|<span class="(?:takeaway|oneline)">)', html_text):
        if tok.startswith('<span class="takeaway"') or tok.startswith('<span class="oneline"'):
            depth += 1
            out.append(tok)
        elif tok in ('</p>', '</li>') and depth:
            out.append('</span>' + tok)
            depth -= 1
        else:
            out.append(tok)
    return ''.join(out)


def post(html_text, current_note_id=None, kind='mod'):
    html_text = fix_links(html_text, current_note_id)
    html_text = add_cites(html_text)
    html_text = wrap_tables(html_text)
    html_text = re.sub(r'(<p>|<li>)<strong>一句话带走</strong>[：:]', r'\1<span class="takeaway"><strong>一句话带走</strong>：', html_text)
    html_text = re.sub(r'(<p>|<li>)\s*<strong>(?:①\s*)?一句话</strong>[：:]', r'\1<span class="oneline"><strong>一句话</strong>：', html_text)
    html_text = close_spans(html_text)
    html_text = wrap_foldable_steps(html_text, kind)
    return html_text


# ------------------------------------------------------------------ cards & anchors

def parse_tree(md):
    lines = md.split('\n')
    heads, fence = [], None
    for i, ln in enumerate(lines):
        m = FENCE_RE.match(ln)
        if m:
            tok = (m.group(2)[0], len(m.group(2)))
            if fence is None:
                fence = tok
            elif tok[0] == fence[0] and tok[1] >= fence[1] and not m.group(3).strip():
                fence = None
            continue
        if fence:
            continue
        hm = HEAD_RE.match(ln)
        if hm:
            clean, eid = bp.strip_heading_id(hm.group(2))
            cands = ([eid] if eid else []) + bp.auto_anchor_ids(clean)
            heads.append((i, len(hm.group(1)), clean, eid, cands))

    root = {'level': 0, 'title': '', 'eid': None, 'cands': [], 'start': -1, 'children': []}
    stack = [root]
    for idx, level, title, eid, cands in heads:
        node = {'level': level, 'title': title, 'eid': eid, 'cands': cands, 'start': idx, 'children': []}
        while stack[-1]['level'] >= level:
            stack.pop()
        stack[-1]['children'].append(node)
        stack.append(node)

    def assign(node, end):
        kids = node['children']
        for k, ch in enumerate(kids):
            assign(ch, kids[k + 1]['start'] if k + 1 < len(kids) else end)
        first = kids[0]['start'] if kids else end
        node['body'] = lines[node['start'] + 1:first]
        node['size'] = sum(len(x) for x in node['body']) + len(node['title']) + sum(c['size'] for c in kids)
        node['hcount'] = (1 if node['level'] > 0 else 0) + sum(c['hcount'] for c in kids)

    assign(root, len(lines))
    return root


def flatten(node, acc):
    acc.append('#' * node['level'] + ' ' + node['title'] + (f' {{#{node["eid"]}}}' if node['eid'] else ''))
    acc.extend(node['body'])
    for c in node['children']:
        flatten(c, acc)


def nontrivial(body):
    return bool('\n'.join(l for l in body if l.strip() not in ('---', '')).strip())


ONE_RE = re.compile(r'^\s*(?:[-*+]\s+)?\*\*(?:①\s*)?(?:一句话|核心定义|定义|核心结论)\*\*[：:]')
TAKE_RE = re.compile(r'^\s*(?:>\s*)?\*\*一句话带走\*\*[：:]')


def cut(text, n=180):
    text = text.strip()
    if len(text) <= n:
        return text
    # Don't slice inside a $...$ formula
    sub = text[:n]
    if sub.count('$') % 2:
        nxt = text.find('$', n)
        if nxt != -1 and nxt - n < 80:
            sub = text[:nxt + 1]
    k = max(sub.rfind('。'), sub.rfind('；'), sub.rfind('！'), sub.rfind('？'))
    if k >= 36:
        sub = sub[:k + 1]
    sub = sub.rstrip('，、 ')
    if sub.count('**') % 2:
        sub += '**'
    return sub + '…'


def brief_lines(body):
    take = [l for l in body if TAKE_RE.match(l)]
    one = [l for l in body if ONE_RE.match(l)]
    if take or one:
        return (take[:1] + one[:2]) if take else one[:2]
    fence = False
    for l in body:
        if FENCE_RE.match(l):
            fence = not fence
            continue
        if fence or not l.strip() or l.lstrip().startswith(('|', '#', '---', '$$')):
            continue
        plain = l.strip().lstrip('> ').strip()
        if len(plain) >= 12:
            return [cut(l)]
    rows = [l for l in body if l.strip().startswith('|') and not re.match(r'^\|[\s:|-]+\|$', l.strip())]
    if len(rows) > 1:
        cells = [c.strip() for c in rows[1].strip().strip('|').split('|')]
        return [cut('核心速览：' + '；'.join(c for c in cells if c and c not in ('—', '-')))]
    return ['点击上方「详解版」查看本节完整内容与公式推导。']


QUIZ_KID_RE = re.compile(r'^(?:题|填空|选择|大题|计算|证明|综合)\s*\d+')


def make_cards(root, limit=MAX_CARD):
    cards = []

    def push(node, group, body, intro=False):
        cards.append(dict(
            title=node['title'],
            group=group,
            level=node['level'],
            lines=list(body),
            intro=intro,
            eid=node.get('eid'),
            cands=list(node.get('cands', [])),
            sub_cands=[],
        ))

    def collect_sub_cands(node, acc):
        for ch in node['children']:
            acc.extend(ch.get('cands', []))
            collect_sub_cands(ch, acc)

    def emit(node, group):
        for c in node['children']:
            quiz = len(c['children']) >= 3 and all(QUIZ_KID_RE.match(k['title']) for k in c['children'])
            if c['children'] and (c['size'] > limit or quiz):
                if nontrivial(c['body']):
                    push(dict(c, title=c['title'] + '（导读）'), c['title'], c['body'], intro=True)
                emit(c, c['title'])
            else:
                acc = []
                flatten(c, acc)
                sub_c = []
                collect_sub_cands(c, sub_c)
                cards.append(dict(
                    title=c['title'],
                    group=group,
                    level=c['level'],
                    lines=acc[1:],
                    intro=False,
                    eid=c.get('eid'),
                    cands=list(c.get('cands', [])),
                    sub_cands=sub_c,
                ))

    for t in root['children']:
        if nontrivial(t['body']):
            push(dict(t, title=t['title'] + '（导读）'), '', t['body'], intro=True)
        if t['children']:
            emit(t, t['title'])
        elif t['body']:
            push(t, '', t['body'], intro=False)
    return cards


def detect_widget(title, body_text):
    if 'prob-dist-lab' not in WIDGETS:
        return None
    hay = title + ' ' + body_text[:600]
    if any(k in hay for k in ('二项分布', 'B(n,p)', 'B(n, p)', 'n 重伯努利', '伯努利试验')):
        return 'binomial'
    if any(k in hay for k in ('假设检验', '拒绝域', '显著性水平', 't 分布', '卡方分布', '抽样分布', '置信区间')):
        return 'crit'
    if any(k in hay for k in ('正态分布', '标准正态', '\\Phi(', '高斯分布')):
        return 'normal'
    return None


def note_cards(fname, kind):
    path = os.path.join(NOTES, fname)
    if not os.path.isfile(path):
        return None, [], []
    md = open(path, encoding='utf-8').read()
    root = parse_tree(md)
    cards = make_cards(root, TOPIC_CARD if kind == 'topic' else MAX_CARD)
    return root, cards, []


def resolve(ref, frag):
    note_id = FILE_TO_ID.get(ref) or FILE_TO_ID.get(bp.NOTE_BY_NUM.get(ref))
    if note_id is None:
        return None, None
    cards = CARD_TITLES.get(note_id, [])
    if not frag:
        return note_id, 0 if cards else None
    fl = frag.lower()
    # 1. Exact explicit ID on card
    for i, c in enumerate(cards):
        if c.get('eid') and c['eid'] == frag:
            return note_id, i
    # 2. Exact candidate ID on card or nested subheading inside card
    for i, c in enumerate(cards):
        if frag in c.get('cands', []) or fl in [x.lower() for x in c.get('cands', [])]:
            return note_id, i
        if frag in c.get('sub_cands', []) or fl in [x.lower() for x in c.get('sub_cands', [])]:
            return note_id, i
    # 3. Title prefix / group match
    for i, c in enumerate(cards):
        if c['title'] == frag or c['title'].startswith(frag):
            return note_id, i
    for i, c in enumerate(cards):
        if c['group'] and (c['group'] == frag or c['group'].startswith(frag)):
            return note_id, i
    # 4. sec-x-y numeric loose match
    m = re.match(r'^sec-(\d+(?:-\d+)*)$', fl)
    if m:
        dotted = m.group(1).replace('-', '.')
        for i, c in enumerate(cards):
            if dotted in c.get('cands', []) or dotted in c.get('sub_cands', []):
                return note_id, i
            if re.match(r'^(?:§\s*)?' + re.escape(dotted) + r'(?:[.\s、:：]|$)', c['title']):
                return note_id, i
    return note_id, None


CARD_LEVEL = {1: 2, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6}


def build_note(note_id, fname, title, kind, parsed):
    root, cards, _ = parsed
    if root is None:
        return '', dict(id=note_id, file=fname, title=title, kind=kind, hcount=0, cards=[]), dict(cards=0, cites=0)
    out = []
    meta_cards = []
    cites = 0
    for i, c in enumerate(cards):
        full = post(md_html(c['lines']), current_note_id=note_id, kind=kind)
        cites += full.count('<mark class="cite')
        bl = post(md_html(brief_lines(c['lines'])), current_note_id=note_id, kind='brief')
        hl = CARD_LEVEL.get(c['level'], 3)
        title_html = inline_title_html(c['title'])
        widget = detect_widget(c['title'], '\n'.join(c['lines'])) if kind in ('mod', 'topic') else None
        w_attr = f' data-widget="{widget}"' if widget else ''
        attrs = ' '.join(f'{k}="{H.escape(str(v), quote=True)}"' for k, v in (
            ('data-note', note_id),
            ('data-i', i),
            ('data-title', c['title']),
            ('data-group', c['group']),
            ('data-level', c['level']),
        ))
        out.append(
            f'<template class="card-t" {attrs}{w_attr}>\n'
            f'<article class="card" id="c-{note_id}-{i}">'
            f'<h{hl} class="c-title">{title_html}</h{hl}>'
            f'<div class="c-brief">{bl}</div>'
            f'<div class="c-full">{full}</div>'
            f'</article>\n</template>'
        )
        plain_body = re.sub(r'\s+', ' ', ' '.join(c['lines']))[:600]
        meta_cards.append(dict(
            title=c['title'],
            group=c['group'],
            level=c['level'],
            intro=c['intro'],
            brief=bool(bl.strip()),
            secId=c.get('eid') or (c['cands'][0] if c.get('cands') else ''),
            cands=c.get('cands', []),
            widget=widget,
            snippet=plain_body,
        ))
    sl = next((x[4] for x in NOTE_FILES if x[0] == note_id), title)
    meta = dict(id=note_id, file=fname, title=title, shortLabel=sl, kind=kind, hcount=root['hcount'], cards=meta_cards)
    return '\n'.join(out), meta, dict(cards=len(cards), cites=cites)


# ------------------------------------------------------------------ 30-day plan parser

VIEW_WORDS = [
    ('精读笔记', 'notes'), ('互动精讲', 'interact'), ('刷题', 'practice'),
    ('错题本与闪卡', 'wrong'), ('错题本', 'wrong'), ('闪卡', 'wrong'),
    ('我的弱点', 'weak'), ('弱点', 'weak'), ('考纲地图', 'map'),
    ('速查表', 'cheat'), ('数据', 'data'),
]


def parse_plan():
    map_cfg = CONFIG.get('extra_notes', {}).get('map') or {}
    map_file = map_cfg.get('file') or '00_考纲地图与学习清单.md'
    path = os.path.join(NOTES, map_file)
    if not os.path.isfile(path):
        return []
    text = open(path, encoding='utf-8').read()
    # Match ##/### heading mentioning "学习清单", "冲刺清单", or "<N> 天" (not H1 title)
    m = re.search(r'(?m)^#{2,3}\s+.*(?:\d+\s*天|学习清单|复习清单|冲刺清单).*$', text)
    if not m:
        return []
    sub = text[m.end():]
    stop = re.search(r'(?m)^##\s+(?!#)', sub)
    if stop:
        sub = sub[:stop.start()]
    max_days = max(int(CONFIG.get('study_days') or 30), 365)
    plan, group = [], ''
    for ln in sub.splitlines():
        if ln.startswith('### '):
            group = ln[4:].strip()
            continue
        if not ln.strip().startswith('|'):
            continue
        if re.match(r'^\|[\s:|-]+\|$', ln.strip()):
            continue
        cells = [c.strip() for c in ln.strip().strip('|').split('|')]
        if len(cells) < 4:
            continue
        dm = re.search(r'(\d{1,3})', cells[0])
        if not dm or cells[0].lower() in ('day', '天', '天数'):
            continue
        day = int(dm.group(1))
        if not (1 <= day <= max_days):
            continue
        goal = cells[1] if len(cells) > 1 else ''
        time_est = cells[2] if len(cells) > 2 else ''
        read_sec = cells[3] if len(cells) > 3 else ''
        view_cell = cells[4] if len(cells) > 4 else ''
        pass_std = cells[5] if len(cells) > 5 else ''
        views = []
        for word, vid in VIEW_WORDS:
            if word in view_cell and vid not in views:
                views.append(vid)
        plan.append(dict(
            day=day,
            goal=inline_html(goal),
            goalPlain=goal,
            time=time_est,
            read=inline_html(read_sec),
            views=views or ['notes'],
            pass_=inline_html(pass_std),
            group=group,
        ))
    seen = set()
    uniq = []
    for p in sorted(plan, key=lambda x: x['day']):
        if p['day'] not in seen:
            seen.add(p['day'])
            uniq.append(p)
    return uniq


# ------------------------------------------------------------------ main

def subst_obj(obj):
    if isinstance(obj, str):
        return MATH.substitute_html(obj)
    if isinstance(obj, list):
        return [subst_obj(x) for x in obj]
    if isinstance(obj, dict):
        return {k: subst_obj(v) for k, v in obj.items()}
    return obj


def main():
    MATH.key_to_id.clear()
    MATH.items.clear()
    MATH.rendered.clear()
    CARD_TITLES.clear()

    # Pass 1: parse all notes into cards so cross-links & syllabus anchors know every card index.
    parsed = {}
    for note_id, fname, title, kind, short_lbl in NOTE_FILES:
        root, cards, dropped = note_cards(fname, kind)
        parsed[note_id] = (root, cards, dropped)
        CARD_TITLES[note_id] = cards

    # Pass 2: build card templates (still holding math tokens).
    templates, notes_meta, stats = [], [], {}
    for note_id, fname, title, kind, short_lbl in NOTE_FILES:
        tpl, meta, st = build_note(note_id, fname, title, kind, parsed[note_id])
        if tpl:
            templates.append(f'<!-- {fname} -->\n{tpl}')
        notes_meta.append(meta)
        stats[fname] = st

    # Syllabus
    nodes = bp.load_syllabus(required=False)
    kids = bp.children_of(nodes)
    syl = []
    for n in nodes:
        f, frag = bp.anchor_parts(n['anchor'])
        nid, ci = resolve(f, frag)
        syl.append(dict(
            id=n['id'],
            name=inline_html(n['name']),
            namePlain=n['name'],
            imp=n['imp'],
            ev=bp.ev_display(n['ev']),
            tpl=[t.strip() for t in re.split(r'[;,，\s]+', n['tpl']) if t.strip() and t.strip() != '-'],
            flag=n['flag'],
            note=nid,
            card=ci,
            depth=max(0, n['id'].count('.') - 1),
            mod=n['id'].split('.')[0],
            leaf=not kids[n['id']],
        ))

    # Questions (single source of truth: questions.json)
    qs = bp.load_questions()
    qout = []
    for q in qs:
        qout.append(dict(
            id=q['id'],
            set=q['set'],
            type=q['type'],
            score=q['score'],
            kp=q['kp'],
            anchor=q['anchor'],
            source=q['source'],
            verify=q.get('verify', ''),
            q=post(md_html(q['q'].split('\n')), kind='q'),
            options=[inline_html(o) for o in q.get('options', [])],
            answer=q.get('answer'),
            a=post(md_html(q['a'].split('\n')), kind='q'),
            rubric=[dict(point=inline_html(r['point']), score=r['score']) for r in q.get('rubric', [])],
            explain=post(md_html(q.get('explain', '').split('\n')), kind='q'),
            trap=post(md_html(q.get('trap', '').split('\n')), kind='q'),
            target=list(resolve(*bp.anchor_parts(q['anchor']))),
        ))

    # Interactive guided cards (notes/_build/interactive/*.txt)
    inters_raw = bp.load_interactive()
    inters = []
    for it in inters_raw:
        a_parts = [p for p in re.split(r'\n\s*\n', it['answer'].strip('\n')) if p.strip()]
        inters.append(dict(
            id=it['id'],
            module=it['module'],
            title=it['title'],
            kp=it['kp'],
            anchor=it['anchor'],
            source=it['source'],
            verify=it.get('verify', ''),
            scene=post(md_html(it['scene'].split('\n')), kind='inter'),
            prompt=post(md_html(it['prompt'].split('\n')), kind='inter'),
            answer=post(md_html(it['answer'].split('\n')), kind='inter'),
            steps=[post(md_html(p.split('\n')), kind='inter') for p in a_parts],
            warn=post(md_html(it['warn'].split('\n')), kind='inter') if it['warn'] else '',
            checks=[inline_html(x) for x in it.get('checks', [])],
            target=list(resolve(*bp.anchor_parts(it['anchor']))),
        ))

    plan = parse_plan()

    # Pass 3: ONE batch KaTeX -> MathML call for all unique formulas!
    MATH.flush()

    templates_html = MATH.substitute_html('\n'.join(templates))
    prefix = re.sub(r'[^a-zA-Z0-9_-]+', '-', str(CONFIG.get('storage_prefix') or 'exam-review')).strip('-') or 'exam-review'
    full_title = (f"{CONFIG['school']}《{CONFIG['course_name']}》" if CONFIG.get('school') else CONFIG['course_name']) + ' · 零基础互动学习'
    data = dict(
        config=dict(
            courseName=CONFIG['course_name'],
            shortBrand=CONFIG.get('short_brand') or CONFIG['course_name'],
            subBrand=CONFIG.get('sub_brand') or '零基础互动学',
            school=CONFIG.get('school') or '',
            storageKey=f'{prefix}-state-v1',
            themeKey=f'{prefix}-color-scheme',
            exportPrefix=CONFIG.get('export_prefix') or (CONFIG['course_name'] + '学习记录'),
            searchPlaceholder=CONFIG.get('search_placeholder') or '输入关键词搜索概念、题目或知识点…',
            studyDays=int(CONFIG.get('study_days') or 30),
            mathMode=MATH_MODE,
            codeMode=bool(CONFIG.get('code_mode', False)),
            widgets=WIDGETS,
            modules=bp.MODULES,
            topics=bp.TOPICS,
            mocks=bp.MOCKS,
            extraNotes=bp.EXTRA_NOTES,
            glossary=CONFIG.get('glossary') or [],
        ),
        meta=dict(
            title=full_title,
            generated=datetime.date.today().isoformat(),
            questions=len(qout),
            leaves=sum(1 for s in syl if s['leaf']),
            nodes=len(syl),
            formulas=len(MATH.items),
        ),
        views=[dict(id=v, label=l) for v, l in VIEWS],
        notes=notes_meta,
        syllabus=subst_obj(syl),
        questions=subst_obj(qout),
        interactive=subst_obj(inters),
        plan=subst_obj(plan),
        module_names=bp.BRANCH_NAMES,
        sets=[
            dict(
                id=s,
                label=bp.SET_LABELS[s],
                kind=('mock' if s in bp.MOCK_SET_IDS else ('topic' if s in {t['id'] for t in bp.TOPICS} else 'self')),
                n=sum(1 for q in qout if q['set'] == s),
                total=sum(q['score'] for q in qout if q['set'] == s),
            )
            for s in bp.VALID_SETS
        ],
    )

    html_dir = os.path.join(HERE, 'html')
    app = open(os.path.join(html_dir, 'app.html'), encoding='utf-8').read()
    css = open(os.path.join(html_dir, 'app.css'), encoding='utf-8').read()
    js_parts = [
        open(os.path.join(html_dir, f), encoding='utf-8').read()
        for f in sorted(os.listdir(html_dir))
        if re.match(r'app-\d+\.js$', f)
    ]
    custom_w = os.path.join(html_dir, 'custom-widgets.js')
    if os.path.isfile(custom_w):
        js_parts.insert(min(2, len(js_parts)), open(custom_w, encoding='utf-8').read())
    js = '\n'.join(js_parts)
    if '</script' in js.lower() or '</style' in css.lower():
        raise SystemExit('script / stylesheet must not contain a closing tag')

    payload = json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
    desc = CONFIG.get('description') or f"{full_title}：学习清单、考纲地图、专注卡片精读、互动精讲、刷题与模拟卷按点录分、错题闪卡与速查打印。零联网单文件。"
    reps = {
        '<!--APP_TITLE-->': H.escape(full_title, quote=True),
        '<!--APP_DESC-->': H.escape(desc, quote=True),
        '<!--APP_BRAND-->': H.escape(data['config']['shortBrand']),
        '<!--APP_SUBBRAND-->': H.escape(data['config']['subBrand']),
        '<!--APP_THEME_KEY-->': H.escape(data['config']['themeKey'], quote=True),
        '<!--APP_MATH_NOTE-->': '原生 MathML 渲染 · ' if MATH_MODE else '',
        '<!--APP_DATA-->': payload,
        '<!--APP_CARDS-->': templates_html,
        '<!--APP_CSS-->': css.strip(),
        '<!--APP_JS-->': f"(() => {{\n'use strict';\n{js.strip()}\n}})();",
        '<!--APP_WHEN-->': data['meta']['generated'],
    }
    for k, v in reps.items():
        if k not in app:
            raise SystemExit('missing marker ' + k + ' in html/app.html')
        app = app.replace(k, v)

    os.makedirs(NOTES, exist_ok=True)
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        f.write(app)

    total_cards = sum(s['cards'] for s in stats.values())
    kb = os.path.getsize(OUT) / 1024.0
    print(f'built {os.path.basename(OUT)} {kb:.1f} KB | cards {total_cards} | questions {len(qout)} | interactive {len(inters)} | plan {len(plan)} | math {len(MATH.items)} unique')


if __name__ == '__main__':
    main()
