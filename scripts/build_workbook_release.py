"""직전 교재 릴리스에 고친 원고를 옮겨 새 교재 ZIP을 만든다.

대부분의 묶음은 문제집을 만드는 원래 도구가 저장소에 없다. 그래서
- output/에 새로 만든 HTML이 있는 묶음은 prepare-workbooks.mjs로 다시 준비하고
- 나머지 묶음은 직전 릴리스의 HTML에서 원고와 달라진 글과 응답 유형 이름만 바꾼다.
- output/<묶음>/media-assets.json에서 그림 파일이 바뀐 자료 그림은 scripts/media_v2_assets.py로 다시 그려 바꿔 끼운다.

사용: python -X utf8 scripts/build_workbook_release.py --base <푼 릴리스 폴더> --since <직전 릴리스 때의 커밋> --out <새 ZIP>
"""
import argparse
import hashlib
import html
import json
import re
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REGISTRY = 'data/content_authoring/architecture_v2/authored_batches.json'
REBUILT = ('pilot-v2', 'expansion-v2-05', 'expansion-v2-06', 'expansion-v2-07', 'expansion-v2-10')
SKIP_FIELDS = {'contentHash', 'mediaHash', 'charCount', 'kind'}
KIND_NAMES = {'short_answer': '짧게 답하기'}
# 릴리스의 글이 --since 커밋의 원고보다 더 오래된 곳. (묶음, 세트 또는 문항 ID, 릴리스의 글, 지금 원고의 글)
OLDER_TEXT = []
SET_ID = r'PV2-G\d-[a-z]+-\d+-S\d-[A-Z]'
QUESTION = re.compile(r'<section class="question" data-question="([^"]+)">.*?</section>(?:\r?\n)?', re.S)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def changed_text(old, new, key=''):
    """두 원고에서 달라진 글을 (전, 후)로 모은다."""
    if isinstance(old, dict) and isinstance(new, dict):
        return [c for k in new if k in old for c in changed_text(old[k], new[k], k)]
    if isinstance(old, list) and isinstance(new, list) and len(old) == len(new):
        return [c for a, b in zip(old, new) for c in changed_text(a, b, key)]
    if old == new or key in SKIP_FIELDS:
        return []
    if not (isinstance(old, str) and isinstance(new, str)):
        raise ValueError(f'자동으로 옮길 수 없는 변경입니다: {key}')
    return [(old, new)]


def replace_in(text, old, new):
    count = 0
    for quote in (False, True):
        a, b = html.escape(old, quote=quote), html.escape(new, quote=quote)
        # 이미 바뀐 글 안에서 옛 글이 다시 걸리지 않게 새 글은 건너뛴다.
        if a in b:
            parts = text.split(b)
            count += sum(p.count(a) for p in parts)
            text = b.join(p.replace(a, b) for p in parts)
        else:
            count += text.count(a)
            text = text.replace(a, b)
        if a == html.escape(old, quote=True):
            break
    return text, count


def split_sets(text):
    """세트마다 나눈다. 글은 그 세트 안에서만 바꾼다."""
    return re.split(r'(?=<article class="set")', text)


def patch_batch(folder, batch, since):
    source = json.loads((ROOT / batch['source']).read_text(encoding='utf-8'))
    before = json.loads(subprocess.run(['git', 'show', f"{since}:{batch['source']}"], cwd=ROOT, capture_output=True, check=True).stdout.decode('utf-8'))
    old_sets = {s['id']: s for s in before['sets']}
    kinds = {q['id']: KIND_NAMES[q['kind']] for s in source['sets'] for q in s['questions'] if q['kind'] in KIND_NAMES}
    edits = {}
    for item in source['sets']:
        # 긴 글부터 바꿔야 문단 안의 문장이 먼저 바뀌어 문단을 못 찾는 일이 없다.
        pairs = changed_text(old_sets[item['id']], item) + [(a, b) for bid, sid, a, b in OLDER_TEXT if bid == batch['id'] and sid == item['id']]
        edits[item['id']] = sorted(set(pairs), key=lambda p: -len(p[0]))
    used, labels = {}, 0
    for path in sorted(folder.rglob('*.html')):
        raw = path.read_bytes().decode('utf-8')
        parts = split_sets(raw)
        for i, part in enumerate(parts):
            owner = next((sid for sid in re.findall(SET_ID, part) if sid in edits), None)
            for old, new in edits.get(owner, []):
                part, n = replace_in(part, old, new)
                used[(owner, old)] = used.get((owner, old), 0) + n

            def label(m):
                nonlocal labels
                name = kinds.get(m[2])
                if not name or m[1] == name:
                    return m[0]
                labels += 1
                return f'<div class="meta">{name} · {m[2]}'
            parts[i] = re.sub(r'<div class="meta">([^<·]{1,20}) · (PV2-[A-Za-z0-9-]+-Q\d+)(?=[<\s])', label, part)
        text = ''.join(parts)
        if text != raw:
            path.write_bytes(text.encode('utf-8'))
    return labels, used


def redraw_media(stage, batch, since):
    """그림 기록에서 파일이 바뀐 자료 그림을 다시 그려 교재의 그림 주소를 바꾼다."""
    record = f"output/{batch['id']}/media-assets.json"
    if not (ROOT / record).exists():
        return 0
    shown = subprocess.run(['git', 'show', f'{since}:{record}'], cwd=ROOT, capture_output=True)
    if shown.returncode:
        return 0
    old = {a['id']: a for a in json.loads(shown.stdout.decode('utf-8'))['assets']}
    new = json.loads((ROOT / record).read_text(encoding='utf-8'))['assets']
    swaps = {old[a['id']]['pngHash']: a for a in new if a['id'] in old and old[a['id']]['pngHash'] != a['pngHash']}
    if not swaps:
        return 0
    import sys
    sys.path.insert(0, str(ROOT / 'scripts'))
    import media_v2_assets
    panels = {p['id']: p for s in json.loads((ROOT / batch['source']).read_text(encoding='utf-8'))['sets'] for p in s.get('mediaPanels', [])}
    for asset in swaps.values():
        path = stage / 'assets' / f"{asset['pngHash']}.png"
        media_v2_assets.render_panel(panels[asset['id']], path)
        if digest(path.read_bytes()) != asset['pngHash']:
            raise ValueError(f"{asset['id']}: 다시 그린 그림이 그림 기록과 다릅니다.")
    for page in stage.rglob('*.html'):
        text = page.read_bytes().decode('utf-8')
        changed = text
        for before, asset in swaps.items():
            changed = re.sub(rf'height="\d+"(?=[^>]*{before}\.png)', f'height="{asset["height"]}"', changed)
            changed = changed.replace(f'{before}.png', f"{asset['pngHash']}.png")
        if changed != text:
            page.write_bytes(changed.encode('utf-8'))
    return len(swaps)


def articles(path, owners):
    """한 교재의 세트를 {세트 ID: (나눈 조각 번호, 세트 HTML, 뒤에 붙은 나머지)}로 돌려준다."""
    parts = split_sets(path.read_bytes().decode('utf-8'))
    found = {}
    for i, part in enumerate(parts[1:], 1):
        end = part.rindex('</article>') + len('</article>')
        owner = next(sid for sid in re.findall(SET_ID, part) if sid in owners)
        found[owner] = (i, part[:end], part[end:])
    return parts, found


def copy_of(article, kept, depth):
    """모음집에 싣는 사본: 일부 문항만 남기고 그림·음성 주소를 폴더 깊이에 맞춘다."""
    article = QUESTION.sub(lambda m: m[0] if m[1] in kept else '', article)
    return re.sub(r'(?:\.\./)+(?=assets/)', '../' * depth, article)


def sync_copies(base, stage, owners):
    """모음집에는 다른 묶음의 세트가 그대로 실려 있다. 고친 세트를 사본에도 옮긴다."""
    cache, changed = {}, 0

    def original(root, sid, name):
        for file in (name, '학생용_문제집.html'):
            path = root / owners[sid] / file
            if path.exists():
                if path not in cache:
                    cache[path] = articles(path, owners)[1]
                if sid in cache[path]:
                    return cache[path][sid][1]
        raise ValueError(f'{sid}: 원래 묶음에서 세트를 찾을 수 없습니다.')

    for path in sorted(stage.rglob('*.html')):
        rel = path.relative_to(stage)
        parts, found = articles(path, owners)
        touched = False
        for sid, (i, now, rest) in found.items():
            if owners[sid] == rel.parts[0]:
                continue
            before, after = original(base, sid, path.name), original(stage, sid, path.name)
            if before == after:
                continue
            kept, depth = {m[1] for m in QUESTION.finditer(now)}, len(rel.parts) - 1
            if copy_of(before, kept, depth) != now:
                raise ValueError(f'{rel} {sid}: 사본이 원래 세트와 달라 자동으로 옮길 수 없습니다.')
            parts[i] = copy_of(after, kept, depth) + rest
            changed, touched = changed + 1, True
        if touched:
            path.write_bytes(''.join(parts).encode('utf-8'))
    return changed


def rebuild(stage, batches, temp):
    """새로 만든 HTML이 있는 묶음을 앱이 쓰는 모양으로 준비한다."""
    fake, app = temp / 'root', temp / 'app'
    (fake / REGISTRY).parent.mkdir(parents=True)
    app.mkdir()
    (fake / REGISTRY).write_text(json.dumps({'batches': batches}, ensure_ascii=False), encoding='utf-8')
    for b in batches:
        shutil.copytree(ROOT / Path(b['source']).parent, fake / Path(b['source']).parent)
        shutil.copytree(ROOT / b['artifacts'], fake / b['artifacts'])
    script = "const {prepareWorkbooks}=await import(process.argv[1]);await prepareWorkbooks(process.argv[2],process.argv[3]);"
    subprocess.run(['node', '--input-type=module', '-e', script, (ROOT / 'webapp/scripts/prepare-workbooks.mjs').as_uri(), str(fake), str(app)], check=True)
    made = app / 'public/workbooks'
    for b in batches:
        old = {p.relative_to(stage / b['id']).as_posix() for p in (stage / b['id']).rglob('*.html')}
        new = {p.relative_to(made / b['id']).as_posix() for p in (made / b['id']).rglob('*.html')}
        if old != new:
            raise ValueError(f"{b['id']}: 교재 파일 목록이 달라졌습니다. 빠짐 {sorted(old - new)}, 늘어남 {sorted(new - old)}")
        shutil.rmtree(stage / b['id'])
    shutil.copytree(made, stage, dirs_exist_ok=True, ignore=shutil.ignore_patterns('index.json'))
    return {b['id']: b for b in json.loads((made / 'index.json').read_text(encoding='utf-8'))['batches']}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--base', type=Path, required=True)
    parser.add_argument('--since', required=True)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    batches = json.loads((ROOT / REGISTRY).read_text(encoding='utf-8'))['batches']
    with tempfile.TemporaryDirectory(prefix='readx-release-') as name:
        temp = Path(name)
        stage = temp / 'stage'
        shutil.copytree(args.base, stage)
        index = json.loads((stage / 'index.json').read_text(encoding='utf-8'))
        for path, value in index['integrity'].items():
            if digest((stage / path).read_bytes()) != value:
                raise ValueError(f'직전 릴리스 파일이 검증 목록과 다릅니다: {path}')
        fresh = rebuild(stage, [b for b in batches if b['id'] in REBUILT], temp)
        index['batches'] = [fresh.get(b['id'], b) for b in index['batches']]
        labels, missing, redrawn = 0, [], 0
        for b in batches:
            if b['id'] not in REBUILT:
                n, used = patch_batch(stage / b['id'], b, args.since)
                labels += n
                missing += [(b['id'], *k) for k, c in used.items() if not c]
                redrawn += redraw_media(stage, b, args.since)
        owners = {s['id']: b['id'] for b in batches for s in json.loads((ROOT / b['source']).read_text(encoding='utf-8'))['sets']}
        copies = sync_copies(args.base, stage, owners)
        pages = sorted(p for p in stage.rglob('*.html'))
        text = '\n'.join(p.read_bytes().decode('utf-8') for p in pages)
        linked = set(re.findall(r'assets/([a-f0-9]{64}\.(?:wav|png))', text))
        for asset in (stage / 'assets').iterdir():
            if asset.name not in linked:
                asset.unlink()
        have = {p.name for p in (stage / 'assets').iterdir()}
        if linked - have:
            raise ValueError(f'교재가 쓰는 파일이 없습니다: {sorted(linked - have)[:3]}')
        for player in stage.glob('listening-player-*.js'):
            if player.name not in text:
                player.unlink()
        files = sorted(p for p in stage.rglob('*') if p.is_file() and p.name != 'index.json')
        index.update(files=len(pages), audioFiles=sum(n.endswith('.wav') for n in have), imageFiles=sum(n.endswith('.png') for n in have),
                     integrity={p.relative_to(stage).as_posix(): digest(p.read_bytes()) for p in files})
        (stage / 'index.json').write_bytes((json.dumps(index, ensure_ascii=False, indent=2) + '\n').encode('utf-8'))
        with zipfile.ZipFile(args.out, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
            for p in [*files, stage / 'index.json']:
                info = zipfile.ZipInfo(p.relative_to(stage).as_posix(), (2026, 1, 1, 0, 0, 0))
                info.compress_type = zipfile.ZIP_DEFLATED
                info.external_attr = 0o644 << 16
                archive.writestr(info, p.read_bytes())
    print(f"묶음 {len(index['batches'])}, 교재 {index['files']}, 음성 {index['audioFiles']}, 그림 {index['imageFiles']}, 바꾼 유형 이름 {labels}, 고친 모음집 사본 {copies}, 다시 그린 그림 {redrawn}")
    print(f'교재에 나오지 않아 바꿀 곳이 없던 글 {len(missing)}개')
    for row in missing:
        print('  ', *[str(v)[:90] for v in row], sep=' | ')
    print(f'{args.out} {args.out.stat().st_size} bytes sha256 {digest(args.out.read_bytes())}')


if __name__ == '__main__':
    main()
