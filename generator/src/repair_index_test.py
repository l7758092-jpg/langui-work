"""发布页被旧模板盖掉之后，重嵌必须把合并与会议标签补回，且不改工作数据。"""
import json, os, shutil, subprocess, sys, tempfile, unittest
from pathlib import Path

SRC = Path(__file__).resolve().parent
REPO = SRC.parent.parent
sys.path.insert(0, str(SRC))
import repair_index

PORTRAIT = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='
PROGRESS = '合成进展甲</script> <b>不是标签</b>'

def build_page(tasks, root):
    restore = root / 'restore' / 'src'
    restore.mkdir(parents=True)
    (root / 'build').mkdir()
    for name in ('app.js', 'app.html', 'build.py'):
        shutil.copyfile(SRC / name, restore / name)
    data_path = root / 'build' / 'data.json'
    data_path.write_text(json.dumps({
        'version': 'synthetic', 'tasks': tasks, 'social': [], 'platforms': [],
        'weeklyReports': [{'week': '2026-11-16', 'projects': [], 'note': PROGRESS}],
    }, ensure_ascii=False), encoding='utf-8')
    out = root / 'page.html'
    env = os.environ.copy()
    env.pop('LANGUI_PORTRAIT_URI_FILE', None)
    env.update({
        'LANGUI_ROOT': str(root),
        'LANGUI_DATA': str(data_path),
        'LANGUI_HTML': str(out),
        'LANGUI_PORTRAIT_URI': PORTRAIT,
    })
    proc = subprocess.run([sys.executable, str(restore / 'build.py')], env=env, capture_output=True, text=True)
    if proc.returncode:
        raise RuntimeError(proc.stdout + proc.stderr)
    return out

def task():
    return {
        'id': 20260143, 'title': '合成精达同日', 'month': '2026-11', 'hidden': False,
        'dateText': '12月1日下午', 'done': False, 'note': '归档说明', 'plan': '2026-12-01',
        'week': '2026-11-30', 'originalPlan': None, 'deadline': None, 'next': None,
        'monthNotes': [], 'stages': None, 'shoot': None, 'initial': None,
        'events': [
            {'seq': 1, 'day': '2026-12-01', 'text': '安排一条', 'done': False},
            {'seq': 2, 'day': '2026-12-01', 'text': '下午开始一条', 'done': False},
            {'seq': 3, 'day': '2026-12-01', 'text': PROGRESS, 'done': False},
        ],
        'history': [], 'urgent': False, 'src': 'synthetic', 'project': '合成项目',
        'category': None, 'requirements': None, 'handover': None,
    }

class RepairIndexTest(unittest.TestCase):
    def test_template_keeps_group_and_meeting_markers(self):
        text = (SRC / 'app.js').read_text(encoding='utf-8') + (SRC / 'app.html').read_text(encoding='utf-8')
        for snippet in repair_index.SNIPPETS:
            self.assertIn(snippet, text)

    def test_stale_page_is_repaired_without_touching_records(self):
        root = Path(tempfile.mkdtemp(prefix='lg-repair-'))
        self.addCleanup(shutil.rmtree, root, True)
        page = build_page([task()], root)
        original = page.read_text(encoding='utf-8')
        before, portrait = repair_index.extract(original)
        stale = original
        for snippet in repair_index.SNIPPETS:
            stale = stale.replace(snippet, 'REMOVED', 1)
        self.assertTrue(repair_index.is_stale(stale))
        page.write_text(stale, encoding='utf-8')
        self.assertTrue(repair_index.repair_file(str(page), str(SRC)))
        repaired = page.read_text(encoding='utf-8')
        self.assertFalse(repair_index.is_stale(repaired))
        after, portrait2 = repair_index.extract(repaired)
        self.assertEqual(repair_index._canonical(before), repair_index._canonical(after))
        self.assertEqual(portrait, portrait2)
        self.assertEqual(portrait2, PORTRAIT)
        kept = next(t for t in after['tasks'] if t['id'] == 20260143)
        self.assertEqual([e['text'] for e in kept['events']], ['安排一条', '下午开始一条', PROGRESS])
        self.assertIn('安排一条', repaired)
        again = repaired
        self.assertFalse(repair_index.repair_file(str(page), str(SRC)))
        self.assertEqual(page.read_text(encoding='utf-8'), again)

    def test_published_index_roundtrip_keeps_business_text(self):
        index = REPO / 'index.html'
        html = index.read_text(encoding='utf-8')
        before, portrait = repair_index.extract(html)
        rebuilt = repair_index.rebuild(html, str(SRC))
        after, portrait2 = repair_index.extract(rebuilt)
        self.assertEqual(repair_index._canonical(before), repair_index._canonical(after))
        self.assertEqual(portrait, portrait2)
        self.assertFalse(repair_index.is_stale(rebuilt))
        task_row = next(t for t in after['tasks'] if t.get('id') == 20260143)
        self.assertEqual(task_row.get('month'), '2026-11')
        dec1 = [e for e in task_row.get('events') or [] if e.get('day') == '2026-12-01']
        self.assertEqual(len(dec1), 3)
        self.assertEqual(dec1, [e for e in next(t for t in before['tasks'] if t.get('id') == 20260143).get('events') or [] if e.get('day') == '2026-12-01'])

if __name__ == '__main__':
    unittest.main()
