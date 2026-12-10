// 계정 서버 없이 화면만 띄우는 미리보기 서버(공개 체험판과 같은 방식). 계정과 저장소 데이터는 읽지 않는다.
// 포트는 PORT 환경 변수나 --port=번호 로 바꿀 수 있다. 기본 5310.
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const port = Number(process.env.PORT) || Number((process.argv.find(a => a.startsWith('--port=')) || '').slice(7)) || 5310;
process.env.VITE_EXAM_MODE = 'demo';
const server = await createServer({
  root, configFile: false, plugins: [react()],
  server: { port, strictPort: true, host: '127.0.0.1', fs: { deny: ['.env', '.env.*', '**/server/**', '**/.exam-data/**', '**/.git/**'] } },
});
await server.listen();
console.log(`Read X 화면 미리보기(체험판): http://127.0.0.1:${port}/`);
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, async () => { await server.close(); process.exit(0); });
