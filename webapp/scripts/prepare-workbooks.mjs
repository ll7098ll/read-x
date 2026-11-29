import { fileURLToPath } from 'node:url';
import { installWorkbookRelease } from './install-workbook-release.mjs';
import {readFile,writeFile,mkdir,readdir,stat} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {resolve,relative,dirname,posix} from 'node:path';
import {createHash} from 'node:crypto';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const sharedWavControl=/<audio\b[^>]*\bsrc=(['"])(?:\.\.\/)+assets\/[a-f0-9]{64}\.wav\1/i;
async function htmlFiles(root){const files=[];for(const entry of await readdir(root,{withFileTypes:true})){const path=resolve(root,entry.name);if(entry.isDirectory())files.push(...await htmlFiles(path));else if(entry.isFile()&&entry.name.endsWith('.html'))files.push(path);}return files.sort();}

export function addPoetryLessonEntry(html) {
  const entryId = 'PV2-G1-literature-07-S2-A-intro';
  const heading = '<article class="set" data-skill="plan-G1-literature-07" data-stage="S2">';
  if (!html.includes(heading) || !html.includes('data-poem="PV2-G1-literature-07-S2-A-P1"')) {
    throw Error('빗방울의 인사 학생용 차시를 찾을 수 없습니다.');
  }
  const cover = `<img class="poetry-cover" src="../../brand/editorial/rain-poem.webp" width="1536" height="1024" alt="종이 창틀 너머 잎 끝에 빗방울이 맺혀 있어요." loading="lazy" decoding="async">`;
  const display = `<style>
    .poetry-cover { display: none; width: 100%; height: auto; max-height: 15rem; aspect-ratio: 3 / 1; object-fit: cover; border-radius: .5rem; margin-bottom: 1rem; }
    .poetry-lesson .poetry-cover { display: block; }
    .poetry-lesson .toolbar label, .poetry-lesson .toolbar select { max-width: 100%; min-width: 0; }
    .poetry-lesson .set, .poetry-lesson .question, .poetry-lesson .choice { min-width: 0; overflow-wrap: anywhere; }
    .poetry-lesson .poem-line { word-break: keep-all; overflow-wrap: anywhere; }
    .poetry-large .text .poem-line { font-size: 1.5rem; }
    @media (max-width: 320px) { .poetry-lesson .set, .poetry-lesson .text { padding-inline: 10px; } }
    @media print {
      .poetry-lesson .set { break-before: auto; }
      .poetry-lesson :is(.poetry-cover, .poetry-followup-note) { display: none; }
      .poetry-lesson .poetry-followup[hidden] { display: block !important; }
      .poetry-large .text .poem-line { font-size: 12pt; }
    }
  </style>`;
  const opening = `<script>
    const poetryEntry = document.getElementById('${entryId}');
    if (location.hash === '#${entryId}') {
      document.body.classList.add('poetry-lesson');
      skill.value = poetryEntry.dataset.skill;
      stage.value = poetryEntry.dataset.stage;
      filter();
      requestAnimationFrame(() => poetryEntry.focus({ preventScroll: true }));
      const recognition = poetryEntry.querySelector('[data-question="PV2-G1-literature-07-S2-A-Q2"]');
      const reflection = poetryEntry.querySelector('[data-question="PV2-G1-literature-07-S2-A-Q4"]');
      const note = document.createElement('p');
      note.className = 'poetry-followup-note';
      note.textContent = '2번에서 되풀이된 말을 고르면 마지막 활동이 열려요.';
      reflection.before(note);
      reflection.classList.add('poetry-followup');
      function updateFollowup() {
        reflection.hidden = !recognition.querySelector('input:checked');
        note.hidden = !reflection.hidden;
      }
      recognition.addEventListener('change', updateFollowup);
      updateFollowup();
    }
    document.getElementById('poetry-large-text').addEventListener('click', (event) => {
      const active = document.body.classList.toggle('poetry-large');
      event.currentTarget.setAttribute('aria-pressed', String(active));
    });
  </script>`;
  return html
    .replace('</style>', '</style>' + display)
    .replace('<button onclick="window.print()">', '<button type="button" id="poetry-large-text" aria-pressed="false">시 큰 글씨</button><button onclick="window.print()">')
    .replace(heading, heading.slice(0, -1) + ` id="${entryId}" tabindex="-1">${cover}`)
    .replace('</html>', opening + '</html>');
}

export function addMediaReadingControls(html) {
  if (!html.includes('<figure class="media-panel">')) return html;
  html = html.replace(/<img data-media=/g, '<img loading="lazy" decoding="async" data-media=');
  if (html.includes('class="workbook-media-viewer"')) return html;
  const controls = `
  <style>
    .workbook-media-expand { margin-block: .5rem; }
    .workbook-media-viewer { width: min(56rem, calc(100% - 1.5rem)); max-height: 90dvh; padding: 1rem; border: 1px solid #7d899b; border-radius: .5rem; color: #202d40; }
    .workbook-media-viewer::backdrop { background: #202d40b8; }
    .workbook-media-viewer h2 { margin: 0 0 .5rem; font-size: 1.25rem; }
    .workbook-media-actions { display: flex; flex-wrap: wrap; gap: .5rem; margin-bottom: .75rem; }
    .workbook-media-actions button, .workbook-media-expand { min-height: 44px; }
    .workbook-media-viewport { overflow: auto; max-height: 66dvh; }
    .workbook-media-viewport img { display: block; width: 100%; height: auto; }
    .workbook-media-viewport[data-large="true"] img { width: max(100%, 48rem); max-width: none; }
    @media print { .workbook-media-expand, .workbook-media-viewer { display: none !important; } }
  </style>
  <dialog class="workbook-media-viewer" aria-labelledby="workbook-media-title">
    <h2 id="workbook-media-title">시각 자료 보기</h2>
    <div class="workbook-media-actions">
      <button type="button" data-media-zoom aria-pressed="false">더 크게 보기</button>
      <button type="button" data-media-close autofocus>닫기</button>
    </div>
    <div class="workbook-media-viewport" role="region" aria-label="스크롤해서 시각 자료 살펴보기" tabindex="0"><img alt=""></div>
  </dialog>
  <script>
    (() => {
      const viewer = document.querySelector('.workbook-media-viewer');
      const viewport = viewer.querySelector('.workbook-media-viewport');
      const picture = viewport.querySelector('img');
      const zoom = viewer.querySelector('[data-media-zoom]');
      let opener;
      function resize(large) {
        viewport.dataset.large = String(large);
        viewport.scrollTo(0, 0);
        zoom.setAttribute('aria-pressed', String(large));
        zoom.textContent = large ? '화면에 맞추기' : '더 크게 보기';
      }
      zoom.addEventListener('click', () => resize(zoom.getAttribute('aria-pressed') === 'false'));
      viewer.querySelector('[data-media-close]').addEventListener('click', () => viewer.close());
      viewer.addEventListener('close', () => opener?.focus({preventScroll: true}));
      document.querySelectorAll('.media-panel img[data-media]').forEach(image => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'workbook-media-expand';
        button.textContent = '시각 자료 크게 보기';
        image.after(button);
        button.addEventListener('click', () => {
          opener = button;
          picture.src = image.currentSrc || image.src;
          picture.alt = image.alt;
          viewer.showModal();
          resize(true);
        });
      });
    })();
  </script>`;
  const end = /<\/(?:body|html)\s*>(?:\s*<\/html\s*>)?\s*$/i.exec(html)?.index ?? html.length;
  return html.slice(0, end) + controls + html.slice(end);
}

export async function prepareWorkbooks(root,app){
  const manifestPath=resolve(root,'data/content_authoring/architecture_v2/authored_batches.json');
  const destination=resolve(app,'public/workbooks');
  const releaseApp = resolve(app) === resolve(fileURLToPath(new URL('../', import.meta.url)));
  if (releaseApp && existsSync(manifestPath) && !existsSync(resolve(app,'.workbook-release'))) {
    const source = JSON.parse(await readFile(manifestPath,'utf8'));
    const hasOriginals = source.batches.every(batch => existsSync(resolve(root,batch.artifacts,'학생용_문제집.html')));
    if (!hasOriginals) await installWorkbookRelease(app, destination);
  }
  if(!existsSync(manifestPath) || (releaseApp && existsSync(resolve(app,'.workbook-release')))){
    // The hosted source copy contains the prepared public assets, not authoring originals.
    const index=JSON.parse(await readFile(resolve(destination,'index.json'),'utf8'));
    if (existsSync(manifestPath)) {
      const source = JSON.parse(await readFile(manifestPath,'utf8'));
      const expected = source.batches.map(batch => batch.id).sort();
      const actual = index.batches.map(batch => batch.id).sort();
      if (JSON.stringify(expected) !== JSON.stringify(actual)) throw Error('Download the workbook release matching this source.');
    }

    for(const [path,hash] of Object.entries(index.integrity)){
      if(path.includes('..')||path.startsWith('/')||digest(await readFile(resolve(destination,path)))!==hash)throw Error('수업 자료 파일이 검증 목록과 다릅니다.');
    }
    return console.log(`ReadX workbooks: ${index.batches.length} batches, ${index.files} files verified.`);
  }
  const source=JSON.parse(await readFile(manifestPath,'utf8'));
  const player=Buffer.from((await readFile(new URL('./workbook-listening-player.js',import.meta.url),'utf8')).replaceAll('\r\n','\n'));
  const playerHash=digest(player),playerName=`listening-player-${playerHash.slice(0,16)}.js`;
  const playerIntegrity='sha256-'+Buffer.from(playerHash,'hex').toString('base64');
  const batches=[],integrity={},assets=new Map();let fileCount=0,needsPlayer=false;
  for(const batch of source.batches){
    if(!/^(?:pilot-v2|expansion-v2-\d{2})$/.test(batch.id)||batch.artifacts!==`output/${batch.id}`||!/^data\/content_authoring\/(?:pilot_v2|expansion_v2_\d{2})\/sets\.json$/.test(batch.source))throw Error('공개할 수업 자료 경로를 확인해 주세요.');
    const sets=JSON.parse(await readFile(resolve(root,batch.source),'utf8'));
    const readme=await readFile(resolve(root,dirname(batch.source),'README.md'),'utf8');
    const title=(readme.match(/^#\s+(.+)$/m)?.[1]||batch.id).replaceAll('**','').trim();
    const files=[];
    for(const original of await htmlFiles(resolve(root,batch.artifacts))){
      const rel=relative(resolve(root,batch.artifacts),original).split('\\').join('/');
      const path=batch.id+'/'+rel;
      const bytes=await readFile(original);let html=bytes.toString('utf8');
      if (path === 'expansion-v2-04/학생용_문제집.html') html = addPoetryLessonEntry(html);
      html = addMediaReadingControls(html);
      // Extract identical embedded WAV data into shared assets. Audio bytes and
      // captions stay unchanged; this avoids duplicating recordings in every book.
      html=html.replace(/\b(src|href)=(['"])data:audio\/wav;base64,([A-Za-z0-9+/=\s]+)\2/g,(_all,attribute,quote,encoded)=>{
        const audio=Buffer.from(encoded.replace(/\s/g,''),'base64');
        if(audio.subarray(0,4).toString()!=='RIFF'||audio.subarray(8,12).toString()!=='WAVE')throw Error('듣기 파일 형식을 확인해 주세요.');
        const asset=`assets/${digest(audio)}.wav`;assets.set(asset,audio);
        return `${attribute}=${quote}${posix.relative(posix.dirname(path),asset)}${quote}`;
      });
      // Keep repeated illustrations byte-identical and cache them across books.
      html=html.replace(/\b(src|href)=(['"])data:image\/png;base64,([A-Za-z0-9+/=\s]+)\2/g,(_all,attribute,quote,encoded)=>{
        const png=Buffer.from(encoded.replace(/\s/g,''),'base64');
        if(png.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw Error('그림 파일 형식을 확인해 주세요.');
        const asset=`assets/${digest(png)}.png`;assets.set(asset,png);
        return `${attribute}=${quote}${posix.relative(posix.dirname(path),asset)}${quote}`;
      });
      if(sharedWavControl.test(html)){
        const asset=posix.relative(posix.dirname(path),playerName);
        const end=/<\/(?:body|html)\s*>(?:\s*<\/html\s*>)?\s*$/i.exec(html)?.index??html.length;
        html=html.slice(0,end)+`<script defer src="${asset}" integrity="${playerIntegrity}"></script>`+html.slice(end);
        needsPlayer=true;
      }
      if(html.includes('readx-private-exam-review'))throw Error('비공개 시험 검토본을 수업 자료에 포함할 수 없습니다.');
      const target=resolve(destination,path);await mkdir(dirname(target),{recursive:true});await writeFile(target,html);
      integrity[path]=digest(Buffer.from(html));
      const audience=rel.startsWith('교사용')||posix.basename(rel).startsWith('교사용')?'teacher':'student';
      files.push({title:rel.replace(/\.html$/,'').replaceAll('_',' ').replaceAll('/',' · '),href:path,audience,sourceSha256:digest(bytes)});
      fileCount++;
    }
    if(!files.length)throw Error(`${batch.id}: 완성된 수업 자료가 없습니다.`);
    batches.push({id:batch.id,title,scope:sets.scope||title,sets:sets.sets.length,files});
  }
  for(const [path,bytes] of assets){await mkdir(dirname(resolve(destination,path)),{recursive:true});await writeFile(resolve(destination,path),bytes);integrity[path]=digest(bytes);}
  if(needsPlayer){
    await writeFile(resolve(destination,playerName),player);
    integrity[playerName]=playerHash;
  }
  batches.reverse();
  const audioCount=[...assets.keys()].filter(path=>path.endsWith('.wav')).length;
  await writeFile(resolve(destination,'index.json'),JSON.stringify({schemaVersion:1,batches,files:fileCount,audioFiles:audioCount,imageFiles:assets.size-audioCount,integrity},null,2)+'\n');
  console.log(`ReadX workbooks: ${batches.length} batches, ${fileCount} HTML files, ${audioCount} shared recordings, ${assets.size-audioCount} shared images.`);
}
