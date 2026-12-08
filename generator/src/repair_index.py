# 用本仓库的 generator 模板重嵌已发布的 index.html。
# 记进库发布读机器上的 restore/src，整页覆盖 GitHub Pages。那份模板若落后，
# 月度台账「同一任务同一天一行」和开会类「会议」标签会从页面上消失。
# 这里只换展示（app.html / app.js），工作数据与头像原样保留。
import argparse, json, os, shutil, subprocess, sys, tempfile

SNIPPETS = (
    'function groupLedgerEntries(list)',
    "e.row.id + '|' + ledgerDayToken(e)",
    "当天 ' + noteCount + ' 条进展",
    'function isMeetingTask(row)',
    '.planner-meeting{',
    '.ledger-progress-list{',
)

def is_stale(html):
    return any(s not in html for s in SNIPPETS)

def extract(html):
    marker = 'window.__LG_DATA__='
    i = html.find(marker)
    if i < 0:
        raise RuntimeError('页面里没有工作数据')
    j = html.find('</script>', i)
    if j < 0:
        raise RuntimeError('工作数据没有结束')
    raw = html[i + len(marker):j].strip()
    if raw.endswith(';'):
        raw = raw[:-1]
    raw = raw.replace('<\\/', '</')
    if raw == 'null':
        raise RuntimeError('页面里的工作数据是空的')
    data = json.loads(raw)
    key = "background-image:url('"
    k = html.find(key)
    if k < 0:
        raise RuntimeError('页面里没有头像')
    k += len(key)
    end = html.find("')", k)
    if end < 0:
        raise RuntimeError('头像地址没有结束')
    portrait = html[k:end]
    if not portrait.startswith('data:image/'):
        raise RuntimeError('头像不是内嵌图片')
    return data, portrait

def _canonical(data):
    return json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(',', ':'))

def _template_text(template_dir):
    parts = []
    for name in ('app.js', 'app.html'):
        path = os.path.join(template_dir, name)
        if not os.path.isfile(path):
            raise RuntimeError('模板缺少 ' + name)
        with open(path, encoding='utf-8') as f:
            parts.append(f.read())
    return '\n'.join(parts)

def rebuild(html, template_dir):
    """返回重嵌后的整页。数据与头像必须与输入一致，否则拒绝。"""
    template = _template_text(template_dir)
    missing = [s for s in SNIPPETS if s not in template]
    if missing:
        raise RuntimeError('仓库模板自己缺展示逻辑：' + '、'.join(missing))
    data, portrait = extract(html)
    tmp = tempfile.mkdtemp(prefix='lg-repair-')
    try:
        root = os.path.join(tmp, 'root')
        src = os.path.join(root, 'restore', 'src')
        os.makedirs(src)
        os.makedirs(os.path.join(root, 'build'))
        for name in ('app.js', 'app.html', 'build.py'):
            shutil.copyfile(os.path.join(template_dir, name), os.path.join(src, name))
        data_path = os.path.join(root, 'build', 'data.json')
        with open(data_path, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False)
        uri_path = os.path.join(tmp, 'portrait.txt')
        with open(uri_path, 'w', encoding='utf-8') as f:
            f.write(portrait)
        out = os.path.join(tmp, 'out.html')
        env = os.environ.copy()
        env.pop('LANGUI_PORTRAIT_URI', None)
        env.update({
            'LANGUI_ROOT': root,
            'LANGUI_DATA': data_path,
            'LANGUI_HTML': out,
            'LANGUI_PORTRAIT_URI_FILE': uri_path,
        })
        proc = subprocess.run(
            [sys.executable, os.path.join(src, 'build.py')],
            env=env, capture_output=True, text=True, timeout=180)
        if proc.returncode:
            raise RuntimeError('生成网页失败：' + (proc.stdout + proc.stderr)[-2000:])
        with open(out, encoding='utf-8') as f:
            new_html = f.read()
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    new_data, new_portrait = extract(new_html)
    if _canonical(new_data) != _canonical(data):
        raise RuntimeError('重嵌后工作数据与原文不一致，已停止')
    if new_portrait != portrait:
        raise RuntimeError('重嵌后头像与原文不一致，已停止')
    still = [s for s in SNIPPETS if s not in new_html]
    if still:
        raise RuntimeError('重嵌后的页面仍缺展示逻辑：' + '、'.join(still))
    return new_html

def repair_file(path, template_dir, force=False):
    with open(path, encoding='utf-8') as f:
        html = f.read()
    if not force and not is_stale(html):
        return False
    new_html = rebuild(html, template_dir)
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        f.write(new_html)
    os.replace(tmp, path)
    return True

def main(argv=None):
    parser = argparse.ArgumentParser(description='用 generator 模板重嵌 index.html，保留工作数据')
    parser.add_argument('--in-place', required=True, help='要检查或重嵌的 index.html')
    parser.add_argument('--if-stale', action='store_true', help='缺展示逻辑才重嵌')
    parser.add_argument('--force', action='store_true', help='即使逻辑还在也重嵌')
    parser.add_argument('--template', default=os.path.dirname(os.path.abspath(__file__)))
    args = parser.parse_args(argv)
    if args.force and args.if_stale:
        print('不要同时用 --force 和 --if-stale', file=sys.stderr)
        return 1
    try:
        changed = repair_file(args.in_place, args.template, force=args.force)
    except Exception as e:
        print(str(e), file=sys.stderr)
        return 1
    print('已按仓库模板重嵌页面' if changed else '展示逻辑还在')
    return 0

if __name__ == '__main__':
    sys.exit(main())
