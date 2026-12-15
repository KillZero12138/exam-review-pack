#!/usr/bin/env python3
"""Scaffold a new course review pack workspace powered by exam-review-pack.

Example:
  python -I scripts/init_course.py --workspace ./my-course --course "线性代数" --brand "线代" --type math --days 14
  python -I scripts/init_course.py --workspace ./stats --course "应用统计" --brand "统计" --type math --widgets prob-dist-lab
  python -I scripts/init_course.py --workspace ./os --course "操作系统原理" --brand "OS" --type cs --days 21
"""
import argparse
import json
import os
import re
import shutil
import sys

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8')


def slugify_prefix(text):
    ascii_only = re.sub(r'[^a-zA-Z0-9]+', '-', text.lower()).strip('-')
    if ascii_only:
        return ascii_only[:32]
    # Deterministic short hash for non-ASCII course names (prevents localStorage key collisions)
    h = 0
    for ch in text:
        h = (h * 131 + ord(ch)) & 0xFFFFFFFF
    return f'course-{h:08x}'


def safe_filename(text):
    return re.sub(r'[\\/:*?"<>|\s]+', '_', text.strip()).strip('_') or 'course'


def parse_list(raw):
    if not raw:
        return []
    return [x.strip() for x in re.split(r'[,，;；]+', raw) if x.strip()]


def build_config(args):
    ctype = args.type
    math_mode = ctype == 'math'
    code_mode = ctype == 'cs'
    widgets = parse_list(args.widgets)

    mod_names = parse_list(args.modules) or ['核心基础', '方法与计算', '进阶应用']
    modules = []
    for i, name in enumerate(mod_names, 1):
        nid = f'{i:02d}'
        clean = safe_filename(name)
        modules.append({
            'id': f'M{i}',
            'note_id': nid,
            'file': f'{nid}_{clean}.md',
            'title': f'模块{i} {name}',
            'short': name,
            'label': f'模块{i}自测',
        })

    topic_names = parse_list(args.topics) or ['综合大题', '易错辨析']
    topics = []
    for i, name in enumerate(topic_names, 1):
        suffix = chr(ord('a') + i - 1) if i <= 26 else str(i)
        nid = f'06{suffix}'
        clean = safe_filename(name)
        topics.append({
            'id': f'T{i}',
            'note_id': nid,
            'file': f'06_专题攻坚_{clean}.md',
            'title': f'专题攻坚 {name}',
            'short': name,
            'label': f'专题·{name}',
        })

    mocks = [
        {'id': 'MOCK1', 'label': '全真模拟卷一', 'total_score': 100},
        {'id': 'MOCK2', 'label': '全真模拟卷二', 'total_score': 100},
    ]

    school_prefix = f'{args.school}《{args.course}》' if args.school else f'《{args.course}》'
    desc = (
        f'{school_prefix}零基础离线互动学习应用：{args.days} 天学习清单、考纲地图、专注卡片精读、'
        + ('原生 MathML 公式、' if math_mode else '')
        + ('代码逐行拆解、' if code_mode else '')
        + '互动精讲、刷题与模拟卷按点录分、错题闪卡、弱点统计与速查打印。零联网单文件。'
    )

    search_ph = (
        '例如：定义、定理、核心公式、例题…'
        if math_mode
        else ('例如：函数、机制、流程图、代码陷阱…' if code_mode else '例如：核心概念、对比表、案例、考点…')
    )

    return {
        'course_name': args.course,
        'short_brand': args.brand or args.course[:6],
        'sub_brand': '零基础互动学',
        'school': args.school or '',
        'description': desc,
        'storage_prefix': slugify_prefix(f'{args.school}-{args.course}' if args.school else args.course),
        'export_prefix': f'{safe_filename(args.course)}学习记录',
        'output_html': f'{safe_filename(args.course)}_互动学习.html',
        'math_mode': math_mode,
        'code_mode': code_mode,
        'study_days': args.days,
        'search_placeholder': search_ph,
        'widgets': widgets,
        'modules': modules,
        'topics': topics,
        'mocks': mocks,
        'extra_notes': {
            'map': {'id': '00', 'file': f'00_考纲地图与{args.days}天清单.md', 'title': f'考纲地图与 {args.days} 天清单'},
            'wrong': {'id': '05', 'file': '05_错题本.md', 'title': '错题本模板与说明'},
            'cheat': {'id': '07', 'file': '07_考前终极速查表.md', 'title': '考前终极速查表'},
            'mock': {'id': '08', 'file': '08_全真模拟卷.md', 'title': '全真模拟卷'},
        },
        'glossary': [],
    }


def copy_file(src, dst, force):
    if os.path.exists(dst) and not force:
        print(f'  keep existing: {dst}')
        return
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    shutil.copy2(src, dst)
    print(f'  copied: {dst}')


def main():
    parser = argparse.ArgumentParser(description='Initialize an exam-review-pack workspace.')
    parser.add_argument('--workspace', required=True, help='Target course directory')
    parser.add_argument('--course', required=True, help='Course full name')
    parser.add_argument('--brand', default='', help='Short top-bar brand name')
    parser.add_argument('--type', choices=['math', 'cs', 'general'], default='general', help='Course profile')
    parser.add_argument('--school', default='', help='Optional university/institution name')
    parser.add_argument('--days', type=int, default=30, help='Study plan duration in days (default: 30)')
    parser.add_argument('--modules', default='', help='Comma-separated module short names')
    parser.add_argument('--topics', default='', help='Comma-separated topic short names')
    parser.add_argument('--widgets', default='', help='Comma-separated optional widget packs (e.g. prob-dist-lab)')
    parser.add_argument('--force', action='store_true', help='Overwrite existing scaffold files')
    args = parser.parse_args()

    if args.days < 1 or args.days > 365:
        raise SystemExit('--days must be between 1 and 365')

    skill_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    ws = os.path.abspath(args.workspace)
    build_dir = os.path.join(ws, 'notes', '_build')
    html_dir = os.path.join(build_dir, 'html')
    qa_dir = os.path.join(ws, '_work', 'qa_browser')

    for sub in ('src', 'questions', 'interactive'):
        os.makedirs(os.path.join(build_dir, sub), exist_ok=True)
    os.makedirs(os.path.join(ws, '_work'), exist_ok=True)

    print(f'Initializing exam-review-pack in: {ws}')
    cfg = build_config(args)
    cfg_path = os.path.join(build_dir, 'course.json')
    if os.path.exists(cfg_path) and not args.force:
        print(f'  keep existing: {cfg_path}')
    else:
        with open(cfg_path, 'w', encoding='utf-8', newline='\n') as f:
            json.dump(cfg, f, ensure_ascii=False, indent=2)
            f.write('\n')
        print(f'  wrote: {cfg_path}')

    copy_file(os.path.join(skill_dir, 'scripts', 'build.py'), os.path.join(build_dir, 'build.py'), args.force)
    copy_file(os.path.join(skill_dir, 'scripts', 'htmlbuild.py'), os.path.join(build_dir, 'htmlbuild.py'), args.force)

    src_html = os.path.join(skill_dir, 'assets', 'html')
    for fn in sorted(os.listdir(src_html)):
        copy_file(os.path.join(src_html, fn), os.path.join(html_dir, fn), args.force)

    if cfg['math_mode']:
        math_dir = os.path.join(build_dir, 'mathml_tool')
        copy_file(os.path.join(skill_dir, 'scripts', 'render_math.mjs'), os.path.join(math_dir, 'render_math.mjs'), args.force)
        copy_file(os.path.join(skill_dir, 'scripts', 'package.json'), os.path.join(math_dir, 'package.json'), args.force)

    copy_file(os.path.join(skill_dir, 'scripts', 'run_qa.mjs'), os.path.join(qa_dir, 'run_qa.mjs'), args.force)

    print('\nNext steps:')
    if cfg['math_mode']:
        print(f'  1. Install offline KaTeX:  npm --prefix "{os.path.join(build_dir, "mathml_tool")}" install')
        step = 2
    else:
        step = 1
    print(f'  {step}. Edit {cfg_path} (modules, topics, glossary, mocks) if needed.')
    print(f'  {step + 1}. Author notes/_build/syllabus.txt, src/*.md, questions/*.txt, interactive/*.txt.')
    print(f'  {step + 2}. Build & check:')
    print(f'       python -I "{os.path.join(build_dir, "build.py")}" questions')
    print(f'       python -I "{os.path.join(build_dir, "build.py")}" md')
    print(f'       python -I "{os.path.join(build_dir, "build.py")}" html')
    print(f'       python -I "{os.path.join(build_dir, "build.py")}" check')
    print(f'  {step + 3}. Live headless browser QA:')
    print(f'       node "{os.path.join(qa_dir, "run_qa.mjs")}"')


if __name__ == '__main__':
    main()
