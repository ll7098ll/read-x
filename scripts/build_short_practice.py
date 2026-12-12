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
POEM_NOTE = re.compile(r'^(읽기 메모|가상 독자 의견|해석 가):')


def spaced(text):
    """'그것:설명 카드'처럼 붙은 쌍점 뒤를 띄운다."""
    return re.sub(r'(?<=[가-힣]):(?=[가-힣])', ': ', text)


def student_answer(text):
    """교사에게 주는 채점 안내('…도 수용한다.')는 학생이 보는 예시 답에서 뺀다."""
    parts = re.split(r'(?<=[.?!])\s+', text.strip())
    kept = ' '.join(p for p in parts if '수용' not in p)
    if not kept:
        raise ValueError(f'학생에게 보일 답이 없습니다: {text}')
    return spaced(kept)


def build():
    selection = json.loads(SELECTION.read_text(encoding='utf-8'))
    wanted, dropped = selection['sets'], set(selection['droppedQuestions'])
    if len(set(wanted)) != len(wanted) or set(wanted) & set(selection['excludedAfterReading']):
        raise ValueError('고른 세트 목록에 중복이나 뺀 세트가 있습니다.')
    names, found = selection['studentSkillNames'], {}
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
            row = {'id': q['id'], 'prompt': q['prompt']}
            if q['kind'] == 'single_choice':
                row.update(options=[spaced(o if isinstance(o, str) else o['text']) for o in q['options']], answer=q['correctIndex'], why=q['explanation'])
            else:
                row['example'] = student_answer(q['expectedAnswer'])
            questions.append(row)
        blocks = [' '.join(s['text'] for s in p['sentences']) for p in item['paragraphs']]
        row = {'id': set_id, 'grade': item['grade'], 'track': item['track'], 'skill': names.get(item['skillName'], item['skillName']), 'title': item['title']}
        if item.get('poems'):
            # 시는 첫 줄이 제목이고, 한 문단이 한 행이다. 독자 의견이나 읽기 메모는 시와 떼어 보인다.
            notes = [bool(POEM_NOTE.match(b)) for b in blocks]
            cut = notes.index(True) if True in notes else len(blocks)
            row['poem'] = {'title': re.sub(r'^(시: |창작시 가 · )', '', blocks[0]), 'lines': blocks[1:cut]}
            blocks = blocks[cut:]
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
