import importlib.util
import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('build_short_practice', ROOT / 'scripts/build_short_practice.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class ShortPracticeTests(unittest.TestCase):
    def test_app_data_matches_the_manuscripts(self):
        self.assertEqual(module.OUTPUT.read_text(encoding='utf-8'), module.build())

    def test_every_question_can_be_checked_by_the_student(self):
        data = json.loads(module.OUTPUT.read_text(encoding='utf-8'))
        for item in data['sets']:
            self.assertGreaterEqual(len(item['questions']), 3, item['id'])
            self.assertTrue(item['paragraphs'] or item['poem']['lines'], item['id'])
            if item.get('poem'):
                self.assertEqual(item['paragraphs'], [], item['id'])
                for line in item['poem']['lines']:
                    self.assertFalse(module.POEM_NOTE.match(line), (item['id'], line))
            for q in item['questions']:
                self.assertTrue(q.get('evidence'), q['id'])
                if 'options' in q:
                    self.assertTrue(all(isinstance(o, str) and o.strip() for o in q['options']), q['id'])
                    self.assertIn(q['answer'], range(len(q['options'])), q['id'])
                    self.assertTrue(q['why'], q['id'])
                else:
                    self.assertTrue(q['example'].strip(), q['id'])
                    self.assertNotIn('수용', q['example'], q['id'])
                    self.assertFalse(q['example'].startswith('예:'), q['id'])
                    for check in q.get('rubric', []):
                        self.assertTrue(check.strip(), q['id'])
                        self.assertNotIn('수용한다', check, q['id'])

    def test_p0_remediation_and_rich_exports(self):
        raw = module.OUTPUT.read_text(encoding='utf-8')
        data = json.loads(raw)
        sets = data['sets']
        self.assertEqual(len(sets), 109)
        self.assertNotIn('딛은', raw)
        poem_with_notes = [s for s in sets if s.get('poem') and s.get('notes')]
        self.assertGreaterEqual(len(poem_with_notes), 4)
        rubric_qs = [q for s in sets for q in s['questions'] if q.get('rubric')]
        self.assertGreaterEqual(len(rubric_qs), 100)
        for s in sets:
            for q in s['questions']:
                text = ' '.join(filter(None, [q['prompt'], q.get('example'), q.get('why')]))
                if s['grade'] <= 3:
                    self.assertNotIn('화자', text, q['id'])
                if s['grade'] <= 2:
                    self.assertNotIn('조사', text, q['id'])
        g4_neg = next(s for s in sets if s['id'] == 'PV2-G4-language-11-S4-A')
        self.assertEqual(g4_neg['skill'], '무엇을 안 했다는 뜻일까')


if __name__ == '__main__':
    unittest.main()
