"""시범(생각 소리 내기) 새 틀의 검사 규칙 5개가 실제로 잡아내는지 본다.

견본은 tests/fixtures/thinking_model_sample.json (계획 문서 4.2절의 시안, 교사 검수 전).
계획: docs/THINKING_PROCESS_REDESIGN_PLAN_2026-12-18.md
"""
import copy
import importlib.util
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('check_reading_lessons', ROOT / 'scripts/check_reading_lessons.py')
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)

SAMPLE = json.loads((ROOT / 'tests/fixtures/thinking_model_sample.json').read_text(encoding='utf-8'))
LESSONS = json.loads((ROOT / 'data/curriculum_2022/revisions/grade-5.json').read_text(encoding='utf-8'))
SOURCE = next(l for l in LESSONS if l['id'] == SAMPLE['lessonId'])
P = [p['id'] for p in SOURCE['layers']['supported']]
# 옛 틀(장 3개)의 시범. 원고를 새 틀로 다시 써도 옛 틀을 세는 길은 남아 있어야 한다.
LEGACY = [
    {'paragraph': P[0], 'quote': '이렇게 용질이 용매에 녹아 고르게 섞인 물질을 용액이라고 합니다.', 'kind': 'target',
     'thought': '‘용액’이라는 낱말이 처음 나오는 문장에 밑줄을 쳤어.'},
    {'paragraph': P[4], 'quote': '나 컵은 가 컵 두 개를 한 그릇에 부은 것과 같기 때문입니다.', 'kind': 'evidence',
     'thought': '5문단은 물과 설탕을 함께 늘린 경우야.'},
    {'paragraph': P[3], 'quote': '설탕의 양이 같아도 물의 양이 다르면 진하기가 달라집니다.', 'kind': 'link',
     'thought': '설탕은 같고 물만 다른 두 컵이 나오면 이 문장을 붙잡을 거야.'},
]


def lesson(change=None, grade=None):
    """견본 시범을 붙인 수업. change(model)로 한 군데를 망가뜨린다."""
    made = copy.deepcopy(SOURCE)
    made['model'] = copy.deepcopy(SAMPLE['model'])
    if grade:
        made['grade'] = grade
    if change:
        change(made['model'])
    return made


def findings(made, level='error'):
    out = []
    checker.check_model(made, out)
    return [msg for lv, _, msg in out if lv == level]


class ReadingModelRuleTests(unittest.TestCase):
    def assertRule(self, number, made):
        errors = findings(made)
        self.assertTrue(any(e.startswith(f'시범 규칙 {number}(') for e in errors), errors)

    def test_the_sample_passes_every_rule(self):
        self.assertEqual(findings(lesson()), [])

    def test_old_models_are_counted_but_never_fail(self):
        old = copy.deepcopy(SOURCE)
        old['model'] = copy.deepcopy(LEGACY)
        out = []
        checker.check_model(old, out)
        self.assertEqual([m for lv, _, m in out if lv == 'error'], [])
        self.assertIn(('frame', SOURCE['id'], 'legacy'), out)
        for number in (1, 2, 3):  # 질문 없음, 5문단 → 4문단, 돌아보는 말 없음
            self.assertTrue(any(lv == 'model' and m.startswith(f'시범 규칙 {number}(') for lv, _, m in out), number)

    def test_the_rewritten_lessons_pass_every_rule(self):
        files = [ROOT / f'data/curriculum_2022/{d}/grade-{g}.json' for d in ('revisions', 'additions') for g in range(1, 7)]
        rewritten = [l for f in files if f.exists() for l in json.loads(f.read_text(encoding='utf-8')) if isinstance(l['model'], dict)]
        self.assertEqual(len(rewritten), 294)  # 2026-12-18: 5학년 48편, 2026-12-19: 나머지 246편
        for made in rewritten:
            self.assertEqual(findings(made), [], made['id'])
            self.assertEqual(made.get('modelRevision', {}).get('state'), 'draft', made['id'])

    def test_rule_1_the_model_names_its_own_question(self):
        self.assertRule(1, lesson(lambda m: m.pop('question')))
        self.assertRule(1, lesson(lambda m: m.update(skill='추론')))
        # 같이 해보기(1·2번)의 계단은 둘 다 된다
        self.assertEqual(findings(lesson(lambda m: m.update(skill=SOURCE['questions'][1]['skill']))), [])
        for q in SOURCE['questions']:
            self.assertRule(1, lesson(lambda m, q=q: m.update(question=' ' + q['prompt'])))

    def test_rule_2_steps_follow_the_paragraph_order(self):
        def jump(m):
            m['steps'][0].update(paragraph=P[3], quote=SOURCE['layers']['supported'][3]['text'][:12])
        self.assertRule(2, lesson(jump))

        def judge_looks_back(m):
            m['steps'][1].update(paragraph=P[3], quote=SOURCE['layers']['supported'][3]['text'][:12])
        self.assertEqual(findings(lesson(judge_looks_back)), [])

    def test_rule_3_a_checking_step_closes_the_model(self):
        self.assertRule(3, lesson(lambda m: m['steps'][2].update(move='connect')))
        self.assertRule(3, lesson(lambda m: m['steps'][2].update(thought='소금물도 용액이야. 설탕물만 있는 게 아니야.')))
        # 원문을 따옴표로 견주면 통과한다
        self.assertEqual(findings(lesson(lambda m: m['steps'][2].update(thought='글에는 ‘용액의 한 종류’라고 되어 있어. 설탕물은 예 하나야.'))), [])

    def test_rule_4_the_model_does_not_solve_the_independent_questions(self):
        hint = SOURCE['questions'][2]['hints'][0]
        self.assertGreaterEqual(len(hint), 12)
        self.assertRule(4, lesson(lambda m: m['steps'][1].update(thought=hint)))
        # 스스로 질문의 근거 문단을 짚는 것은 막지 않고 사람이 볼 목록에 올린다
        independent = next(e for q in SOURCE['questions'][2:] for e in q['evidence'] if e != P[0])
        text = next(p['text'] for p in SOURCE['layers']['supported'] if p['id'] == independent)
        made = lesson(lambda m: m['steps'][2].update(paragraph=independent, quote=text[:12]))
        self.assertEqual(findings(made), [])
        self.assertTrue(any('3장' in m for m in findings(made, 'look')))

    def test_rule_5_each_step_stays_short(self):
        self.assertRule(5, lesson(lambda m: m['steps'][0].update(thought='가' * 121)))
        self.assertRule(5, lesson(lambda m: m['steps'][0].update(thought='봐. 찾아. 이어. 따져. 말해.')))
        self.assertRule(5, lesson(grade=1, change=lambda m: m.pop('slip')))

    def test_the_frame_itself_is_checked(self):
        cases = {
            '걸음(move) 오류': lambda m: m['steps'][0].update(move='look'),
            '본문 표시 없음': lambda m: [m['steps'][0].pop(k) for k in ('paragraph', 'quote', 'kind')],
            '인용이 해당 문단에 없음': lambda m: m['steps'][0].update(quote='글에 없는 말'),
            '표시 종류 오류': lambda m: m['steps'][0].update(kind='question'),
            '예상하기(predict) 꼴 오류': lambda m: m['steps'][0]['predict'].update(answer=2),
            '읽는 방법의 이름': lambda m: m['strategy'].update(when=' '),
            '5장(3~4장이어야 함)': lambda m: m['steps'].insert(1, dict(m['steps'][0])),
            '고치는 말 없음': lambda m: m['slip'].pop('fix'),
        }
        for expected, change in cases.items():
            errors = findings(lesson(change))
            self.assertTrue(any(expected in e for e in errors), (expected, errors))
        self.assertTrue(any('3학년부터' in e for e in findings(lesson(grade=2))))


if __name__ == '__main__':
    unittest.main()
