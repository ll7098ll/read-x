(() => {
  const root = new URL('assets/', document.currentScript.src);
  const AudioEngine = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!['http:', 'https:'].includes(root.protocol) || !globalThis.crypto?.subtle || !AudioEngine) return;

  const maxBytes = 4 * 1024 * 1024;
  const protectPrint = document.createElement('style');
  protectPrint.media = 'print';
  protectPrint.textContent = '.readx-audio-fallback{display:none!important}';
  document.head.append(protectPrint);

  async function prepareWav(url, expectedHash) {
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 60_000);
    try {
      const response = await fetch(url, {
        mode: 'same-origin', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: abort.signal,
      });
      if (response.status !== 200 || !response.body || Number(response.headers.get('Content-Length')) > maxBytes) {
        throw Error('Invalid recording response');
      }
      const reader = response.body.getReader();
      const chunks = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > maxBytes) throw Error('Recording exceeds size limit');
        chunks.push(value);
      }
      const blob = new Blob(chunks, { type: 'audio/wav' });
      const bytes = await blob.arrayBuffer();
      const header = new DataView(bytes);
      if (bytes.byteLength < 12 || header.getUint32(0) !== 0x52494646 || header.getUint32(8) !== 0x57415645) {
        throw Error('Invalid WAV header');
      }
      const hash = await crypto.subtle.digest('SHA-256', bytes);
      const actual = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
      if (actual !== expectedHash) throw Error('Recording failed integrity verification');
      return bytes;
    } finally {
      clearTimeout(timeout);
      abort.abort();
    }
  }

  const timestamp = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
  const nativePlayers = document.querySelectorAll('audio[controls][src]');
  let engine, selected, preparing = false;
  for (const audio of nativePlayers) {
    const source = new URL(audio.getAttribute('src'), document.baseURI);
    const hash = /^([a-f0-9]{64})\.wav$/.exec(source.pathname.slice(root.pathname.length))?.[1];
    if (source.origin !== root.origin || !source.pathname.startsWith(root.pathname) || !hash || source.search || source.hash) continue;

    const controls = document.createElement('div');
    controls.className = 'readx-audio-fallback';
    const button = document.createElement('button');
    button.type = 'button';
    const status = document.createElement('div');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    const progress = document.createElement('div');
    progress.hidden = true;
    const seek = document.createElement('input');
    seek.type = 'range';
    seek.min = '0';
    seek.step = '0.1';
    const name = audio.getAttribute('aria-label');
    seek.setAttribute('aria-label', name ? `재생 위치 · ${name}` : '재생 위치');
    const time = document.createElement('span');
    progress.append(seek, ' ', time);
    controls.append(button, status, progress);
    audio.after(controls);

    const fallbackLabel = '재생이 안 될 때';
    const playLabel = '준비한 음원 재생';
    const label = text => {
      button.textContent = text;
      if (name) button.setAttribute('aria-label', `${text} · ${name}`);
    };
    label(fallbackLabel);
    let recording, node, started = 0, position = 0, timer, resumeAfterSeek = false;
    const elapsed = () => node ? Math.min(recording.duration, position + Math.max(0, engine.currentTime - started)) : position;
    const draw = () => {
      const now = elapsed();
      seek.value = String(now);
      time.textContent = `${timestamp(now)} / ${timestamp(recording.duration)}`;
    };
    const releaseNode = () => {
      clearInterval(timer);
      node.disconnect();
      node = null;
      label(playLabel);
    };
    const pause = () => {
      if (!node) return;
      position = elapsed();
      node.onended = null;
      node.stop();
      releaseNode();
      draw();
    };
    const reset = () => {
      pause();
      recording = null;
      position = 0;
      resumeAfterSeek = false;
      progress.hidden = true;
      status.textContent = '';
      label(fallbackLabel);
    };
    const play = async () => {
      try {
        await engine.resume();
        if (!recording || node) return;
        for (const player of nativePlayers) if (!player.paused) player.pause();
        if (position >= recording.duration) position = 0;
        const playback = engine.createBufferSource();
        playback.buffer = recording;
        playback.connect(engine.destination);
        started = engine.currentTime;
        playback.start(0, position);
        node = playback;
        playback.onended = () => {
          if (node !== playback) return;
          releaseNode();
          position = 0;
          draw();
        };
        label('일시 정지');
        status.textContent = '';
        timer = setInterval(draw, 200);
        draw();
      } catch {
        status.textContent = '음원을 재생하지 못했어요. 다시 눌러 주세요.';
      }
    };
    audio.addEventListener('play', () => selected?.pause());
    audio.addEventListener('error', () => {
      if (!button.disabled && !recording) status.textContent = '재생에 문제가 생기면 음원을 직접 불러올 수 있어요.';
    });
    seek.addEventListener('input', () => {
      const target = Number(seek.value);
      if (node) {
        resumeAfterSeek = true;
        pause();
      }
      position = target;
      draw();
    });
    seek.addEventListener('change', () => {
      if (!resumeAfterSeek) return;
      resumeAfterSeek = false;
      void play();
    });
    button.addEventListener('click', async () => {
      if (node) { pause(); return; }
      if (recording) { await play(); return; }
      if (preparing) { status.textContent = '다른 음원 준비가 끝난 뒤 다시 눌러 주세요.'; return; }
      preparing = true;
      button.disabled = true;
      status.textContent = '음원을 준비하고 있어요.';
      try {
        engine ??= new AudioEngine();
        const decoded = await engine.decodeAudioData(await prepareWav(source, hash));
        if (!Number.isFinite(decoded.duration) || decoded.duration <= 0) throw Error('Invalid recording duration');
        selected?.reset();
        selected = { pause, reset };
        recording = decoded;
        position = Math.min(Number.isFinite(audio.currentTime) ? audio.currentTime : 0, decoded.duration);
        seek.max = String(decoded.duration);
        progress.hidden = false;
        draw();
        label(playLabel);
        status.textContent = '음원이 준비됐어요.';
      } catch {
        status.textContent = '음원을 준비하지 못했어요. 다시 눌러 주세요.';
      } finally {
        preparing = false;
        button.disabled = false;
      }
    });
  }
})();
