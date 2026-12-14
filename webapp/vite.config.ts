import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { examApiPlugin } from './server/vite-exam-plugin.mjs';

export default defineConfig(({ mode }) => {
  // The firebase modes are set here rather than in .env files, which this repository does not publish.
  const firebaseEnv: Record<string, string> = mode === "firebase" ? { VITE_EXAM_MODE: "firebase" }
    : mode === "firebase-emulator" ? { VITE_EXAM_MODE: "firebase", VITE_FIREBASE_EMULATOR: "1" } : {};
  const examMode = firebaseEnv.VITE_EXAM_MODE ?? loadEnv(mode, process.cwd(), "VITE_").VITE_EXAM_MODE;
  const demo = examMode === "demo";
  // The firebase build talks to Firebase, not to the local account server.
  const localApi = !demo && examMode !== "firebase";
  return {
  plugins: [react(), ...(localApi ? [examApiPlugin()] : []), {
    name: 'private-exam-content-boundary',
    generateBundle(_options, bundle) {
      if (demo) return;
      // Firebase 빌드는 브라우저에서 채점하므로 시범 시험지를 정답과 함께 싣는다(src/services/assignableExams.ts).
      // 서버 채점 코드는 어느 운영 번들에도 넣지 않고, 계정 서버용 빌드에는 시험지도 넣지 않는다.
      const blocked = examMode === "firebase" ? /shared[\\/](exam-engine|exam-grading|local-exam-client)\.mjs$/
        : /shared[\\/](g5-01|exam-engine|exam-grading|local-exam-client|exam-forms[\\/][^\\/]+)\.mjs$/;
      for (const output of Object.values(bundle)) {
        if (output.type !== 'chunk') continue;
        for (const id of Object.keys(output.modules)) {
          if (blocked.test(id))
            this.error('운영 번들에 비공개 시험 자료가 포함되었습니다: ' + id);
        }
      }
    },
  }, viteSingleFile()],
  define: Object.fromEntries(Object.entries(firebaseEnv).map(([key, value]) => ['import.meta.env.' + key, JSON.stringify(value)])),
  base: './',
  server: {
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/server/**', '**/.exam-data/**'] },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  };
});
