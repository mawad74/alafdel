from pathlib import Path
import json, subprocess
import tinycss2
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[1]
results = []

def check(name, ok, detail=''):
    results.append({'check': name, 'ok': bool(ok), 'detail': detail})
    if not ok:
        raise AssertionError(f'{name} failed: {detail}')

# JavaScript syntax.
js_files = sorted(ROOT.rglob('*.js'))
for file in js_files:
    proc = subprocess.run(['node', '--check', str(file)], text=True, capture_output=True)
    check(f'javascript:{file.relative_to(ROOT)}', proc.returncode == 0, (proc.stderr or proc.stdout).strip()[:300])

# CSS parsing.
css_files = sorted(ROOT.rglob('*.css'))
for file in css_files:
    parsed = tinycss2.parse_stylesheet(file.read_text(encoding='utf-8'), skip_whitespace=True, skip_comments=True)
    errors = [rule.message for rule in parsed if rule.type == 'error']
    check(f'css:{file.relative_to(ROOT)}', not errors, '; '.join(errors[:3]))

# HTML identifiers and local asset references.
html_files = [
    ROOT/'index.html', ROOT/'privacy-policy.html', ROOT/'nexora/portal.html',
    ROOT/'nexora/dashboard.html', ROOT/'visitor-dashboard.html', ROOT/'nexora-portal.html'
]
for file in html_files:
    check(f'html-exists:{file.name}', file.exists(), 'required static route')
    if not file.exists():
        continue
    soup = BeautifulSoup(file.read_text(encoding='utf-8'), 'html.parser')
    ids = [node.get('id') for node in soup.find_all(id=True)]
    duplicates = sorted({value for value in ids if ids.count(value) > 1})
    check(f'html-unique-ids:{file.name}', not duplicates, ', '.join(duplicates[:8]))
    missing = []
    for tag, attr in [('script','src'), ('link','href'), ('img','src'), ('source','src'), ('iframe','src')]:
        for node in soup.find_all(tag):
            value = (node.get(attr) or '').strip()
            if not value or value.startswith(('http://','https://','data:','mailto:','tel:','javascript:','#')):
                continue
            clean = value.split('?', 1)[0].split('#', 1)[0]
            target = ROOT/clean.lstrip('/') if clean.startswith('/') else file.parent/clean
            if value == '/':
                target = ROOT/'index.html'
            if not target.exists():
                missing.append(value)
    check(f'html-local-assets:{file.name}', not missing, ', '.join(missing[:8]))

# NEXORA rules-v4 and competitor-intelligence release checks.
html = (ROOT/'nexora/dashboard.html').read_text(encoding='utf-8')
js = (ROOT/'nexora/assets/js/dashboard.js').read_text(encoding='utf-8')
engine = (ROOT/'nexora/assets/js/visitor-intelligence.js').read_text(encoding='utf-8')
verify_sql = (ROOT/'supabase/verify/NEXORA-COMPETITOR-INTELLIGENCE-VERIFY.sql').read_text(encoding='utf-8')
check('engine-load-order', html.index('visitor-intelligence.js') < html.index('dashboard.js'), '')
check('review-version', "AI_REVIEW_VERSION = 'rules-v4.0'" in js, '')
check('coverage-gate', 'assessment.dataAdequate' in js and 'risk: null, lead: null' in engine, '')
check('rules-engine-v4', "const VERSION = 'rules-v4.0'" in engine and 'contactIntentSessions' in engine and 'urgentCombination' in engine, '')
check('competitor-page', 'id="page-competitors"' in html and 'data-page-link="competitors"' in html, '')
check('competitor-functions', (ROOT/'supabase/functions/nexora-competitor-intelligence/index.ts').exists(), '')
check('competitor-config-jwt', 'verify_jwt = true' in (ROOT/'supabase/config.toml').read_text(encoding='utf-8'), '')
check('no-auto-block-in-engine', not any(token in engine for token in ['fetch(', '.from(', 'applyIpExclusion', 'blockVisitor']), '')
check('read-only-sql', not any(token in verify_sql.upper() for token in ['INSERT ', 'UPDATE ', 'DELETE ', 'ALTER ', 'DROP ', 'TRUNCATE ']), '')
check('no-data-dump-packaged', not (ROOT/'data.sql').exists() and not (ROOT/'schema.sql').exists(), '')

# Run deterministic unit and integration checks.
for test in ['tests/visitor-intelligence.test.js', 'tests/core-integrity.test.js', 'tests/click-quality-evidence.test.js', 'tests/competitor-intelligence.test.js']:
    proc = subprocess.run(['node', test], cwd=ROOT, text=True, capture_output=True)
    check(f'node-test:{test}', proc.returncode == 0, (proc.stdout + proc.stderr).strip())

report = {
    'build': '20270102-nexora-competitor-intelligence-v1-rules-v4.0',
    'checks_total': len(results),
    'checks_passed': sum(1 for item in results if item['ok']),
    'checks_failed': sum(1 for item in results if not item['ok']),
    'javascript_files': len(js_files),
    'css_files': len(css_files),
    'html_pages_checked': len([file for file in html_files if file.exists()]),
    'scope': 'local static-source checks only; Supabase live migration and Edge Function deployment verified separately',
    'details': results
}
(ROOT/'RELEASE-QA-REPORT.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
(ROOT/'RELEASE-QA-REPORT-AR.md').write_text(
    '# تقرير الفحص المحلي — NEXORA Competitor Intelligence / Rules v4.0\n\n'
    f"- إجمالي الفحوصات: **{report['checks_total']}**\n"
    f"- الناجح: **{report['checks_passed']}**\n"
    f"- الفاشل: **{report['checks_failed']}**\n"
    f"- ملفات JavaScript: **{report['javascript_files']}**\n"
    f"- ملفات CSS: **{report['css_files']}**\n"
    f"- صفحات HTML: **{report['html_pages_checked']}**\n\n"
    'شمل الفحص صياغة JavaScript، وتحليل CSS، ومعرّفات HTML، ومراجع الملفات المحلية، وترتيب تحميل محرك v4، واختبارات التقييم، ووحدة تحليل المنافسين، والتحقق من SQL للقراءة فقط وغياب ملف البيانات الحساسة. تم التحقق من Migration وEdge Function على Supabase بشكل منفصل؛ ولم يتم نشر واجهة Vercel في هذا التشغيل.\n',
    encoding='utf-8'
)
print(json.dumps({key: report[key] for key in ['checks_total','checks_passed','checks_failed','javascript_files','css_files','html_pages_checked']}, ensure_ascii=False, indent=2))
