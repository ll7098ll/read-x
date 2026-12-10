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
        for item in json.loads(module.OUTPUT.read_text(encoding='utf-8'))['sets']:
            self.assertGreaterEqual(len(item['questions']), 2, item['id'])
            self.assertTrue(item['paragraphs'] or item['poem']['lines'], item['id'])
            for q in item['questions']:
                if 'options' in q:
                    self.assertTrue(all(isinstance(o, str) and o.strip() for o in q['options']), q['id'])
                    self.assertIn(q['answer'], range(len(q['options'])), q['id'])
                    self.assertTrue(q['why'], q['id'])
                else:
                    self.assertTrue(q['example'].strip(), q['id'])
                    self.assertNotIn('수용', q['example'], q['id'])


if __name__ == '__main__':
    unittest.main()
