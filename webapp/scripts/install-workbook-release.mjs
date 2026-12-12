import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const releaseUrl = 'https://github.com/ll7098ll/read-x/releases/download/workbooks-2026-12-12/readx-workbooks-2026-12-12.zip';
const releaseSha256 = 'b195a350d5d356f7f022f54b177d7a542ac26da9572bdf533c5443e9b68d3d4b';

export async function installWorkbookRelease(app, destination) {
  const response = await fetch(releaseUrl, { signal: AbortSignal.timeout(180_000) });
  if (!response.ok) throw new Error(`교재 릴리스를 받을 수 없습니다. HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (createHash('sha256').update(bytes).digest('hex') !== releaseSha256) {
    throw new Error('교재 릴리스의 SHA-256이 예상 값과 일치하지 않습니다.');
  }
  const temp = await mkdtemp(join(tmpdir(), 'readx-workbooks-'));
  try {
    const archive = join(temp, 'workbooks.zip');
    await writeFile(archive, bytes);
    const extract = spawnSync(process.platform === 'win32' ? 'python' : 'python3', ['-m', 'zipfile', '-e', archive, destination], { stdio: 'inherit', windowsHide: true });
    if (extract.status !== 0) throw new Error('교재 ZIP을 풀려면 Python 3이 필요합니다.', { cause: extract.error });
    await writeFile(join(app, '.workbook-release'), '');
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

