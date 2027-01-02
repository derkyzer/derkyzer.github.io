(() => {
  const state = {
    data: null,
    visualPresets: null,
    albumIdx: 0,
    trackList: [],
    trackIdx: -1,
    trimStart: 0,
    trimEnd: 0,
    lyrics: [],
    synced: false,
    activeLine: -1,
    audioCtx: null,
    analyser: null,
    freqData: null,
    tickRaf: null,
    lastAriaSec: -1,
    currentAudioPath: '',
    shuffle: false,
    repeat: 'off' // 'off' | 'album' | 'track'
  };

  const failedCovers = new Set();
  const failedAudio = new Set();
  const failedLyrics = new Set();

  const $ = id => document.getElementById(id);
  const audio = $('audio-el');
  const miniCtx = $('mini-vis').getContext('2d');
  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const isReducedMotion = () => motionQuery.matches || document.body.classList.contains('reduce-motion');

  const fmt = s => {
    if (!isFinite(s) || s < 0) return '00:00';
    const m = Math.floor(s / 60), sec = Math.floor(s % 60);
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  };

  function renderMd(str) {
    return (str || '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>');
  }

  function setStatus(msg) {
    const el = $('player-status');
    if (!msg) {
      el.textContent = '';
      el.classList.add('hidden');
      return;
    }
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  function setPlayBtn(playing) {
    const glyph = playing ? '⏸' : '▶';
    const label = playing ? 'Pause' : 'Play';
    $('btn-play').textContent = glyph;
    $('btn-play').setAttribute('aria-label', label);
    const drawerPlay = $('drawer-play');
    if (drawerPlay) {
      drawerPlay.textContent = glyph;
      drawerPlay.setAttribute('aria-label', label);
    }
  }

  function bindCoverImage(img, wrap) {
    img.addEventListener('load', () => {
      if (img.naturalWidth > 0) wrap.dataset.missing = 'false';
    });
    img.addEventListener('error', () => {
      if (img.dataset.coverUrl) failedCovers.add(img.dataset.coverUrl);
      wrap.dataset.missing = 'true';
    });
  }

  function setCover(img, wrap, url, altText) {
    if (altText !== undefined) img.alt = altText;
    if (!url || failedCovers.has(url)) {
      img.dataset.coverUrl = url || '';
      wrap.dataset.missing = 'true';
      return;
    }
    if (img.dataset.coverUrl === url && img.complete) {
      wrap.dataset.missing = img.naturalWidth > 0 ? 'false' : 'true';
      return;
    }
    wrap.dataset.missing = 'true';
    img.dataset.coverUrl = url;
    img.src = url;
  }

  function setCoverVideo(videoUrl, posterUrl) {
    const vid = $('album-cover-video');
    if (!vid) return;
    if (!videoUrl || isReducedMotion()) {
      vid.pause();
      vid.removeAttribute('src');
      vid.removeAttribute('poster');
      vid.classList.add('hidden');
      vid.dataset.videoUrl = '';
      return;
    }
    if (posterUrl) vid.poster = posterUrl;
    if (vid.dataset.videoUrl !== videoUrl) {
      vid.dataset.videoUrl = videoUrl;
      vid.src = videoUrl;
      vid.load();
    }
    vid.classList.remove('hidden');
    vid.play().catch(() => {});
  }

  function updateProgressUI(pos, span) {
    const pct = span > 0 ? Math.min(100, Math.max(0, (pos / span) * 100)) : 0;
    $('progress-fill').style.width = `${pct}%`;
    $('time-readout').textContent = `${fmt(pos)} / ${fmt(span)}`;
    if (currentPeaks) drawWaveform();
    const sec = Math.floor(pos);
    if (sec !== state.lastAriaSec) {
      state.lastAriaSec = sec;
      const rail = $('progress-rail');
      rail.setAttribute('aria-valuenow', String(Math.round(pct)));
      rail.setAttribute('aria-valuetext', `${fmt(pos)} of ${fmt(span)}`);
    }
  }

  function getSpan() {
    const effectiveEnd = state.trimEnd > 0 ? state.trimEnd : (audio.duration || 0);
    return {
      end: effectiveEnd,
      span: Math.max(0, effectiveEnd - state.trimStart)
    };
  }

  function initAudioGraph() {
    if (state.audioCtx) {
      if (state.audioCtx.state === 'suspended') state.audioCtx.resume().catch(() => {});
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      state.audioCtx = new Ctx();
      const src = state.audioCtx.createMediaElementSource(audio);
      state.analyser = state.audioCtx.createAnalyser();
      state.analyser.fftSize = 128;
      state.freqData = new Uint8Array(state.analyser.frequencyBinCount);
      src.connect(state.analyser);
      state.analyser.connect(state.audioCtx.destination);
    } catch (_) {
      state.analyser = null;
    }
  }

  function stopTick() {
    if (state.tickRaf !== null) {
      cancelAnimationFrame(state.tickRaf);
      state.tickRaf = null;
    }
    window.NeobyteShader.setAudio(0, 0, 0);
    if (window.NeobyteRibbon) window.NeobyteRibbon.setAudio(0, 0, 0);
    miniCtx.clearRect(0, 0, 56, 24);
  }

  function startTick() {
    if (state.tickRaf !== null) return;
    state.tickRaf = requestAnimationFrame(tick);
  }

  function resolveShaderConfig(modeOrId, customParams) {
    const presets = state.visualPresets && Array.isArray(state.visualPresets.shaderModes)
      ? state.visualPresets.shaderModes
      : [];
    let match = null;
    if (typeof modeOrId === 'string') {
      match = presets.find(p => p.id === modeOrId) || null;
      if (!match && Number.isFinite(Number(modeOrId))) {
        match = presets.find(p => p.mode === Number(modeOrId)) || null;
      }
    } else if (Number.isFinite(Number(modeOrId))) {
      match = presets.find(p => p.mode === Number(modeOrId)) || null;
    }
    const mode = match ? match.mode : (Number.isFinite(Number(modeOrId)) ? Number(modeOrId) : 0);
    const params = Object.assign({ speed: 1.0, intensity: 0.72 }, (match && match.params) || {}, customParams || {});
    return { mode, params };
  }

  function resolveRibbonConfig(ribbonOrId) {
    if (!ribbonOrId) return null;
    if (typeof ribbonOrId === 'object') return ribbonOrId;
    if (typeof ribbonOrId === 'string' && state.visualPresets && Array.isArray(state.visualPresets.ribbonPresets)) {
      const hit = state.visualPresets.ribbonPresets.find(p => p.id === ribbonOrId);
      return hit && hit.config ? hit.config : null;
    }
    return null;
  }

  function applyTheme(album, track = null) {
    const theme = (track && track.theme) ? Object.assign({}, album.theme, track.theme) : album.theme;
    const r = document.documentElement.style;
    r.setProperty('--accent-primary', theme.primary);
    r.setProperty('--accent-secondary', theme.secondary);
    r.setProperty('--bg-void', theme.bg);
    const modeOrId = (track && track.shaderMode !== undefined) ? track.shaderMode : album.shaderMode;
    const params = (track && track.shaderParams) || album.shaderParams || null;
    const shaderCfg = resolveShaderConfig(modeOrId, params);
    window.NeobyteShader.setEra(shaderCfg.mode, theme, shaderCfg.params);
    if (window.NeobyteRibbon) {
      const ribbonCfg = resolveRibbonConfig((track && track.ribbon) || album.ribbon || null);
      window.NeobyteRibbon.setConfig(ribbonCfg, theme);
    }
  }

  let fxOn = !motionQuery.matches;
  const isFxActive = () => fxOn && !isReducedMotion();
  const GLYPHS = '0123456789ABCDEF/_.:#';
  let decodeTimer = null;
  let burstTimer = null;

  function triggerStaticBurst() {
    const overlay = $('crt-overlay');
    if (!overlay || !isFxActive()) return;
    overlay.classList.remove('static-burst');
    void overlay.offsetWidth;
    overlay.classList.add('static-burst');
    if (burstTimer) clearTimeout(burstTimer);
    burstTimer = setTimeout(() => {
      overlay.classList.remove('static-burst');
      burstTimer = null;
    }, 220);
  }

  function setAlbumTitleWithFx(title, animate) {
    const el = $('album-title');
    if (!el) return;
    if (decodeTimer) {
      clearInterval(decodeTimer);
      decodeTimer = null;
    }
    el.classList.remove('decode-flicker');
    if (!animate || !isFxActive()) {
      el.textContent = title;
      return;
    }
    void el.offsetWidth;
    el.classList.add('decode-flicker');
    const target = String(title || '');
    let step = 0;
    const totalSteps = 7;
    decodeTimer = setInterval(() => {
      step++;
      if (step >= totalSteps) {
        clearInterval(decodeTimer);
        decodeTimer = null;
        el.textContent = target;
        el.classList.remove('decode-flicker');
        return;
      }
      const revealCount = Math.floor((step / totalSteps) * target.length);
      let out = '';
      for (let i = 0; i < target.length; i++) {
        const ch = target[i];
        if (i < revealCount || ch === ' ' || ch === '·') {
          out += ch;
        } else {
          out += GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
        }
      }
      el.textContent = out;
    }, 34);
  }

  function resetParallax() {
    const root = document.documentElement.style;
    root.setProperty('--px', '0px');
    root.setProperty('--py', '0px');
  }

  // Subtle 2-plane mouse parallax (gated by FX: ON & fine pointer)
  if (window.matchMedia && window.matchMedia('(pointer: fine)').matches) {
    let pTargetX = 0, pTargetY = 0;
    let pCurrX = 0, pCurrY = 0;
    let pRaf = null;
    const stepParallax = () => {
      pRaf = null;
      if (!isFxActive()) {
        pCurrX = 0; pCurrY = 0;
        resetParallax();
        return;
      }
      pCurrX += (pTargetX - pCurrX) * 0.1;
      pCurrY += (pTargetY - pCurrY) * 0.1;
      const root = document.documentElement.style;
      root.setProperty('--px', `${pCurrX.toFixed(2)}px`);
      root.setProperty('--py', `${pCurrY.toFixed(2)}px`);
      if (Math.abs(pTargetX - pCurrX) > 0.05 || Math.abs(pTargetY - pCurrY) > 0.05) {
        pRaf = requestAnimationFrame(stepParallax);
      }
    };
    window.addEventListener('pointermove', e => {
      if (!isFxActive()) return;
      const nx = (e.clientX / window.innerWidth) - 0.5;
      const ny = (e.clientY / window.innerHeight) - 0.5;
      pTargetX = nx * 16; // max ±8px travel
      pTargetY = ny * 12; // max ±6px travel
      if (pRaf === null) pRaf = requestAnimationFrame(stepParallax);
    }, { passive: true });
    document.addEventListener('mouseleave', () => {
      pTargetX = 0;
      pTargetY = 0;
      if (pRaf === null && isFxActive()) pRaf = requestAnimationFrame(stepParallax);
    });
  }

  function selectAlbum(idx, pushHash = true, withFx = false) {
    state.albumIdx = idx;
    const album = state.data.albums[idx];
    applyTheme(album);
    if (pushHash) history.replaceState(null, '', `#${album.id}`);
    if (withFx) triggerStaticBurst();

    document.querySelectorAll('.album-tab').forEach((b, i) => {
      const active = i === idx;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    $('album-epoch').textContent = `${album.epoch} · ${album.year}`;
    setAlbumTitleWithFx(album.title, withFx);
    $('album-epigraph').textContent = album.epigraph;
    const footerEl = $('footer-text');
    if (footerEl) footerEl.textContent = album.footer || state.data.footer || 'NeoByte Archive — Unauthorized Waveform';
    setCover($('album-cover'), $('cover-wrap'), album.cover, `${album.title} cover art`);
    setCoverVideo(album.videoCover || '', album.cover);

    const allTracks = [...album.tracks, ...(album.bonus || [])];
    state.trackList = allTracks;

    const renderList = (el, items, offset) => {
      el.innerHTML = '';
      items.forEach((t, i) => {
        const li = document.createElement('li');
        li.className = 'track-item';

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'track-row';
        btn.dataset.idx = String(offset + i);

        const num = document.createElement('span');
        num.className = 'track-num';
        num.textContent = String(offset + i + 1).padStart(2, '0');

        const name = document.createElement('span');
        name.className = 'track-name';
        name.textContent = t.title;

        const dur = document.createElement('span');
        dur.className = 'track-dur';
        dur.textContent = t.duration;

        btn.append(num, name, dur);
        btn.addEventListener('click', () => playTrack(offset + i));
        li.appendChild(btn);
        el.appendChild(li);
      });
    };

    renderList($('tracklist'), album.tracks, 0);
    const hasBonus = album.bonus && album.bonus.length > 0;
    $('bonus-wrap').classList.toggle('hidden', !hasBonus);
    $('bonus-list').classList.add('hidden');
    $('bonus-toggle').setAttribute('aria-expanded', 'false');
    $('bonus-toggle').textContent = 'Edits & Remasters ▾';
    if (hasBonus) renderList($('bonus-list'), album.bonus, album.tracks.length);
  }

  function handleAudioUnavailable(path) {
    if (path) failedAudio.add(path);
    stopTick();
    setPlayBtn(false);
    setStatus('Archive audio offline');
  }

  async function playTrack(idx) {
    const album = state.data.albums[state.albumIdx];
    const track = state.trackList[idx];
    if (!track) return;

    state.trackIdx = idx;
    state.activeLine = -1;
    state.lastAriaSec = -1;
    document.querySelectorAll('.track-row').forEach(r => {
      const active = Number(r.dataset.idx) === idx;
      r.classList.toggle('active', active);
      if (active) r.setAttribute('aria-current', 'true');
      else r.removeAttribute('aria-current');
    });

    const folder = `albums/${String(album._dirIdx || (state.albumIdx + 1)).padStart(2, '0')}-${album.id}`;
    const audioPath = `${folder}/audio/${track.slug}.mp3`;
    const jsonPath = `${folder}/lyrics/${track.slug}.json`;
    state.currentAudioPath = audioPath;

    history.replaceState(null, '', `#${album.id}/${track.slug}`);
    applyTheme(album, track);
    triggerStaticBurst();
    const activeCover = track.cover || album.cover;

    const playerTitle = $('player-title');
    playerTitle.textContent = track.title;
    playerTitle.classList.remove('is-standby');
    $('player-album').textContent = album.title;
    setCover($('album-cover'), $('cover-wrap'), activeCover, `${track.title} cover art`);
    setCover($('player-thumb'), $('thumb-wrap'), activeCover, '');
    setCoverVideo(track.videoCover || album.videoCover || '', activeCover);
    $('drawer-track-title').textContent = track.title;

    // Reset lyric state
    state.trimStart = 0;
    state.trimEnd = 0;
    state.lyrics = [];
    state.synced = false;
    $('liner-notes').classList.add('hidden');
    $('note-toggle').classList.add('hidden');
    $('note-toggle').setAttribute('aria-expanded', 'false');

    let loadedPeaks = null;
    // Fetch cmyk-lyric-sync/v1 JSON once if not previously missing
    if (!failedLyrics.has(jsonPath)) {
      try {
        const res = await fetch(jsonPath);
        if (res.ok) {
          const data = await res.json();
          state.trimStart = data.trimStart || 0;
          state.trimEnd = data.trimEnd || 0;
          state.lyrics = data.lyrics || [];
          state.synced = state.lyrics.some(l => typeof l.time === 'number');
          if (Array.isArray(data.peaks) && data.peaks.length > 0) {
            loadedPeaks = data.peaks;
            track.peaks = data.peaks;
          }
          if (data.meta && data.meta.comments) {
            $('liner-notes').textContent = data.meta.comments;
            $('note-toggle').classList.remove('hidden');
          }
        } else {
          failedLyrics.add(jsonPath);
        }
      } catch (_) {
        failedLyrics.add(jsonPath);
      }
    }

    const visLyric = $('vis-lyric');
    if (visLyric) visLyric.textContent = '';
    renderQueue();
    renderLyrics();
    drawWaveform(loadedPeaks || track.peaks || null);
    updateProgressUI(0, 0);

    // Guard against stale selection if user clicked another track while fetching lyrics
    if (state.currentAudioPath !== audioPath) return;

    if (failedAudio.has(audioPath)) {
      audio.pause();
      handleAudioUnavailable(audioPath);
      return;
    }

    setStatus('');
    initAudioGraph();
    audio.src = audioPath;
    if (state.trimStart > 0) {
      const targetStart = state.trimStart;
      const applyTrimStart = () => {
        if (state.currentAudioPath === audioPath) {
          audio.currentTime = targetStart;
        }
      };
      if (audio.readyState >= 1) {
        applyTrimStart();
      } else {
        audio.addEventListener('loadedmetadata', applyTrimStart, { once: true });
      }
    }

    try {
      await audio.play();
      if (state.currentAudioPath === audioPath) {
        setPlayBtn(true);
        startTick();
      }
    } catch (err) {
      if (state.currentAudioPath !== audioPath) return;
      if (err && err.name === 'AbortError') return;
      if (audio.error || (err && err.name === 'NotSupportedError')) {
        handleAudioUnavailable(audioPath);
      } else {
        setPlayBtn(false);
        setStatus('Preview audio unavailable');
      }
    }

    if ('mediaSession' in navigator) {
      const metadata = {
        title: track.title,
        artist: state.data.artist,
        album: album.title
      };
      if (!failedCovers.has(album.cover)) {
        metadata.artwork = [{ src: album.cover, sizes: '512x512', type: 'image/webp' }];
      }
      navigator.mediaSession.metadata = new MediaMetadata(metadata);
    }
  }

  function renderLyrics() {
    const box = $('lyric-scroll');
    box.innerHTML = '';
    if (!state.lyrics.length) {
      $('drawer-sync-status').textContent = 'PENDING SYNC';
      const p = document.createElement('p');
      p.className = 'lyric-placeholder';
      p.textContent = 'No lyric JSON found yet for this transmission.';
      box.appendChild(p);
      return;
    }
    $('drawer-sync-status').textContent = state.synced ? 'LIVE SYNC ACTIVE' : 'STATIC LYRIC SHEET';
    state.lyrics.forEach((l, i) => {
      const p = document.createElement('div');
      p.className = `lyric-line ${state.synced ? '' : 'static'}`;
      p.dataset.i = String(i);
      p.innerHTML = renderMd(l.text);
      if (state.synced && typeof l.time === 'number') {
        p.setAttribute('role', 'button');
        p.tabIndex = 0;
        const seekToLine = () => {
          if (audio.src && !failedAudio.has(state.currentAudioPath)) {
            audio.currentTime = l.time;
          }
        };
        p.addEventListener('click', seekToLine);
        p.addEventListener('keydown', e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            seekToLine();
          }
        });
      }
      box.appendChild(p);
    });
  }

  function nextTrackIndex() {
    if (!state.trackList.length) return -1;
    if (state.repeat === 'track') return state.trackIdx >= 0 ? state.trackIdx : 0;
    if (state.shuffle && state.trackList.length > 1) {
      let pick = state.trackIdx;
      while (pick === state.trackIdx) {
        pick = Math.floor(Math.random() * state.trackList.length);
      }
      return pick;
    }
    if (state.trackIdx < state.trackList.length - 1) return state.trackIdx + 1;
    if (state.repeat === 'album') return 0;
    return -1;
  }

  function tick() {
    state.tickRaf = null;
    if (audio.paused) {
      window.NeobyteShader.setAudio(0, 0, 0);
      return;
    }

    const { end: effectiveEnd, span } = getSpan();
    if (effectiveEnd > 0 && audio.currentTime >= effectiveEnd) {
      const nxt = nextTrackIndex();
      if (nxt >= 0) {
        if (nxt === state.trackIdx) {
          audio.currentTime = state.trimStart;
          audio.play().catch(() => {});
        } else {
          playTrack(nxt);
        }
      } else {
        audio.pause();
        setPlayBtn(false);
      }
      return;
    }

    const pos = Math.max(0, audio.currentTime - state.trimStart);
    updateProgressUI(pos, span);

    // Synced Lyrics Highlight
    if (state.synced && state.lyrics.length) {
      let nextIdx = -1;
      for (let i = 0; i < state.lyrics.length; i++) {
        if (typeof state.lyrics[i].time === 'number' && audio.currentTime >= state.lyrics[i].time) {
          nextIdx = i;
        }
      }
      if (nextIdx !== state.activeLine) {
        state.activeLine = nextIdx;
        const nodes = $('lyric-scroll').children;
        for (let i = 0; i < nodes.length; i++) nodes[i].classList.toggle('active', i === nextIdx);
        const visLyric = $('vis-lyric');
        if (visLyric) {
          visLyric.textContent = nextIdx >= 0 && state.lyrics[nextIdx]
            ? String(state.lyrics[nextIdx].text || '').replace(/\*/g, '')
            : '';
        }
        if (nodes[nextIdx]) {
          nodes[nextIdx].scrollIntoView({
            behavior: isReducedMotion() ? 'auto' : 'smooth',
            block: 'center'
          });
        }
      }
    }

    // Audio Reactivity -> Shader + Mini Visualizer
    if (state.analyser && state.freqData) {
      state.analyser.getByteFrequencyData(state.freqData);
      const avg = (a, b) => {
        let s = 0;
        for (let i = a; i < b; i++) s += state.freqData[i];
        return s / ((b - a) * 255);
      };
      const bassVal = avg(0, 6);
      const midVal = avg(6, 24);
      const highVal = avg(24, 56);
      window.NeobyteShader.setAudio(bassVal, midVal, highVal);
      if (window.NeobyteRibbon) window.NeobyteRibbon.setAudio(bassVal, midVal, highVal);

      miniCtx.clearRect(0, 0, 56, 24);
      miniCtx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent-primary');
      for (let i = 0; i < 12; i++) {
        const h = Math.max(2, (state.freqData[i * 2] / 255) * 22);
        miniCtx.fillRect(i * 4.7, 24 - h, 3, h);
      }
    }

    state.tickRaf = requestAnimationFrame(tick);
  }

  // Image fallbacks
  bindCoverImage($('album-cover'), $('cover-wrap'));
  bindCoverImage($('player-thumb'), $('thumb-wrap'));

  let currentPeaks = null;
  let waveformHovering = false;

  function drawWaveform(peaks, hovering = waveformHovering) {
    if (peaks !== undefined) currentPeaks = peaks;
    const wf = $('waveform-rail');
    if (!wf || !wf.getContext) return;
    const rect = wf.getBoundingClientRect();
    const w = Math.max(120, Math.round(rect.width || 600));
    const h = Math.max(20, Math.round(hovering ? 36 : (rect.height || 20)));
    if (wf.width !== w || wf.height !== h) {
      wf.width = w;
      wf.height = h;
    }
    const wCtx = wf.getContext('2d');
    wCtx.clearRect(0, 0, w, h);
    const bars = Array.isArray(currentPeaks) && currentPeaks.length > 0 ? currentPeaks : null;
    if (!bars) return;

    const styles = getComputedStyle(document.documentElement);
    const colPlayed = (styles.getPropertyValue('--accent-secondary') || '#00E5FF').trim();
    const colRest = (styles.getPropertyValue('--accent-primary') || '#FF4D8D').trim();

    const { span } = getSpan();
    const pos = Math.max(0, (audio.currentTime || 0) - state.trimStart);
    const playRatio = span > 0 ? Math.min(1, pos / span) : 0;

    const step = w / bars.length;
    const barW = Math.max(1.5, step * 0.62);

    for (let i = 0; i < bars.length; i++) {
      const barRatio = (i + 0.5) / bars.length;
      const amp = Math.max(0.14, Math.min(1, Number(bars[i]) || 0));
      const bh = amp * h;
      wCtx.fillStyle = barRatio <= playRatio ? colPlayed : colRest;
      wCtx.globalAlpha = hovering ? 0.92 : 0.78;
      wCtx.fillRect(i * step, h - bh, barW, bh);
    }
    wCtx.globalAlpha = 1;
  }

  function renderQueue() {
    const ql = $('queue-list');
    if (!ql) return;
    ql.innerHTML = '';
    if (!state.trackList.length) return;
    state.trackList.forEach((t, i) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `queue-item${i === state.trackIdx ? ' active' : ''}`;
      const num = document.createElement('span');
      num.className = 'queue-idx';
      num.textContent = String(i + 1).padStart(2, '0');
      const title = document.createElement('span');
      title.textContent = t.title;
      const dur = document.createElement('span');
      dur.className = 'queue-dur';
      dur.textContent = t.duration || '';
      btn.append(num, title, dur);
      btn.addEventListener('click', () => playTrack(i));
      li.appendChild(btn);
      ql.appendChild(li);
    });
  }

  let fadeTimer = null;
  function fadeAudioAndPause() {
    const targetVol = Number($('volume-slider').value || 0.85);
    if (fadeTimer) clearInterval(fadeTimer);
    if (isReducedMotion() || audio.volume <= 0.05) {
      audio.pause();
      audio.volume = targetVol;
      return;
    }
    const step = audio.volume / 6;
    fadeTimer = setInterval(() => {
      if (audio.volume <= step) {
        clearInterval(fadeTimer);
        fadeTimer = null;
        audio.pause();
        audio.volume = targetVol;
      } else {
        audio.volume = Math.max(0, audio.volume - step);
      }
    }, 22);
  }

  // Audio lifecycle events (including buffering state)
  audio.addEventListener('waiting', () => setStatus('Buffering…'));
  audio.addEventListener('loadstart', () => {
    if (state.currentAudioPath && !failedAudio.has(state.currentAudioPath)) {
      setStatus('Loading…');
    }
  });
  audio.addEventListener('canplay', () => {
    if (!failedAudio.has(state.currentAudioPath) && !audio.muted) setStatus('');
  });
  audio.addEventListener('error', () => {
    if (!state.currentAudioPath) return;
    handleAudioUnavailable(state.currentAudioPath);
  });
  audio.addEventListener('play', () => {
    if (!audio.muted) setStatus('');
    setPlayBtn(true);
    startTick();
  });
  audio.addEventListener('pause', () => {
    setPlayBtn(false);
    stopTick();
  });
  audio.addEventListener('ended', () => {
    setPlayBtn(false);
    stopTick();
  });

  // Controls
  $('btn-play').addEventListener('click', () => {
    if (state.trackIdx === -1) return playTrack(0);
    if (failedAudio.has(state.currentAudioPath)) {
      setStatus('Archive audio offline');
      setPlayBtn(false);
      return;
    }
    initAudioGraph();
    if (audio.paused) {
      audio.volume = Number($('volume-slider').value || 0.85);
      audio.play().catch(() => {
        handleAudioUnavailable(state.currentAudioPath);
      });
    } else {
      fadeAudioAndPause();
    }
  });
  $('btn-prev').addEventListener('click', () => {
    if (state.trackIdx > 0) playTrack(state.trackIdx - 1);
    else if (state.repeat === 'album' && state.trackList.length > 0) playTrack(state.trackList.length - 1);
  });
  $('btn-next').addEventListener('click', () => {
    const nxt = nextTrackIndex();
    if (nxt >= 0) playTrack(nxt);
  });
  $('btn-shuffle').addEventListener('click', () => {
    state.shuffle = !state.shuffle;
    $('btn-shuffle').setAttribute('aria-pressed', String(state.shuffle));
    setStatus(state.shuffle ? 'Shuffle on' : 'Shuffle off');
  });
  $('btn-repeat').addEventListener('click', () => {
    const order = ['off', 'album', 'track'];
    state.repeat = order[(order.indexOf(state.repeat) + 1) % order.length];
    const btn = $('btn-repeat');
    btn.dataset.repeat = state.repeat;
    const label = state.repeat === 'track' ? 'Repeat track' : state.repeat === 'album' ? 'Repeat album' : 'Repeat off';
    btn.title = label;
    btn.setAttribute('aria-label', label);
    setStatus(label);
  });
  $('btn-download').addEventListener('click', () => {
    if (!state.currentAudioPath || failedAudio.has(state.currentAudioPath)) {
      setStatus('No audio file available');
      return;
    }
    const a = document.createElement('a');
    a.href = state.currentAudioPath;
    a.download = state.currentAudioPath.split('/').pop() || 'track.mp3';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setStatus('Downloading…');
  });
  $('drawer-tab-lyrics').addEventListener('click', () => {
    $('drawer-tab-lyrics').classList.add('active');
    $('drawer-tab-lyrics').setAttribute('aria-selected', 'true');
    $('drawer-tab-queue').classList.remove('active');
    $('drawer-tab-queue').setAttribute('aria-selected', 'false');
    $('lyric-scroll').classList.remove('hidden');
    $('queue-list').classList.add('hidden');
  });
  $('drawer-tab-queue').addEventListener('click', () => {
    $('drawer-tab-queue').classList.add('active');
    $('drawer-tab-queue').setAttribute('aria-selected', 'true');
    $('drawer-tab-lyrics').classList.remove('active');
    $('drawer-tab-lyrics').setAttribute('aria-selected', 'false');
    $('queue-list').classList.remove('hidden');
    $('lyric-scroll').classList.add('hidden');
    renderQueue();
  });
  $('btn-share').addEventListener('click', () => {
    const shareUrl = window.location.href;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(shareUrl)
        .then(() => setStatus('Link copied'))
        .catch(() => setStatus('Copy failed'));
    } else {
      setStatus(shareUrl);
    }
  });
  function setVisMode(on) {
    document.body.classList.toggle('vis-mode', on);
    $('vis-toggle').setAttribute('aria-pressed', String(on));
    $('vis-toggle').textContent = on ? 'VIS: ON' : 'VIS';
    window.dispatchEvent(new Event('resize'));
  }
  $('vis-toggle').addEventListener('click', () => {
    setVisMode(!document.body.classList.contains('vis-mode'));
  });
  $('volume-slider').addEventListener('input', e => { audio.volume = Number(e.target.value); });

  function seekToRatio(ratio) {
    const { span } = getSpan();
    if (span <= 0 || failedAudio.has(state.currentAudioPath)) return;
    const clamped = Math.max(0, Math.min(1, ratio));
    audio.currentTime = state.trimStart + clamped * span;
    updateProgressUI(clamped * span, span);
  }

  // Seek-rail live scrubbing + hover timestamp & phosphor playhead
  const progressRail = $('progress-rail');
  const seekCursor = $('seek-cursor');
  const seekTooltip = $('seek-tooltip');
  let isDraggingSeek = false;

  const getRailRatio = clientX => {
    const rect = progressRail.getBoundingClientRect();
    if (rect.width <= 0) return { ratio: 0, px: 0, width: 0 };
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return { ratio, px: ratio * rect.width, width: rect.width };
  };

  const updateSeekHover = (clientX) => {
    const { ratio, px, width } = getRailRatio(clientX);
    if (width <= 0) return ratio;
    const { span } = getSpan();
    if (seekCursor) seekCursor.style.left = `${px}px`;
    if (seekTooltip) {
      seekTooltip.style.left = `${Math.max(22, Math.min(width - 22, px))}px`;
      seekTooltip.textContent = span > 0 ? fmt(ratio * span) : '00:00';
    }
    progressRail.classList.add('is-scrubbing');
    waveformHovering = true;
    drawWaveform(undefined, true);
    return ratio;
  };

  progressRail.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    isDraggingSeek = true;
    progressRail.setPointerCapture(e.pointerId);
    const ratio = updateSeekHover(e.clientX);
    seekToRatio(ratio);
  });

  progressRail.addEventListener('pointermove', e => {
    const ratio = updateSeekHover(e.clientX);
    if (isDraggingSeek) {
      seekToRatio(ratio);
    }
  });

  const endSeekDrag = e => {
    if (!isDraggingSeek) return;
    isDraggingSeek = false;
    if (e.pointerId !== undefined && progressRail.hasPointerCapture(e.pointerId)) {
      progressRail.releasePointerCapture(e.pointerId);
    }
    const ratio = getRailRatio(e.clientX).ratio;
    seekToRatio(ratio);
  };
  progressRail.addEventListener('pointerup', endSeekDrag);
  progressRail.addEventListener('pointercancel', endSeekDrag);

  progressRail.addEventListener('pointerleave', () => {
    if (!isDraggingSeek) {
      progressRail.classList.remove('is-scrubbing');
      waveformHovering = false;
      drawWaveform(undefined, false);
    }
  });

  $('progress-rail').addEventListener('keydown', e => {
    const { span } = getSpan();
    if (span <= 0 || failedAudio.has(state.currentAudioPath)) return;
    const step = e.shiftKey ? 15 : 5;
    const pos = Math.max(0, audio.currentTime - state.trimStart);
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      seekToRatio((pos + step) / span);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      seekToRatio((pos - step) / span);
    } else if (e.key === 'Home') {
      e.preventDefault();
      seekToRatio(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      seekToRatio(1);
    }
  });

  const toggleDrawer = (force, restoreFocus = false) => {
    const drawer = $('lyric-drawer');
    const open = force ?? !drawer.classList.contains('open');
    drawer.classList.toggle('open', open);
    document.body.classList.toggle('drawer-open', open);
    drawer.setAttribute('aria-hidden', String(!open));
    drawer.inert = !open;
    $('btn-lyrics').classList.toggle('active', open);
    $('btn-lyrics').setAttribute('aria-expanded', String(open));
    if (open) {
      $('drawer-close').focus();
    } else if (restoreFocus) {
      $('btn-lyrics').focus();
    }
  };
  $('btn-lyrics').addEventListener('click', () => {
    const drawer = $('lyric-drawer');
    const isLyricsTab = $('drawer-tab-lyrics').classList.contains('active');
    if (drawer.classList.contains('open') && !isLyricsTab) {
      $('drawer-tab-lyrics').click();
      return;
    }
    $('drawer-tab-lyrics').click();
    toggleDrawer(undefined, false);
  });
  $('drawer-close').addEventListener('click', () => toggleDrawer(false, true));

  // Resizable lyric drawer on desktop
  const drawerResizer = $('drawer-resizer');
  if (drawerResizer) {
    let isResizing = false;
    drawerResizer.addEventListener('pointerdown', e => {
      if (window.innerWidth <= 720) return;
      isResizing = true;
      document.body.classList.add('resizing-drawer');
      drawerResizer.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    drawerResizer.addEventListener('pointermove', e => {
      if (!isResizing) return;
      const minW = 300;
      const maxW = Math.min(820, Math.round(window.innerWidth * 0.72));
      const newW = Math.max(minW, Math.min(maxW, window.innerWidth - e.clientX));
      document.documentElement.style.setProperty('--drawer-w', `${newW}px`);
    });
    const endResize = e => {
      if (!isResizing) return;
      isResizing = false;
      document.body.classList.remove('resizing-drawer');
      if (e.pointerId !== undefined && drawerResizer.hasPointerCapture(e.pointerId)) {
        drawerResizer.releasePointerCapture(e.pointerId);
      }
    };
    drawerResizer.addEventListener('pointerup', endResize);
    drawerResizer.addEventListener('pointercancel', endResize);
  }

  // Drawer mobile Now Playing controls
  if ($('drawer-prev')) $('drawer-prev').addEventListener('click', () => $('btn-prev').click());
  if ($('drawer-play')) $('drawer-play').addEventListener('click', () => $('btn-play').click());
  if ($('drawer-next')) $('drawer-next').addEventListener('click', () => $('btn-next').click());

  // Clicking cover art or bottom thumbnail opens Up Next on large view (or toggles drawer on mobile); double-clicking pulses visuals
  const openCoverDrawer = () => {
    const isDesktop = window.innerWidth > 720;
    const drawer = $('lyric-drawer');
    if (isDesktop) {
      const isQueueTab = $('drawer-tab-queue').classList.contains('active');
      $('drawer-tab-queue').click();
      if (drawer.classList.contains('open') && isQueueTab) {
        toggleDrawer(false, false);
      } else {
        toggleDrawer(true, false);
      }
    } else {
      toggleDrawer(undefined, false);
    }
  };
  const pulseVisuals = () => {
    if (window.NeobyteShader && window.NeobyteShader.pulse) window.NeobyteShader.pulse(0.6);
    if (window.NeobyteRibbon && window.NeobyteRibbon.pulse) window.NeobyteRibbon.pulse(0.8);
    triggerStaticBurst();
  };
  $('cover-wrap').addEventListener('click', openCoverDrawer);
  $('cover-wrap').addEventListener('dblclick', e => {
    e.stopPropagation();
    pulseVisuals();
  });
  $('thumb-wrap').addEventListener('click', openCoverDrawer);

  // Hidden Signal Telemetry HUD (triple-click the EPOCH tag)
  let epochClicks = 0;
  let epochTimer = null;
  let telemetryTimer = null;
  const telemetryHud = $('telemetry-hud');
  const telemetryBody = $('telemetry-body');
  const renderTelemetry = () => {
    if (!telemetryHud || !telemetryBody || telemetryHud.classList.contains('hidden') || !state.data) return;
    const album = state.data.albums[state.albumIdx];
    const track = state.trackIdx >= 0 ? state.trackList[state.trackIdx] : null;
    const theme = (track && track.theme) ? Object.assign({}, album.theme, track.theme) : album.theme;
    const shaderId = (track && track.shaderMode) || album.shaderMode || 'default';
    const peaksCount = track && Array.isArray(track.peaks) ? track.peaks.length : 0;
    const lines = [
      `BUILD  : ${album.id.toUpperCase()} / ${album.year || '----'}`,
      `SHADER : ${shaderId}`,
      `PALETTE: ${theme.primary} → ${theme.secondary}`,
      `TRACK  : ${track ? String(state.trackIdx + 1).padStart(2, '0') + ' / ' + state.trackList.length : 'STANDBY'}`,
      `PEAKS  : ${peaksCount > 0 ? peaksCount + ' bins' : 'none'}`,
      `FX     : ${isFxActive() ? 'ACTIVE' : 'BYPASSED'}`,
      `AUDIO  : ${audio.paused ? 'PAUSED' : 'STREAMING'}`
    ];
    telemetryBody.textContent = lines.join('\n');
  };
  const toggleTelemetry = force => {
    if (!telemetryHud) return;
    const show = force ?? telemetryHud.classList.contains('hidden');
    telemetryHud.classList.toggle('hidden', !show);
    telemetryHud.setAttribute('aria-hidden', String(!show));
    if (telemetryTimer) {
      clearInterval(telemetryTimer);
      telemetryTimer = null;
    }
    if (show) {
      renderTelemetry();
      telemetryTimer = setInterval(renderTelemetry, 350);
    }
  };
  $('album-epoch').style.cursor = 'default';
  $('album-epoch').addEventListener('click', () => {
    epochClicks++;
    if (epochTimer) clearTimeout(epochTimer);
    if (epochClicks >= 3) {
      epochClicks = 0;
      toggleTelemetry();
      return;
    }
    epochTimer = setTimeout(() => { epochClicks = 0; }, 550);
  });

  const isModalOpen = () => Boolean(document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]'));
  const isRangeInput = el => Boolean(
    el && el.tagName && el.tagName.toLowerCase() === 'input' &&
    (el.getAttribute('type') || '').toLowerCase() === 'range'
  );
  const isEditableOrNativeSpaceTarget = el => {
    if (!el || el.nodeType !== 1) return false;
    const tag = el.tagName ? el.tagName.toLowerCase() : '';
    if (tag === 'textarea' || tag === 'select' || el.isContentEditable) return true;
    if (tag === 'input') return !isRangeInput(el);
    return false;
  };
  const isSpaceKey = e => e.code === 'Space' || e.key === ' ';
  let spaceCaptured = false;

  window.addEventListener('blur', () => {
    spaceCaptured = false;
  });

  // Capture-phase Space keyup guard so mouse-focused <button> elements never ghost-click on release
  window.addEventListener('keyup', e => {
    if (spaceCaptured && isSpaceKey(e)) {
      spaceCaptured = false;
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  // Capture-phase captive player keyboard controls
  window.addEventListener('keydown', e => {
    if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey || isModalOpen()) return;

    if (e.key === 'Escape') {
      if (telemetryHud && !telemetryHud.classList.contains('hidden')) {
        e.preventDefault();
        e.stopPropagation();
        toggleTelemetry(false);
        return;
      }
      if ($('lyric-drawer').classList.contains('open')) {
        e.preventDefault();
        e.stopPropagation();
        toggleDrawer(false, true);
        return;
      }
      if (document.body.classList.contains('vis-mode')) {
        e.preventDefault();
        e.stopPropagation();
        setVisMode(false);
        return;
      }
      return;
    }

    const target = e.target;
    if (isEditableOrNativeSpaceTarget(target)) return;

    if (isSpaceKey(e)) {
      spaceCaptured = true;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) $('btn-play').click();
    } else if (e.key === 'l' || e.key === 'L') {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) toggleDrawer(undefined, false);
    } else if (e.key === 'm' || e.key === 'M') {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) {
        audio.muted = !audio.muted;
        setStatus(audio.muted ? 'Muted' : '');
      }
    } else if (e.key === 'n' || e.key === 'N') {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) $('btn-next').click();
    } else if (e.key === 'p' || e.key === 'P') {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) $('btn-prev').click();
    } else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && target !== $('progress-rail') && !isRangeInput(target)) {
      e.preventDefault();
      e.stopPropagation();
      const { span } = getSpan();
      if (span > 0 && !failedAudio.has(state.currentAudioPath)) {
        const pos = Math.max(0, audio.currentTime - state.trimStart);
        const delta = e.key === 'ArrowRight' ? 5 : -5;
        seekToRatio((pos + delta) / span);
      }
    }
  }, true);

  $('note-toggle').addEventListener('click', () => {
    const hidden = $('liner-notes').classList.toggle('hidden');
    $('note-toggle').setAttribute('aria-expanded', String(!hidden));
  });
  $('bonus-toggle').addEventListener('click', () => {
    const hidden = $('bonus-list').classList.toggle('hidden');
    $('bonus-toggle').setAttribute('aria-expanded', String(!hidden));
    $('bonus-toggle').textContent = hidden ? 'Edits & Remasters ▾' : 'Edits & Remasters ▴';
  });

  function syncFxUI(keepStatic = false) {
    $('fx-toggle').textContent = fxOn ? 'FX: ON' : 'FX: OFF';
    $('fx-toggle').setAttribute('aria-pressed', String(fxOn));
    document.body.classList.toggle('fx-off', !fxOn);
    document.body.classList.toggle('reduce-motion', !fxOn && motionQuery.matches);
    if (!fxOn) resetParallax();
    window.NeobyteShader.setEnabled(fxOn, { staticFrame: keepStatic });
    if (window.NeobyteRibbon) window.NeobyteRibbon.setEnabled(fxOn, { staticFrame: keepStatic });
  }
  syncFxUI(motionQuery.matches);

  $('fx-toggle').addEventListener('click', () => {
    fxOn = !fxOn;
    syncFxUI(motionQuery.matches);
  });

  const handleMotionChange = e => {
    fxOn = !e.matches;
    syncFxUI(e.matches);
  };
  if (typeof motionQuery.addEventListener === 'function') {
    motionQuery.addEventListener('change', handleMotionChange);
  } else if (typeof motionQuery.addListener === 'function') {
    motionQuery.addListener(handleMotionChange);
  }

  if ('mediaSession' in navigator) {
    navigator.mediaSession.setActionHandler('previoustrack', () => $('btn-prev').click());
    navigator.mediaSession.setActionHandler('nexttrack', () => $('btn-next').click());
  }

  if (window.NeobyteRibbon) {
    window.NeobyteRibbon.mount($('neobyte-ribbon'));
  }

  // Boot (load optional visual-presets.json registry alongside discography.json)
  Promise.allSettled([
    fetch('data/visual-presets.json').then(r => (r.ok ? r.json() : null)),
    fetch('data/discography.json').then(r => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
  ])
    .then(([presetsRes, discoRes]) => {
      if (presetsRes.status === 'fulfilled' && presetsRes.value) {
        state.visualPresets = presetsRes.value;
      }
      if (discoRes.status !== 'fulfilled') throw discoRes.reason;
      const data = discoRes.value;
      data.albums = (data.albums || [])
        .map((a, idx) => Object.assign(a, { _dirIdx: idx + 1 }))
        .filter(a => !a.hidden);
      state.data = data;
      $('exit-hatch').href = data.exitUrl || '../';
      const tabs = $('album-tabs');
      data.albums.forEach((a, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'album-tab';
        b.textContent = a.title;
        b.setAttribute('aria-pressed', 'false');
        b.addEventListener('click', () => selectAlbum(i, true, true));
        tabs.appendChild(b);
      });
      if (data.teaserTitle) {
        const teaser = document.createElement('span');
        teaser.className = 'album-tab teaser';
        teaser.textContent = data.teaserTitle;
        teaser.setAttribute('aria-disabled', 'true');
        tabs.appendChild(teaser);
      }
      const rawHash = location.hash.replace('#', '');
      const [hashAlbum, hashTrack] = rawHash.split('/');
      const startIdx = Math.max(0, data.albums.findIndex(a => a.id === hashAlbum));
      selectAlbum(startIdx, false);
      if (hashTrack) {
        const tIdx = state.trackList.findIndex(t => t.slug === hashTrack);
        if (tIdx >= 0) playTrack(tIdx);
      }
    })
    .catch(() => {
      $('album-title').textContent = 'NeoByte';
      $('album-epigraph').textContent = 'Discography metadata is currently unavailable.';
      setStatus('Archive offline');
    });
})();
