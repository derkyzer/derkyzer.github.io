window.NeobyteShader = (() => {
  const canvas = document.getElementById('bg-shader');
  const gl = canvas ? canvas.getContext('webgl', { alpha: false, antialias: false }) : null;
  if (!gl) return { setEra() {}, setAudio() {}, setEnabled() {} };

  const vsSrc = `
    attribute vec2 aPos;
    void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
  `;

  const fsSrc = `
    precision mediump float;
    uniform vec2 uRes;
    uniform float uTime;
    uniform float uBass;
    uniform float uMid;
    uniform float uHigh;
    uniform float uMode;
    uniform float uSpeed;
    uniform float uIntensity;
    uniform vec3 uColA;
    uniform vec3 uColB;
    uniform vec3 uBg;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float a = hash(i);
      float b = hash(i + vec2(1.0, 0.0));
      float c = hash(i + vec2(0.0, 1.0));
      float d = hash(i + vec2(1.0, 1.0));
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }

    float fbm(vec2 p) {
      float v = 0.0;
      float amp = 0.5;
      for (int i = 0; i < 4; i++) {
        v += amp * noise(p);
        p *= 2.02;
        amp *= 0.5;
      }
      return v;
    }

    void main() {
      vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / min(uRes.x, uRes.y);
      float t = uTime * 0.25 * max(0.05, uSpeed);

      // Compute blend weights FIRST so we only evaluate active mode(s) per pixel
      float w0 = max(0.0, 1.0 - abs(uMode - 0.0));
      float w1 = max(0.0, 1.0 - abs(uMode - 1.0));
      float w2 = max(0.0, 1.0 - abs(uMode - 2.0));
      float w3 = max(0.0, 1.0 - abs(uMode - 3.0));
      float w4 = max(0.0, 1.0 - abs(uMode - 4.0));
      float w5 = max(0.0, 1.0 - abs(uMode - 5.0));
      float w6 = max(0.0, 1.0 - abs(uMode - 6.0));
      float w7 = max(0.0, 1.0 - abs(uMode - 7.0));
      float w8 = max(0.0, 1.0 - abs(uMode - 8.0));
      float w9 = max(0.0, 1.0 - abs(uMode - 9.0));
      float r = length(uv);

      vec3 field = vec3(0.0);
      float wSum = 0.0;

      // Mode 0: Flowing oscilloscope ribbons (Funkware / Awakening)
      if (w0 > 0.002) {
        float wave = sin(uv.x * 3.5 + t * 2.0 + sin(uv.y * 2.5 - t)) * (0.22 + uBass * 0.35);
        float ribbon = 0.018 / (abs(uv.y - wave) + 0.025);
        float ribbon2 = 0.012 / (abs(uv.y + wave * 0.65) + 0.04);
        vec3 m0 = uColA * ribbon * (0.6 + uMid) + uColB * ribbon2 * 0.5;
        field += m0 * w0;
        wSum += w0;
      }

      // Mode 1: Symmetrical interference caustics (Church of Zero)
      if (w1 > 0.002) {
        float a = atan(uv.y, uv.x);
        float cym = abs(sin(r * 10.0 - t * 2.0) * cos(a * 6.0 + t));
        float glow = smoothstep(0.65, 0.05, cym) * smoothstep(1.2, 0.1, r);
        vec3 m1 = mix(uColB, uColA, glow) * glow * (0.55 + uBass * 0.8);
        field += m1 * w1;
        wSum += w1;
      }

      // Mode 2: Cryogenic deep-space drift + limb glow (S0FT RE53T / v6)
      if (w2 > 0.002) {
        vec2 grid = floor(uv * 28.0 + vec2(t * 0.4, 0.0));
        float star = step(0.992, hash(grid)) * (0.5 + 0.5 * sin(uTime * 3.0 + hash(grid) * 20.0));
        float limb = exp(-abs(length(uv - vec2(0.0, -0.85)) - 0.78) * (7.0 - uBass * 2.5));
        vec3 m2 = uColA * limb * (0.45 + uMid * 0.6) + uColB * star * (0.7 + uHigh);
        field += m2 * w2;
        wSum += w2;
      }

      // Mode 3: Phosphor Horizon perspective scan-grid
      if (w3 > 0.002) {
        float hy = uv.y + 0.18;
        float fog = exp(-abs(hy) * 3.2);
        float horizonGlow = exp(-abs(hy) * 14.0) * (0.55 + uBass * 0.75);
        vec3 m3 = uColB * horizonGlow * 0.9;
        if (hy < 0.0) {
          vec2 pGrid = vec2(uv.x / (abs(hy) + 0.08), 0.35 / (abs(hy) + 0.06) + t * 2.4);
          vec2 gDist = abs(fract(pGrid - 0.5) - 0.5);
          float fw = 0.035 + abs(hy) * 0.09;
          float line = 1.0 - min(min(gDist.x / fw, gDist.y / fw), 1.0);
          m3 += mix(uColA, uColB, clamp(abs(hy) * 1.6, 0.0, 1.0)) * line * fog * (0.5 + uMid * 0.7);
        } else {
          float sun = smoothstep(0.24 + uBass * 0.05, 0.21, length(uv - vec2(0.0, 0.02)));
          float scan = 0.72 + 0.28 * sin(uv.y * 120.0 - uTime * 2.0);
          m3 += mix(uColB, uColA, clamp((uv.y + 0.08) * 3.0, 0.0, 1.0)) * sun * scan * 0.55;
        }
        field += m3 * w3;
        wSum += w3;
      }

      // Mode 4: Domain-warp ink flow (Model Collapse / atmospheric)
      if (w4 > 0.002) {
        vec2 q = vec2(fbm(uv * 2.1 + vec2(t * 0.5, -t * 0.3)), fbm(uv * 2.1 + vec2(5.2, 1.3) - t * 0.35));
        float warp = fbm(uv * 2.4 + q * (1.8 + uMid * 1.2) + vec2(t * 0.25));
        float ridge = smoothstep(0.35, 0.85, warp);
        vec3 m4 = mix(uColB * 0.35, uColA, ridge) * (0.45 + uBass * 0.65) + uColB * smoothstep(0.75, 0.98, warp) * (0.4 + uHigh * 0.5);
        field += m4 * w4;
        wSum += w4;
      }

      // Mode 5: Spectral Sonar concentric rings
      if (w5 > 0.002) {
        float ringFreq = 12.0 + uMid * 3.0;
        float sonar = sin(r * ringFreq - t * 5.0);
        float ringLine = smoothstep(0.88, 0.99, sonar) * exp(-r * 1.15);
        float pulseRing = exp(-abs(r - fract(t * 0.45) * 1.15) * (14.0 - uBass * 5.0)) * (0.5 + uBass * 1.0);
        vec3 m5 = uColA * ringLine * (0.55 + uHigh * 0.5) + uColB * pulseRing * 0.9;
        field += m5 * w5;
        wSum += w5;
      }

      // Mode 6: Subtle Iridescent Thin-Film
      if (w6 > 0.002) {
        float film = fbm(uv * 1.35 + vec2(t * 0.25, -t * 0.18));
        float phase = film * 5.2 + dot(uv, vec2(1.4, -1.1)) + t * 0.6 + uMid * 0.9;
        vec3 irid = 0.5 + 0.5 * cos(phase + vec3(0.0, 2.09, 4.18));
        float sheen = smoothstep(0.15, 0.85, 0.5 + 0.5 * sin(phase * 1.5)) * exp(-r * 0.45);
        vec3 m6 = mix(mix(uColA, uColB, sheen), irid, 0.28) * sheen * (0.36 + uBass * 0.28);
        field += m6 * w6;
        wSum += w6;
      }

      // Mode 7: Subtle Micro-Hex Lattice
      if (w7 > 0.002) {
        vec2 hv = uv * 9.5;
        vec2 hr = vec2(1.0, 1.732);
        vec2 hh = hr * 0.5;
        vec2 ha = mod(hv, hr) - hh;
        vec2 hb = mod(hv - hh, hr) - hh;
        vec2 hgv = dot(ha, ha) < dot(hb, hb) ? ha : hb;
        float hDist = 0.5 - max(abs(hgv.x), dot(abs(hgv), normalize(hr)));
        float hEdge = smoothstep(0.055, 0.0, abs(hDist - 0.025));
        float hWave = smoothstep(0.25, 0.95, 0.5 + 0.5 * sin(r * 3.8 - t * 2.2));
        vec3 m7 = mix(uColA, uColB, hWave) * hEdge * (0.18 + hWave * 0.28 + uHigh * 0.22) * exp(-r * 0.55);
        field += m7 * w7;
        wSum += w7;
      }

      // Mode 8: Polarized Stress Bands (zoomed in, slow, subtle photoelastic curves)
      if (w8 > 0.002) {
        vec2 zUv = uv * 0.48;
        float s1 = length(zUv - vec2(-0.34, 0.16 * sin(t * 0.45)));
        float s2 = length(zUv - vec2( 0.36, -0.14 * cos(t * 0.38)));
        float stress = abs(sin((s1 - s2) * 8.5 + fbm(zUv * 2.2 + t * 0.12) * 2.1));
        float band = smoothstep(0.55, 0.02, stress) * exp(-r * 0.42);
        float isoMix = smoothstep(0.0, 1.0, 0.5 + 0.5 * sin((s1 + s2) * 5.0 - t * 0.3));
        vec3 m8 = mix(uColA, uColB, isoMix) * band * (0.28 + uMid * 0.24 + uBass * 0.18);
        field += m8 * w8;
        wSum += w8;
      }

      // Mode 9: Ambient Smoke (slow layered volumetric wisps rising upward)
      if (w9 > 0.002) {
        vec2 smUv = uv * vec2(1.4, 1.1) + vec2(0.0, -t * 0.42);
        vec2 sw = vec2(
          fbm(smUv * 1.15 + vec2(1.7, 9.2) + t * 0.14),
          fbm(smUv * 1.15 + vec2(8.3, 2.8) - t * 0.10)
        );
        float plume = fbm(smUv * 1.35 + sw * (1.55 + uMid * 0.55));
        float vertMask = smoothstep(1.05, -0.65, uv.y) * smoothstep(1.35, 0.15, abs(uv.x));
        float wisp = smoothstep(0.28, 0.88, plume) * vertMask;
        vec3 m9 = mix(uColB * 0.55, uColA, smoothstep(0.25, 0.85, plume)) * wisp * (0.42 + uBass * 0.32);
        field += m9 * w9;
        wSum += w9;
      }

      field /= max(0.001, wSum);
      vec3 col = uBg + field * uIntensity;

      gl_FragColor = vec4(col, 1.0);
    }
  `;

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      gl.deleteShader(s);
      return null;
    }
    return s;
  }

  const vs = compile(gl.VERTEX_SHADER, vsSrc);
  const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) return { setEra() {}, setAudio() {}, setEnabled() {} };

  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    return { setEra() {}, setAudio() {}, setEnabled() {} };
  }
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const U = name => gl.getUniformLocation(prog, name);
  const uRes = U('uRes'), uTime = U('uTime'), uBass = U('uBass'),
        uMid = U('uMid'), uHigh = U('uHigh'), uMode = U('uMode'),
        uSpeed = U('uSpeed'), uIntensity = U('uIntensity'),
        uColA = U('uColA'), uColB = U('uColB'), uBg = U('uBg');

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let enabled = !motionQuery.matches;
  let staticFrame = motionQuery.matches;
  let rafId = null;
  let lastFrameAt = performance.now();
  let elapsed = 2.4;

  const target = { mode: 0, speed: 1.0, intensity: 0.72, a: [1, 0.3, 0.55], b: [1, 0.72, 0.3], bg: [0.03, 0.02, 0.07] };
  const curr = { mode: 0, speed: 1.0, intensity: 0.72, a: [...target.a], b: [...target.b], bg: [...target.bg] };
  let audio = { bass: 0, mid: 0, high: 0 };
  let pulseEnergy = 0;

  function hexToRgb(hex) {
    const n = parseInt(hex.replace('#', ''), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  function snapToTarget() {
    curr.mode = target.mode;
    curr.speed = target.speed;
    curr.intensity = target.intensity;
    curr.a = [...target.a];
    curr.b = [...target.b];
    curr.bg = [...target.bg];
  }

  function draw(useAudio) {
    const idleBreath = useAudio ? (0.045 + 0.035 * Math.sin(elapsed * 0.9)) : 0;
    const bassOut = useAudio ? Math.min(1.35, audio.bass + pulseEnergy + idleBreath) : 0;
    const midOut = useAudio ? Math.min(1.2, audio.mid + pulseEnergy * 0.45 + idleBreath * 0.6) : 0;
    const highOut = useAudio ? Math.min(1.2, audio.high + pulseEnergy * 0.25) : 0;
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uTime, elapsed);
    gl.uniform1f(uBass, bassOut);
    gl.uniform1f(uMid, midOut);
    gl.uniform1f(uHigh, highOut);
    gl.uniform1f(uMode, curr.mode);
    gl.uniform1f(uSpeed, curr.speed);
    gl.uniform1f(uIntensity, curr.intensity);
    gl.uniform3fv(uColA, curr.a);
    gl.uniform3fv(uColB, curr.b);
    gl.uniform3fv(uBg, curr.bg);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  const lerp = (a, b, t) => a + (b - a) * t;

  function stopLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function frame(now) {
    rafId = null;
    if (!enabled || document.hidden) return;

    elapsed += Math.min(0.1, (now - lastFrameAt) * 0.001);
    lastFrameAt = now;
    pulseEnergy *= 0.92;
    if (pulseEnergy < 0.002) pulseEnergy = 0;

    curr.mode = lerp(curr.mode, target.mode, 0.04);
    curr.speed = lerp(curr.speed, target.speed, 0.06);
    curr.intensity = lerp(curr.intensity, target.intensity, 0.06);
    for (let i = 0; i < 3; i++) {
      curr.a[i] = lerp(curr.a[i], target.a[i], 0.05);
      curr.b[i] = lerp(curr.b[i], target.b[i], 0.05);
      curr.bg[i] = lerp(curr.bg[i], target.bg[i], 0.05);
    }

    draw(true);
    rafId = requestAnimationFrame(frame);
  }

  function startLoop() {
    if (rafId !== null || !enabled || document.hidden) return;
    lastFrameAt = performance.now();
    rafId = requestAnimationFrame(frame);
  }

  function renderStatic() {
    snapToTarget();
    draw(false);
  }

  function resize() {
    // Cap soft atmospheric backdrop at 1.0x DPR to prevent desktop GPU overload
    const dpr = Math.min(window.devicePixelRatio || 1, 1.0);
    canvas.width = Math.max(320, Math.floor(window.innerWidth * dpr));
    canvas.height = Math.max(240, Math.floor(window.innerHeight * dpr));
    gl.viewport(0, 0, canvas.width, canvas.height);
    if (!enabled && staticFrame) renderStatic();
  }

  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    stopLoop();
    canvas.style.opacity = '0';
  });
  canvas.addEventListener('webglcontextrestored', () => {
    resize();
    if (enabled) {
      canvas.style.opacity = '1';
      startLoop();
    } else if (staticFrame) {
      canvas.style.opacity = '1';
      renderStatic();
    }
  });

  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopLoop();
    else if (enabled) startLoop();
  });

  resize();
  canvas.style.opacity = '1';
  if (enabled) startLoop();
  else renderStatic();

  return {
    setEra(mode, theme, params = {}) {
      target.mode = Number.isFinite(Number(mode)) ? Number(mode) : 0;
      target.speed = Number.isFinite(Number(params && params.speed)) ? Number(params.speed) : 1.0;
      target.intensity = Number.isFinite(Number(params && params.intensity)) ? Number(params.intensity) : 0.72;
      target.a = hexToRgb(theme.primary);
      target.b = hexToRgb(theme.secondary);
      target.bg = hexToRgb(theme.bg);
      if (!enabled && staticFrame) renderStatic();
    },
    setAudio(bass, mid, high) { audio = { bass, mid, high }; },
    pulse(strength = 0.55) {
      pulseEnergy = Math.min(1.0, Math.max(pulseEnergy, strength));
    },
    setEnabled(val, opts = {}) {
      enabled = Boolean(val);
      staticFrame = Boolean(opts.staticFrame);
      if (enabled) {
        canvas.style.opacity = '1';
        startLoop();
      } else {
        stopLoop();
        if (staticFrame) {
          canvas.style.opacity = '1';
          renderStatic();
        } else {
          canvas.style.opacity = '0';
        }
      }
    }
  };
})();
