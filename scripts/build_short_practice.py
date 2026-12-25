"""고른 국어 원고를 앱의 '국어 짧은 연습' 자료로 바꾼다. --check는 커밋된 파일이 원고와 같은지 확인한다."""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SELECTION = ROOT / 'data/content_authoring/short_practice/selection.json'
REGISTRY = ROOT / 'data/content_authoring/architecture_v2/authored_batches.json'
OUTPUT = ROOT / 'webapp/src/data/shortPractice.json'
NEEDS_OTHER_MEDIA = ('graphs', 'mediaPanels', 'listening', 'reading', 'partnerCard')
POEM_NOTE = re.compile(r'^(?:읽기 메모|감상 메모|참고 메모|가상 독자 의견|독자\s*[가-하]|해석\s*[가-하])\s*:')


def spaced(text):
    """'그것:설명 카드'처럼 붙은 쌍점 뒤를 띄운다."""
    return re.sub(r'(?<=[가-힣]):(?=[가-힣])', ': ', text)


def student_answer(text):
    """교사에게 주는 채점 안내('…도 수용한다.')와 중복 '예:' 접두사를 빼고 줄바꿈을 보존한다."""
    kept_lines = []
    for raw_line in text.strip().splitlines():
        line = raw_line.strip()
        if not line:
            continue
        parts = re.split(r'(?<=[.?!])\s+', line)
        kept = ' '.join(p for p in parts if '수용' not in p).strip()
        if kept:
            kept_lines.append(spaced(kept))
    result = re.sub(r'^예:\s*', '', '\n'.join(kept_lines)).strip()
    if not result:
        raise ValueError(f'학생에게 보일 답이 없습니다: {text}')
    return result


def question_evidence(q):
    """원고의 본문 근거 인용문을 중복 없이 정리해 돌려준다."""
    seen, quotes = set(), []
    for ev in q.get('evidence', []):
        quote = spaced((ev.get('quote') or '').strip())
        if quote and quote not in seen:
            seen.add(quote)
            quotes.append(quote)
    return quotes


def question_rubric(q):
    """복합 서술형(기준 2개 이상)의 자기 점검 기준을 간결히 뽑아 돌려준다."""
    raw = q.get('rubric', [])
    if len(raw) < 2:
        return []
    checks = []
    for entry in raw:
        level2 = ((entry.get('levels') or {}).get('2') or '').strip()
        if not level2:
            continue
        parts = [p for p in re.split(r'(?<=[.?!])\s+', level2) if '수용' not in p]
        body = spaced(' '.join(parts).strip())
        if not body:
            continue
        criterion = spaced((entry.get('criterion') or '').strip())
        checks.append(f'{criterion}: {body}' if criterion and criterion != body else body)
    return checks


def split_poem_and_notes(item, blocks):
    """시 본문과 하단 읽기 메모·가상 독자 의견을 구조적으로 분리한다."""
    poem0 = item['poems'][0]
    heading_id = poem0.get('headingParagraphId')
    line_ids = set(poem0.get('lineParagraphIds', []))
    if line_ids:
        lines, notes = [], []
        for p, text in zip(item['paragraphs'], blocks):
            if p['id'] == heading_id:
                continue
            if p['id'] in line_ids and not POEM_NOTE.match(text):
                lines.append(text)
            else:
                notes.append(spaced(text))
        title = poem0.get('title') or re.sub(r'^(시: |창작시 가 · )', '', blocks[0])
        return {'title': title, 'lines': lines}, notes
    notes_mask = [bool(POEM_NOTE.match(b)) for b in blocks]
    cut = notes_mask.index(True) if True in notes_mask else len(blocks)
    title = re.sub(r'^(시: |창작시 가 · )', '', blocks[0])
    return {'title': title, 'lines': blocks[1:cut]}, [spaced(b) for b in blocks[cut:]]


def build():
    selection = json.loads(SELECTION.read_text(encoding='utf-8'))
    wanted, dropped = selection['sets'], set(selection['droppedQuestions'])
    if len(set(wanted)) != len(wanted) or set(wanted) & set(selection['excludedAfterReading']):
        raise ValueError('고른 세트 목록에 중복이나 뺀 세트가 있습니다.')
    names = selection['studentSkillNames']
    names_by_grade = selection.get('studentSkillNamesByGrade', {})
    found = {}
    for batch in json.loads(REGISTRY.read_text(encoding='utf-8'))['batches']:
        for item in json.loads((ROOT / batch['source']).read_text(encoding='utf-8'))['sets']:
            if item['id'] in wanted:
                found[item['id']] = item
    result, seen = [], set()
    for set_id in wanted:
        item = found[set_id]
        if item['track'] not in ('language', 'literature') or any(item.get(k) for k in NEEDS_OTHER_MEDIA):
            raise ValueError(f'{set_id}: 글만으로 할 수 있는 연습이 아닙니다.')
        questions = []
        for q in item['questions']:
            seen.add(q['id'])
            if q['id'] in dropped:
                continue
            row = {'id': q['id'], 'prompt': spaced(q['prompt'])}
            if q['kind'] == 'single_choice':
                row.update(
                    options=[spaced(o if isinstance(o, str) else o['text']) for o in q['options']],
                    answer=q['correctIndex'],
                    why=spaced(q['explanation']),
                )
            else:
                row['example'] = student_answer(q['expectedAnswer'])
                rubric = question_rubric(q)
                if rubric:
                    row['rubric'] = rubric
            evidence = question_evidence(q)
            if evidence:
                row['evidence'] = evidence
            questions.append(row)
        blocks = [' '.join(s['text'] for s in p['sentences']) for p in item['paragraphs']]
        grade_names = names_by_grade.get(str(item['grade']), {})
        skill = grade_names.get(item['skillName'], names.get(item['skillName'], item['skillName']))
        row = {'id': set_id, 'grade': item['grade'], 'track': item['track'], 'skill': skill, 'title': item['title']}
        notes = []
        if item.get('poems'):
            poem, notes = split_poem_and_notes(item, blocks)
            row['poem'] = poem
            blocks = []
        else:
            body = []
            for b in blocks:
                if POEM_NOTE.match(b):
                    notes.append(spaced(b))
                else:
                    body.append(b)
            blocks = body
        if notes:
            row['notes'] = notes
        result.append({**row, 'paragraphs': blocks, 'questions': questions})
    if dropped - seen:
        raise ValueError(f'뺄 문항을 찾을 수 없습니다: {sorted(dropped - seen)}')
    return json.dumps({'reviewStatus': selection['reviewStatus'], 'sets': result}, ensure_ascii=False, indent=1) + '\n'


if __name__ == '__main__':
    text = build()
    if '--check' in sys.argv:
        if OUTPUT.read_text(encoding='utf-8') != text:
            sys.exit('shortPractice.json이 원고와 다릅니다. python -X utf8 scripts/build_short_practice.py를 실행하세요.')
    else:
        OUTPUT.write_text(text, encoding='utf-8', newline='\n')
    print(f"short practice: {len(json.loads(text)['sets'])} sets")
