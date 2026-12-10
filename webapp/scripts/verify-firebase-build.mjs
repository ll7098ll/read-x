// Checks the firebase build before it can be deployed.
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
const problems = [];
if (!html.includes('read-x.firebaseapp.com')) problems.push('Firebase 설정이 번들에 없습니다. --mode firebase로 빌드했는지 확인해 주세요.');
// The emulator hookup must be compiled out, or the live site would talk to a visitor's own machine.
if (html.includes('127.0.0.1:9099')) problems.push('에뮬레이터 연결 코드가 운영 번들에 남아 있습니다.');
if (problems.length) { for (const problem of problems) console.error(problem); process.exit(1); }
console.log('Firebase build verified: live project config present, emulator hookup absent.');
