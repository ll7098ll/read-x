import {readFileSync, statSync} from 'node:fs';
import {isAbsolute} from 'node:path';
import {formDigest, validateExamForm} from '../server/exam-catalog.mjs';
import {assertPlainFile,privateRuntimePath} from '../server/maintenance-lock.mjs';

try {
  const [path] = process.argv.slice(2);
  if (!path || !isAbsolute(path) || !path.toLowerCase().endsWith('.exam-form.json')) {
    throw Error('비공개 .exam-form.json 파일의 절대 경로가 필요합니다.');
  }
  const file = privateRuntimePath(path);
  assertPlainFile(file);
  if (statSync(file).size > 8 * 1024 * 1024) throw Error('시험지 파일 크기를 확인해 주세요.');
  const form = validateExamForm(JSON.parse(readFileSync(file,'utf8')));
  console.log(JSON.stringify({id:form.id, grade:form.grade, version:form.version, sha256:formDigest(form)},null,2));
} catch (error) {
  console.error('시험지 형식 검증 또는 해시 계산에 실패했습니다.');
  if (error.message.startsWith('시험지 형식을 확인해 주세요.')) console.error(error.message);
  process.exitCode = 1;
}
