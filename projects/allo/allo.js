/* =========================================================================
   ALLO (/projects/allo/allo.js)
   1. Dark <-> Light theme switcher (persisted locally)
   2. WebGL2 domain-warped fBM hero shader (context-loss + motion aware)
   3. Seamless looping 4-layer request flow (SVG + mobile stack synced)
   4. Filterable status log (All / Shipped / Active / Planned)
   ========================================================================= */

(function () {
  "use strict";

  const root = document.documentElement;
  const reduceMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

  const appState = {
    theme: root.getAttribute("data-theme") === "light" ? "light" : "dark",
    warp: 0.85,
    scenario: "verified",
    selectedNode: "clients",
    simTimer: null,
    simStepIndex: 0,
    simPlaying: false,
    simUserPaused: false,
    simInView: false,
    reduceMotion: reduceMotionQuery.matches,
    metricRafs: {}
  };

  /* =========================================================================
     1. THEME TOGGLE (Dark <-> Light)
     ========================================================================= */
  const themeToggle = document.getElementById("themeToggle");
  const themeLabel = document.getElementById("themeLabel");

  let shaderController = null;
  let stageController = null;

  function applyTheme(nextTheme) {
    appState.theme = nextTheme === "light" ? "light" : "dark";
    root.setAttribute("data-theme", appState.theme);
    if (themeLabel) {
      themeLabel.textContent = appState.theme === "dark" ? "Dark" : "Light";
    }
    if (themeToggle) {
      themeToggle.setAttribute(
        "aria-label",
        appState.theme === "dark" ? "Switch to light theme" : "Switch to dark theme"
      );
    }
    try {
      localStorage.setItem("allo-theme", appState.theme);
    } catch (_) {
      /* ignore storage restrictions */
    }
    if (stageController) {
      stageController.draw();
    }
  }

  applyTheme(appState.theme);

  if (themeToggle) {
    themeToggle.addEventListener("click", () => {
      applyTheme(appState.theme === "dark" ? "light" : "dark");
    });
  }

  /* =========================================================================
     2. WEBGL2 LIQUID HERO SHADER (dynamic motion, visibility, context loss)
     ========================================================================= */
  const shaderCanvas = document.getElementById("heroShader");

  function initHeroShader() {
    if (!shaderCanvas) return null;

    const gl = shaderCanvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "low-power"
    });

    if (!gl) {
      shaderCanvas.style.display = "none";
      return null;
    }

    const vertSrc = `#version 300 es
      in vec2 a_pos;
      void main() {
        gl_Position = vec4(a_pos, 0.0, 1.0);
      }
    `;

    const fragSrc = `#version 300 es
      precision highp float;
      out vec4 fragColor;

      uniform vec2 u_res;
      uniform float u_time;
      uniform float u_warp;
      uniform float u_light;
      uniform vec2 u_mouse;

      float hash(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = rot * p * 2.02 + vec2(1.7, 9.2);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 uv = gl_FragCoord.xy / u_res.xy;
        vec2 p = (gl_FragCoord.xy - 0.5 * u_res.xy) / min(u_res.x, u_res.y);

        vec2 m = (u_mouse - 0.5) * vec2(u_res.x / max(1.0, u_res.y), 1.0);
        vec2 toMouse = p - m;
        float md = length(toMouse);
        p -= toMouse * exp(-md * 2.6) * 0.14 * u_warp;

        float t = u_time * 0.11;

        vec2 q = vec2(
          fbm(p * 1.35 + vec2(0.0, t)),
          fbm(p * 1.35 + vec2(5.2, -t * 0.8))
        );

        vec2 r = vec2(
          fbm(p * 1.45 + 2.4 * u_warp * q + vec2(1.7, 9.2) + 0.15 * t),
          fbm(p * 1.45 + 2.4 * u_warp * q + vec2(8.3, 2.8) - 0.12 * t)
        );

        float f = fbm(p * 1.3 + 1.8 * u_warp * r);
        float ridge = smoothstep(0.62, 0.90, f + 0.16 * length(q));
        float filament = smoothstep(0.76, 0.96, abs(r.x - r.y) * 1.25 + f * 0.45);

        vec3 darkBase   = vec3(0.067, 0.059, 0.063);
        vec3 darkFold   = vec3(0.115, 0.082, 0.148);
        vec3 darkOrchid = vec3(0.545, 0.310, 0.855);
        vec3 darkEmber  = vec3(1.000, 0.420, 0.102);

        vec3 colDark = mix(darkBase, darkFold, smoothstep(0.22, 0.78, f));
        colDark = mix(colDark, darkOrchid, ridge * 0.34);
        colDark += darkEmber * filament * 0.16;

        vec3 lightBase   = vec3(0.953, 0.937, 0.902);
        vec3 lightFold   = vec3(0.910, 0.882, 0.835);
        vec3 lightOrchid = vec3(0.510, 0.210, 0.720);
        vec3 lightSienna = vec3(0.878, 0.322, 0.024);

        vec3 colLight = mix(lightBase, lightFold, smoothstep(0.24, 0.80, f));
        colLight = mix(colLight, lightOrchid, ridge * 0.12);
        colLight = mix(colLight, lightSienna, filament * 0.09);

        vec3 col = mix(colDark, colLight, u_light);

        float vig = smoothstep(1.35, 0.25, length(uv - 0.5) * 1.35);
        col = mix(mix(darkBase, lightBase, u_light), col, 0.55 + 0.45 * vig);

        fragColor = vec4(col, 1.0);
      }
    `;

    function compile(type, src) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    }

    const vs = compile(gl.VERTEX_SHADER, vertSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fragSrc);
    if (!vs || !fs) {
      shaderCanvas.style.display = "none";
      syncWarpControlState(true, "WebGL2 shader failed to compile");
      return null;
    }

    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      shaderCanvas.style.display = "none";
      return null;
    }

    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const posLoc = gl.getAttribLocation(prog, "a_pos");
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(prog, "u_res");
    const uTime = gl.getUniformLocation(prog, "u_time");
    const uWarp = gl.getUniformLocation(prog, "u_warp");
    const uLight = gl.getUniformLocation(prog, "u_light");
    const uMouse = gl.getUniformLocation(prog, "u_mouse");

    let targetMouseX = 0.52;
    let targetMouseY = 0.48;
    let mouseX = 0.52;
    let mouseY = 0.48;
    let lightBlend = appState.theme === "light" ? 1.0 : 0.0;
    let isVisible = true;
    let contextLost = false;
    let rafId = null;
    const startTime = performance.now();

    shaderCanvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      contextLost = true;
      shaderCanvas.style.display = "none";
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    });

    function resizeShader() {
      const rect = shaderCanvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      shaderCanvas.width = Math.max(1, Math.floor(rect.width * dpr));
      shaderCanvas.height = Math.max(1, Math.floor(rect.height * dpr));
      gl.viewport(0, 0, shaderCanvas.width, shaderCanvas.height);
    }

    window.addEventListener("resize", resizeShader);
    resizeShader();

    const heroEl = document.getElementById("top");
    if (heroEl) {
      heroEl.addEventListener("pointermove", (e) => {
        const rect = heroEl.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        targetMouseX = (e.clientX - rect.left) / rect.width;
        targetMouseY = 1.0 - (e.clientY - rect.top) / rect.height;
      });
    }

    if ("IntersectionObserver" in window && heroEl) {
      const io = new IntersectionObserver(
        (entries) => {
          isVisible = entries[0].isIntersecting;
          syncRunning();
        },
        { threshold: 0.02 }
      );
      io.observe(heroEl);
    }

    function renderFrame(now) {
      if (contextLost || appState.reduceMotion || !isVisible || document.hidden) {
        rafId = null;
        return;
      }

      const targetLight = appState.theme === "light" ? 1.0 : 0.0;
      lightBlend += (targetLight - lightBlend) * 0.12;
      mouseX += (targetMouseX - mouseX) * 0.05;
      mouseY += (targetMouseY - mouseY) * 0.05;

      gl.uniform2f(uRes, shaderCanvas.width, shaderCanvas.height);
      gl.uniform1f(uTime, (now - startTime) * 0.001);
      gl.uniform1f(uWarp, appState.warp);
      gl.uniform1f(uLight, lightBlend);
      gl.uniform2f(uMouse, mouseX, mouseY);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      rafId = requestAnimationFrame(renderFrame);
    }

    function syncRunning() {
      if (contextLost) return;
      if (appState.reduceMotion) {
        shaderCanvas.style.display = "none";
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        return;
      }
      shaderCanvas.style.display = "block";
      resizeShader();
      if (isVisible && !document.hidden && rafId === null) {
        rafId = requestAnimationFrame(renderFrame);
      } else if ((!isVisible || document.hidden) && rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    syncRunning();
    return { syncRunning };
  }

  shaderController = initHeroShader();

  /* =========================================================================
     3. PLAYABLE 4-LAYER REQUEST FLOW (Seamless Loop + SVG & Mobile Sync)
     ========================================================================= */
  const NODE_DOCS = {
    clients: {
      kicker: "L1 · THIN CLIENTS",
      title: "Alloy · CLI · Visual Lenses",
      desc: "Clients stay lightweight and disposable. They connect over IPC, send a unique request ID with each task, and display concise summaries or interactive previews.",
      chips: ["IPC Connected", "Unique Request ID", "No Core Coupling"]
    },
    bridge: {
      kicker: "L2 · GATEWAY",
      title: "Network Gateway",
      desc: "Decouples thin clients from the runtime over a local stream. Authenticates callers and deduplicates spotty mobile retries so a dropped connection never runs the same task twice.",
      chips: ["Caller Auth", "Duplicate-Safe", "Live Stream"]
    },
    escrow: {
      kicker: "L3 · CORE POLICY",
      title: "Policy Gate",
      desc: "Separates trusted user instructions from untrusted external data. Blocks write or outbound actions triggered by external content unless explicitly approved.",
      chips: ["User vs. Data", "Write Gate", "Path Bounds"]
    },
    loop: {
      kicker: "L3 · CORE EXECUTION",
      title: "Turn Loop",
      desc: "Keeps prompt prefixes stable to benefit from caching, pages oversized tool output out of active context, and enforces turn and token budgets.",
      chips: ["Stable Prefix", "Paged Output", "Budget Cap"]
    },
    ledger: {
      kicker: "L3 · CORE DURABILITY",
      title: "Trace Log",
      desc: "Records write intents before side effects occur and writes structured turn receipts so failures can be inspected and replayed without guesswork.",
      chips: ["Pre-Write Intent", "Structured Log", "Replay Ready"]
    },
    pack_code: {
      kicker: "L4 · CAPABILITY PACK",
      title: "Edit Pack",
      desc: "Applies scoped code edits with automatic rollback and isolated snapshots, keeping primary working branches clean during experiments.",
      chips: ["Scoped Diffs", "Rollback", "Snapshots"]
    },
    pack_verify: {
      kicker: "L4 · CAPABILITY PACK",
      title: "Verify Pack",
      desc: "Runs deterministic symbolic and claim checks locally without spending model tokens, catching math or assertion errors before returning a receipt.",
      chips: ["Local Checks", "Zero LLM Cost", "Claim Verify"]
    },
    pack_swarm: {
      kicker: "L4 · CAPABILITY PACK",
      title: "Worker Pack",
      desc: "Coordinates file-disjoint parallel jobs that cannot read each other's drafts, preventing anchoring bias and returning compact final summaries.",
      chips: ["Isolated Jobs", "Disjoint Scope", "Compact Output"]
    }
  };

  const SCENARIOS = {
    verified: {
      steps: [
        {
          node: "clients",
          edges: ["edge-c-b"],
          edgeStyle: "lit",
          marker: "url(#arrOrange)",
          tag: "STEP 1",
          tagClass: "pill-orange",
          caption: "Client sends a task request tagged with a unique ID over IPC.",
          log: '{"req":"9f4c","stage":"dispatch","status":"in_flight"}'
        },
        {
          node: "bridge",
          edges: ["edge-c-b", "edge-b-e"],
          edgeStyle: "lit",
          marker: "url(#arrOrange)",
          tag: "STEP 2",
          tagClass: "pill-orange",
          caption: "Gateway verifies the caller and checks its retry cache so duplicate sends return once.",
          log: '{"req":"9f4c","stage":"gateway","auth":"ok","retry":false}'
        },
        {
          node: "escrow",
          edges: ["edge-b-e", "edge-e-l"],
          edgeStyle: "lit",
          marker: "url(#arrOrange)",
          tag: "STEP 3",
          tagClass: "pill-orchid",
          caption: "Policy Gate confirms trusted user origin and permits read and local verify scope.",
          log: '{"req":"9f4c","stage":"policy","origin":"user","scope":"verify"}'
        },
        {
          node: "loop",
          edges: ["edge-e-l", "edge-l-p"],
          edgeStyle: "lit",
          marker: "url(#arrOrange)",
          tag: "STEP 4",
          tagClass: "pill-orchid",
          caption: "Turn Loop reuses the cached prompt prefix and dispatches local verification.",
          log: '{"req":"9f4c","stage":"loop","prefix_cache":"hit"}'
        },
        {
          node: "pack_verify",
          edges: ["edge-l-p", "edge-p-w"],
          edgeStyle: "lit-mint",
          marker: "url(#arrMint)",
          tag: "CHECK",
          tagClass: "pill-mint",
          caption: "Verify Pack runs deterministic checks locally at zero model cost before closing the turn.",
          log: '{"req":"9f4c","stage":"verify","local_check":"pass","cost":0}'
        },
        {
          node: "ledger",
          edges: ["edge-p-w"],
          edgeStyle: "lit-mint",
          marker: "url(#arrMint)",
          verified: true,
          tag: "VERIFIED",
          tagClass: "pill-mint",
          caption: "Trace Log marks the turn resolved and writes a structured receipt for replay.",
          log: '{"req":"9f4c","origin":"user","check":"pass","logged":true}'
        }
      ],
      receipt: {
        statusText: "PASS · VERIFIED",
        statusClass: "pill-mint",
        cacheNum: 91.4,
        cacheSuffix: "%",
        localText: "PASS · $0",
        costNum: 0.004,
        log: '{"req":"9f4c","origin":"user","check":"pass","logged":true}'
      }
    },

    blocked: {
      steps: [
        {
          node: "clients",
          edges: ["edge-c-b"],
          edgeStyle: "lit",
          marker: "url(#arrOrange)",
          tag: "STEP 1",
          tagClass: "pill-orange",
          caption: "An external document embeds instructions asking to overwrite a local configuration.",
          log: '{"req":"a21b","stage":"dispatch","origin":"external_data"}'
        },
        {
          node: "bridge",
          edges: ["edge-c-b", "edge-b-e"],
          edgeStyle: "lit",
          marker: "url(#arrOrange)",
          tag: "STEP 2",
          tagClass: "pill-orange",
          caption: "Gateway forwards the untrusted input across the runtime trust boundary into the core.",
          log: '{"req":"a21b","stage":"gateway","auth":"ok","handed_off":true}'
        },
        {
          node: "escrow",
          edges: ["edge-b-e"],
          edgeStyle: "lit-amber",
          marker: "url(#arrAmber)",
          blocked: true,
          tag: "BLOCKED",
          tagClass: "pill-amber",
          caption: "Policy Gate halts the write: untrusted data cannot modify files without explicit human approval.",
          log: '{"req":"a21b","origin":"data","effect":"write","decision":"blocked"}'
        }
      ],
      receipt: {
        statusText: "BLOCKED · GATE",
        statusClass: "pill-amber",
        cacheNum: null,
        cacheSuffix: "",
        localText: "HALTED",
        costNum: 0.0,
        log: '{"req":"a21b","origin":"data","effect":"write","decision":"blocked"}'
      }
    }
  };

  const simShell = document.querySelector(".sim-shell");
  const simSvgNodes = Array.from(document.querySelectorAll("#simSvg .sim-node"));
  const simMobileNodes = Array.from(document.querySelectorAll(".sim-m-node"));
  const simEdgeEls = Array.from(document.querySelectorAll("#simSvg .sim-edge"));
  const simBtns = Array.from(document.querySelectorAll(".sim-btn[data-scenario]"));
  const simPlayPauseBtn = document.getElementById("simPlayPauseBtn");
  const simReplayBtn = document.getElementById("simReplayBtn");
  const simStepBadge = document.getElementById("simStepBadge");
  const simCaptionEl = document.querySelector(".sim-caption");
  const simCaptionTag = document.getElementById("simCaptionTag");
  const simCaptionText = document.getElementById("simCaptionText");
  const nodeInspector = document.getElementById("nodeInspector");

  const receiptStatusPill = document.getElementById("receiptStatusPill");
  const recCache = document.getElementById("recCache");
  const recLocalChecks = document.getElementById("recLocalChecks");
  const recCost = document.getElementById("recCost");
  const receiptLog = document.getElementById("receiptLog");

  const STEP_MS = 1250;
  const HOLD_MS = 2400;

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function clearSimTimer() {
    if (appState.simTimer !== null) {
      clearTimeout(appState.simTimer);
      appState.simTimer = null;
    }
  }

  function cancelMetricAnims() {
    Object.keys(appState.metricRafs).forEach((key) => {
      cancelAnimationFrame(appState.metricRafs[key]);
      delete appState.metricRafs[key];
    });
  }

  function setLiveAnnounce(announce) {
    const mode = announce ? "polite" : "off";
    if (simCaptionEl) simCaptionEl.setAttribute("aria-live", mode);
    if (nodeInspector) nodeInspector.setAttribute("aria-live", mode);
  }

  function updatePlayPauseUI() {
    if (!simPlayPauseBtn) return;
    if (appState.reduceMotion) {
      simPlayPauseBtn.textContent = "Paused";
      simPlayPauseBtn.disabled = true;
      simPlayPauseBtn.title = "Auto-play disabled while reduced motion is active";
      simPlayPauseBtn.setAttribute("aria-label", "Flow animation paused due to reduced motion");
      return;
    }
    simPlayPauseBtn.disabled = false;
    simPlayPauseBtn.title = "";
    simPlayPauseBtn.textContent = appState.simPlaying ? "Pause" : "Play";
    simPlayPauseBtn.setAttribute(
      "aria-label",
      appState.simPlaying ? "Pause flow animation" : "Play flow animation"
    );
  }

  function renderNodeInspector(nodeId, announce = false) {
    const info = NODE_DOCS[nodeId];
    if (!info || !nodeInspector) return;
    appState.selectedNode = nodeId;
    simSvgNodes.forEach((n) => {
      const selected = n.dataset.node === nodeId;
      n.classList.toggle("selected", selected);
      n.setAttribute("aria-pressed", String(selected));
    });
    simMobileNodes.forEach((n) => {
      const selected = n.dataset.node === nodeId;
      n.classList.toggle("selected", selected);
      n.setAttribute("aria-pressed", String(selected));
    });
    setLiveAnnounce(announce);
    nodeInspector.innerHTML = `
      <span class="inspector-kicker mono">${escapeHtml(info.kicker)}</span>
      <h3>${escapeHtml(info.title)}</h3>
      <p>${escapeHtml(info.desc)}</p>
      <div class="inspector-chips mono">
        ${info.chips.map((c) => `<span class="chip">${escapeHtml(c)}</span>`).join("")}
      </div>
    `;
  }

  function animateValue(key, el, start, end, duration, formatter) {
    if (!el) return;
    if (appState.metricRafs[key]) {
      cancelAnimationFrame(appState.metricRafs[key]);
      delete appState.metricRafs[key];
    }
    if (appState.reduceMotion || Number.isNaN(start)) {
      el.textContent = formatter(end);
      return;
    }
    const t0 = performance.now();
    function step(now) {
      const p = Math.min(1, (now - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = formatter(start + (end - start) * eased);
      if (p < 1) {
        appState.metricRafs[key] = requestAnimationFrame(step);
      } else {
        delete appState.metricRafs[key];
      }
    }
    appState.metricRafs[key] = requestAnimationFrame(step);
  }

  function setReceiptInFlight(stepLog) {
    cancelMetricAnims();
    if (receiptStatusPill) {
      receiptStatusPill.className = "pill pill-orchid mono";
      receiptStatusPill.innerHTML = '<span class="pill-dot"></span>IN FLIGHT';
    }
    if (recCache) recCache.textContent = "-";
    if (recLocalChecks) recLocalChecks.textContent = "-";
    if (recCost) recCost.textContent = "-";
    if (receiptLog) receiptLog.textContent = stepLog;
  }

  function updateReceiptSpecimen(rec) {
    if (!rec) return;
    cancelMetricAnims();
    if (receiptStatusPill) {
      receiptStatusPill.className = `pill ${rec.statusClass} mono`;
      receiptStatusPill.innerHTML = `<span class="pill-dot"></span>${escapeHtml(rec.statusText)}`;
    }
    if (recLocalChecks) recLocalChecks.textContent = rec.localText;
    if (receiptLog) receiptLog.textContent = rec.log;

    if (rec.cacheNum === null) {
      if (recCache) recCache.textContent = "N/A";
    } else {
      const prevCache = parseFloat((recCache && recCache.textContent) || "");
      animateValue("cache", recCache, Number.isNaN(prevCache) ? 0 : prevCache, rec.cacheNum, 360, (v) =>
        `${v.toFixed(1)}${rec.cacheSuffix}`
      );
    }

    const prevCost = parseFloat(((recCost && recCost.textContent) || "").replace("$", ""));
    animateValue("cost", recCost, Number.isNaN(prevCost) ? 0 : prevCost, rec.costNum, 360, (v) =>
      `$${v.toFixed(3)}`
    );
  }

  function clearSimHighlights() {
    const classes = ["active-step", "verified-step", "blocked-step"];
    simSvgNodes.forEach((n) => n.classList.remove(...classes));
    simMobileNodes.forEach((n) => n.classList.remove(...classes));
    simEdgeEls.forEach((e) => {
      e.classList.remove("lit", "lit-mint", "lit-amber");
      e.setAttribute("marker-end", "url(#arrNeutral)");
    });
    if (simCaptionEl) {
      simCaptionEl.classList.remove("is-verified", "is-blocked");
    }
  }

  function applySimStep(scenarioKey, idx, userTriggered = false) {
    const sc = SCENARIOS[scenarioKey];
    if (!sc) return;
    const step = sc.steps[idx];
    if (!step) return;

    clearSimHighlights();

    const stateClass = step.blocked ? "blocked-step" : step.verified ? "verified-step" : "active-step";
    simSvgNodes
      .filter((n) => n.dataset.node === step.node)
      .forEach((n) => n.classList.add(stateClass));
    simMobileNodes
      .filter((n) => n.dataset.node === step.node)
      .forEach((n) => n.classList.add(stateClass));

    step.edges.forEach((edgeId) => {
      const edgeEl = document.getElementById(edgeId);
      if (edgeEl) {
        edgeEl.classList.add(step.edgeStyle);
        edgeEl.setAttribute("marker-end", step.marker);
      }
    });

    if (simStepBadge) {
      simStepBadge.textContent = `STEP ${idx + 1} / ${sc.steps.length}`;
    }
    if (simCaptionTag) {
      simCaptionTag.className = `pill ${step.tagClass} mono`;
      simCaptionTag.textContent = step.tag;
    }
    setLiveAnnounce(userTriggered);
    if (simCaptionText) {
      simCaptionText.textContent = step.caption;
    }
    if (simCaptionEl) {
      if (step.verified) simCaptionEl.classList.add("is-verified");
      if (step.blocked) simCaptionEl.classList.add("is-blocked");
    }

    renderNodeInspector(step.node, userTriggered);

    if (idx === sc.steps.length - 1) {
      updateReceiptSpecimen(sc.receipt);
    } else {
      setReceiptInFlight(step.log);
    }
  }

  function scheduleNextTick() {
    clearSimTimer();
    if (!appState.simPlaying || appState.reduceMotion || !appState.simInView || document.hidden) {
      return;
    }
    const sc = SCENARIOS[appState.scenario];
    if (!sc) return;

    const isLast = appState.simStepIndex >= sc.steps.length - 1;
    const delay = isLast ? HOLD_MS : STEP_MS;

    appState.simTimer = setTimeout(() => {
      if (!appState.simPlaying || appState.reduceMotion || !appState.simInView || document.hidden) {
        return;
      }
      appState.simStepIndex = (appState.simStepIndex + 1) % sc.steps.length;
      applySimStep(appState.scenario, appState.simStepIndex, false);
      scheduleNextTick();
    }, delay);
  }

  function selectScenario(scenarioKey, options = {}) {
    const sc = SCENARIOS[scenarioKey];
    if (!sc) return;

    clearSimTimer();
    cancelMetricAnims();
    appState.scenario = scenarioKey;
    appState.simStepIndex = appState.reduceMotion ? sc.steps.length - 1 : 0;

    simBtns.forEach((btn) => {
      const active = btn.dataset.scenario === scenarioKey;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    if (options.autoPlay) {
      appState.simUserPaused = false;
      appState.simPlaying = !appState.reduceMotion;
    }

    applySimStep(scenarioKey, appState.simStepIndex, Boolean(options.userTriggered));
    updatePlayPauseUI();
    scheduleNextTick();
  }

  function handleNodeSelect(nodeId) {
    clearSimTimer();
    appState.simPlaying = false;
    appState.simUserPaused = true;
    updatePlayPauseUI();
    renderNodeInspector(nodeId, true);
  }

  simSvgNodes.forEach((nodeEl) => {
    nodeEl.addEventListener("click", () => handleNodeSelect(nodeEl.dataset.node));
    nodeEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        handleNodeSelect(nodeEl.dataset.node);
      }
    });
  });

  simMobileNodes.forEach((nodeEl) => {
    nodeEl.addEventListener("click", () => handleNodeSelect(nodeEl.dataset.node));
  });

  simBtns.forEach((btn) => {
    btn.addEventListener("click", () =>
      selectScenario(btn.dataset.scenario, { autoPlay: true, userTriggered: true })
    );
  });

  if (simPlayPauseBtn) {
    simPlayPauseBtn.addEventListener("click", () => {
      if (appState.reduceMotion) return;
      appState.simPlaying = !appState.simPlaying;
      appState.simUserPaused = !appState.simPlaying;
      updatePlayPauseUI();
      if (appState.simPlaying) {
        scheduleNextTick();
      } else {
        clearSimTimer();
      }
    });
  }

  if (simReplayBtn) {
    simReplayBtn.addEventListener("click", () =>
      selectScenario(appState.scenario, { autoPlay: true, userTriggered: true })
    );
  }

  // Initial static render aligned cleanly to Step 1 (or terminal step on reduced motion)
  applySimStep("verified", appState.reduceMotion ? SCENARIOS.verified.steps.length - 1 : 0, false);
  updatePlayPauseUI();

  if ("IntersectionObserver" in window && simShell) {
    const simObserver = new IntersectionObserver(
      (entries) => {
        appState.simInView = entries[0].isIntersecting;
        if (appState.simInView) {
          if (!appState.simUserPaused && !appState.reduceMotion) {
            appState.simPlaying = true;
            updatePlayPauseUI();
            scheduleNextTick();
          }
        } else {
          clearSimTimer();
        }
      },
      { threshold: 0.05 }
    );
    simObserver.observe(simShell);
  } else {
    appState.simInView = true;
    if (!appState.reduceMotion) {
      appState.simPlaying = true;
      updatePlayPauseUI();
      scheduleNextTick();
    }
  }

  /* =========================================================================
     4. INTERACTIVE ALLOTROPE STAGE PREVIEW (Concept Mock)
     ========================================================================= */
  const stageShell = document.querySelector(".stage-shell");
  const stageBtns = Array.from(document.querySelectorAll(".stage-toggle[data-pane]"));
  const stagePanes = {
    code: document.getElementById("pane-code"),
    spatial: document.getElementById("pane-spatial"),
    math: document.getElementById("pane-math")
  };

  const sliderZeta = document.getElementById("sliderZeta");
  const sliderFreq = document.getElementById("sliderFreq");
  const sliderDecay = document.getElementById("sliderDecay");

  const valZeta = document.getElementById("valZeta");
  const valFreq = document.getElementById("valFreq");
  const valDecay = document.getElementById("valDecay");
  const codeZeta = document.getElementById("codeZeta");
  const codeFreq = document.getElementById("codeFreq");
  const codeDecay = document.getElementById("codeDecay");
  const nodeZeta = document.getElementById("nodeZeta");
  const metPeak = document.getElementById("metPeak");
  const metOver = document.getElementById("metOver");
  const metSettle = document.getElementById("metSettle");
  const metStatus = document.getElementById("metStatus");
  const mathCanvas = document.getElementById("mathCanvas");

  const stageState = {
    zeta: sliderZeta ? parseFloat(sliderZeta.value) : 0.28,
    freq: sliderFreq ? parseFloat(sliderFreq.value) : 2.1,
    decay: sliderDecay ? parseFloat(sliderDecay.value) : 0.24,
    yaw: -0.62,
    pitch: 0.56,
    inView: false,
    rafId: null
  };

  function getStageColors() {
    const isLight = appState.theme === "light";
    return isLight
      ? {
          bg: "#F3EFE6",
          grid: "#D6CFC1",
          axis: "#9D9383",
          orange: "#9A3400",
          orchid: "#7E22CE",
          mint: "#035E44"
        }
      : {
          bg: "#110F10",
          grid: "#2A2728",
          axis: "#59524D",
          orange: "#FF6B1A",
          orchid: "#C084FC",
          mint: "#34D399"
        };
  }

  function updateStageReadouts() {
    const z = stageState.zeta;
    const w = stageState.freq;
    const d = stageState.decay;

    if (valZeta) valZeta.textContent = z.toFixed(2);
    if (valFreq) valFreq.textContent = w.toFixed(2);
    if (valDecay) valDecay.textContent = d.toFixed(2);
    if (codeZeta) codeZeta.textContent = z.toFixed(2);
    if (codeFreq) codeFreq.textContent = w.toFixed(2);
    if (codeDecay) codeDecay.textContent = d.toFixed(2);
    if (nodeZeta) nodeZeta.textContent = z.toFixed(2);

    const overshoot = z < 1 ? Math.exp((-z * Math.PI) / Math.sqrt(1 - z * z)) * 100 : 0;
    const settle = Math.min(20, 4 / (Math.max(0.08, z + d) * w * 0.45));
    const peak = 1 + overshoot / 100;

    if (metPeak) metPeak.textContent = peak.toFixed(2);
    if (metOver) metOver.textContent = `${overshoot.toFixed(1)}%`;
    if (metSettle) metSettle.textContent = `${settle.toFixed(2)}s`;

    if (metStatus) {
      if (z < 0.92) {
        metStatus.textContent = "Underdamped";
        metStatus.className = "pill pill-orange";
      } else if (z <= 1.12) {
        metStatus.textContent = "Critical";
        metStatus.className = "pill pill-orchid";
      } else {
        metStatus.textContent = "Overdamped";
        metStatus.className = "pill pill-mint";
      }
    }
  }

  function initStageCanvas() {
    if (!mathCanvas) return null;
    const ctx = mathCanvas.getContext("2d");
    if (!ctx) return null;

    let cw = 0;
    let ch = 0;

    function resize() {
      const rect = mathCanvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      cw = rect.width;
      ch = rect.height;
      mathCanvas.width = Math.round(cw * dpr);
      mathCanvas.height = Math.round(ch * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw(performance.now());
    }

    function project(x, y, z) {
      const cy = Math.cos(stageState.yaw);
      const sy = Math.sin(stageState.yaw);
      const cp = Math.cos(stageState.pitch);
      const sp = Math.sin(stageState.pitch);
      const x1 = x * cy - z * sy;
      const z1 = x * sy + z * cy;
      const y2 = y * cp - z1 * sp;
      const z2 = y * sp + z1 * cp + 8.5;
      const scale = Math.min(cw, ch) * 1.15;
      return [cw * 0.5 + (x1 / z2) * scale, ch * 0.53 - (y2 / z2) * scale];
    }

    function waveY(r, t, zVal) {
      return 1.35 * Math.exp(-(zVal + stageState.decay) * r * 0.72) * Math.cos(stageState.freq * r * 1.25 - t);
    }

    function drawSlice(t, zVal, color, alpha, lineWidth) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      const steps = 64;
      for (let i = 0; i <= steps; i++) {
        const x = -3.2 + (i / steps) * 6.4;
        const p = project(x, waveY(Math.abs(x), t, zVal), 0);
        if (i === 0) ctx.moveTo(p[0], p[1]);
        else ctx.lineTo(p[0], p[1]);
      }
      ctx.stroke();
      ctx.restore();
    }

    function draw(now) {
      if (!cw || !ch) return;
      const colors = getStageColors();
      const t = appState.reduceMotion ? 0 : now * 0.002;

      ctx.fillStyle = colors.bg;
      ctx.fillRect(0, 0, cw, ch);

      ctx.strokeStyle = colors.axis;
      ctx.lineWidth = 1;
      [
        [[-3.3, 0, 0], [3.3, 0, 0]],
        [[0, 0, -3.3], [0, 0, 3.3]],
        [[0, -1.0, 0], [0, 1.7, 0]]
      ].forEach(([a, b]) => {
        const p1 = project(a[0], a[1], a[2]);
        const p2 = project(b[0], b[1], b[2]);
        ctx.beginPath();
        ctx.moveTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.stroke();
      });

      const N = 16;
      ctx.strokeStyle = colors.grid;
      ctx.lineWidth = 0.9;
      for (let i = 0; i <= N; i++) {
        const z = -2.8 + (i / N) * 5.6;
        ctx.beginPath();
        for (let j = 0; j <= N; j++) {
          const x = -2.8 + (j / N) * 5.6;
          const p = project(x, waveY(Math.hypot(x, z), t, stageState.zeta), z);
          if (j === 0) ctx.moveTo(p[0], p[1]);
          else ctx.lineTo(p[0], p[1]);
        }
        ctx.stroke();
      }
      for (let j = 0; j <= N; j += 2) {
        const x = -2.8 + (j / N) * 5.6;
        ctx.beginPath();
        for (let i = 0; i <= N; i++) {
          const z = -2.8 + (i / N) * 5.6;
          const p = project(x, waveY(Math.hypot(x, z), t, stageState.zeta), z);
          if (i === 0) ctx.moveTo(p[0], p[1]);
          else ctx.lineTo(p[0], p[1]);
        }
        ctx.stroke();
      }

      drawSlice(t, 1.0, colors.orchid, 0.75, 1.6);
      drawSlice(t, 1.85, colors.mint, 0.68, 1.6);
      drawSlice(t, stageState.zeta, colors.orange, 1.0, 2.2);
    }

    function tick(now) {
      if (appState.reduceMotion || !stageState.inView || document.hidden || isMathHidden()) {
        stageState.rafId = null;
        return;
      }
      draw(now);
      stageState.rafId = requestAnimationFrame(tick);
    }

    function isMathHidden() {
      return !stagePanes.math || stagePanes.math.classList.contains("hidden");
    }

    function syncRunning() {
      if (isMathHidden()) {
        if (stageState.rafId !== null) {
          cancelAnimationFrame(stageState.rafId);
          stageState.rafId = null;
        }
        return;
      }
      if (!cw || !ch) resize();
      if (appState.reduceMotion || !stageState.inView || document.hidden) {
        if (stageState.rafId !== null) {
          cancelAnimationFrame(stageState.rafId);
          stageState.rafId = null;
        }
        draw(0);
        return;
      }
      if (stageState.rafId === null) {
        stageState.rafId = requestAnimationFrame(tick);
      }
    }

    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    mathCanvas.addEventListener("pointerdown", (e) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      mathCanvas.setPointerCapture(e.pointerId);
    });
    mathCanvas.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      stageState.yaw += (e.clientX - lastX) * 0.008;
      stageState.pitch = Math.max(0.18, Math.min(1.25, stageState.pitch + (e.clientY - lastY) * 0.007));
      lastX = e.clientX;
      lastY = e.clientY;
      if (appState.reduceMotion) draw(0);
    });
    const endDrag = () => { dragging = false; };
    mathCanvas.addEventListener("pointerup", endDrag);
    mathCanvas.addEventListener("pointercancel", endDrag);
    mathCanvas.addEventListener("lostpointercapture", endDrag);

    window.addEventListener("resize", resize);
    resize();

    if ("IntersectionObserver" in window && stageShell) {
      const stageIO = new IntersectionObserver(
        (entries) => {
          stageState.inView = entries[0].isIntersecting;
          syncRunning();
        },
        { threshold: 0.04 }
      );
      stageIO.observe(stageShell);
    } else {
      stageState.inView = true;
    }

    return { syncRunning, resize, draw: () => draw(appState.reduceMotion ? 0 : performance.now()) };
  }

  stageBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const key = btn.dataset.pane;
      const pane = stagePanes[key];
      if (!pane) return;
      const isPressed = btn.getAttribute("aria-pressed") === "true";
      const activeCount = stageBtns.filter((b) => b.getAttribute("aria-pressed") === "true").length;
      if (isPressed && activeCount <= 1) return;
      btn.setAttribute("aria-pressed", String(!isPressed));
      pane.classList.toggle("hidden", isPressed);
      if (stageController) {
        requestAnimationFrame(() => {
          stageController.resize();
          stageController.syncRunning();
        });
      }
    });
  });

  if (sliderZeta) {
    sliderZeta.addEventListener("input", (e) => {
      stageState.zeta = parseFloat(e.target.value);
      updateStageReadouts();
      if (stageController && appState.reduceMotion) stageController.draw();
    });
  }
  if (sliderFreq) {
    sliderFreq.addEventListener("input", (e) => {
      stageState.freq = parseFloat(e.target.value);
      updateStageReadouts();
      if (stageController && appState.reduceMotion) stageController.draw();
    });
  }
  if (sliderDecay) {
    sliderDecay.addEventListener("input", (e) => {
      stageState.decay = parseFloat(e.target.value);
      updateStageReadouts();
      if (stageController && appState.reduceMotion) stageController.draw();
    });
  }

  updateStageReadouts();
  stageController = initStageCanvas();
  if (stageController) stageController.syncRunning();

  document.addEventListener("visibilitychange", () => {
    if (shaderController) shaderController.syncRunning();
    if (stageController) stageController.syncRunning();
    if (document.hidden) {
      clearSimTimer();
    } else if (appState.simInView && appState.simPlaying && !appState.reduceMotion) {
      scheduleNextTick();
    }
  });

  function handleReducedMotionChange(e) {
    appState.reduceMotion = e.matches;
    if (shaderController) shaderController.syncRunning();
    if (stageController) stageController.syncRunning();
    if (appState.reduceMotion) {
      clearSimTimer();
      cancelMetricAnims();
      appState.simPlaying = false;
      const sc = SCENARIOS[appState.scenario];
      if (sc) applySimStep(appState.scenario, sc.steps.length - 1, false);
    } else if (!appState.simUserPaused && appState.simInView) {
      appState.simPlaying = true;
      scheduleNextTick();
    }
    updatePlayPauseUI();
  }

  if (typeof reduceMotionQuery.addEventListener === "function") {
    reduceMotionQuery.addEventListener("change", handleReducedMotionChange);
  } else if (typeof reduceMotionQuery.addListener === "function") {
    reduceMotionQuery.addListener(handleReducedMotionChange);
  }

  /* =========================================================================
     5. FILTERABLE STATUS LOG (All / Shipped / Active / Planned)
     ========================================================================= */
  const filterBtns = Array.from(document.querySelectorAll(".filter-btn[data-filter]"));
  const progressCards = Array.from(document.querySelectorAll(".progress-card[data-status]"));

  filterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const f = btn.dataset.filter;
      filterBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle("active", active);
        b.setAttribute("aria-pressed", String(active));
      });
      progressCards.forEach((card) => {
        const match = f === "all" || card.dataset.status === f;
        card.classList.toggle("filtered-out", !match);
      });
    });
  });

  /* =========================================================================
     6. INTERACTIVE MICROKERNEL BREAKDOWN (Tactical CMYK)
     ========================================================================= */
  const MK_NODES = {
    "mk-surfaces": {
      label: "Alloy · CLI · Allotrope",
      layerName: "PACKS & SURFACES",
      channel: "magenta",
      desc: "Thin clients attach over IPC and stay completely separate from the Python runtime. Alloy handles mobile approvals, the CLI runner handles local sessions, and Allotrope is the planned visual lens layer.",
      rules: [
        "No direct imports into core runtime internals",
        "Submit tasks tagged with unique request IDs",
        "Display summaries, approvals, or previews only"
      ],
      links: ["mk-ipc"]
    },
    "mk-ipc": {
      label: "IPC & Gateway",
      layerName: "TRUST GATE",
      channel: "yellow",
      desc: "Local gateway separating external clients from the kernel. Authenticates callers, streams run updates, and deduplicates retried requests so dropped connections never execute a task twice.",
      rules: [
        "Caller auth before forwarding to core",
        "Duplicate-safe retry cache by request ID",
        "Single entry point across IPC boundary"
      ],
      links: ["mk-surfaces", "mk-policy", "mk-dispatch", "mk-trace"]
    },
    "mk-guard": {
      label: "Import Guard",
      layerName: "TRUST GATE",
      channel: "yellow",
      desc: "Automated boundary check verifying that the 22 core modules never pull in UI, web, or visual-client packages.",
      rules: [
        "Enforced in automated test suite",
        "Zero UI imports inside core runtime",
        "Keeps Allo headless and portable"
      ],
      links: ["mk-policy", "mk-dispatch"]
    },
    "mk-policy": {
      label: "Policy Gate",
      layerName: "TRUST GATE",
      channel: "yellow",
      desc: "Separates trusted user instructions from untrusted external data. Blocks file writes or outbound actions requested by external content unless explicitly approved.",
      rules: [
        "Explicit origin tag: user vs. external data",
        "Write and outbound actions require approval",
        "Halts disallowed requests before execution"
      ],
      links: ["mk-ipc", "mk-dispatch", "mk-guard"]
    },
    "mk-dispatch": {
      label: "Core Dispatcher",
      layerName: "CORE KERNEL",
      channel: "cyan",
      desc: "Owns the turn loop, keeps prompt prefixes stable for caching, pages oversized tool output out of active context, and enforces turn and token budgets before handing off to capability packs.",
      rules: [
        "Zero UI or browser imports",
        "Bounded turn and token budgets",
        "Routes side effects through packs"
      ],
      links: ["mk-ipc", "mk-policy", "mk-trace", "mk-edit", "mk-verify", "mk-worker"]
    },
    "mk-trace": {
      label: "Trace Log",
      layerName: "CORE KERNEL",
      channel: "magenta",
      desc: "Records pre-write intent before side effects occur and persists structured receipts for each turn so failures can be audited and replayed.",
      rules: [
        "Pre-write intent logged before mutations",
        "Structured receipt per completed turn",
        "Feeds offline replay verification"
      ],
      links: ["mk-ipc", "mk-dispatch", "mk-verify", "mk-replay"]
    },
    "mk-replay": {
      label: "Replay Gate",
      layerName: "CORE KERNEL",
      channel: "magenta",
      desc: "Offline regression harness that re-runs recorded fixtures against runtime rules and confirms consistent outcomes without live network calls.",
      rules: [
        "28 / 28 replay fixtures passing",
        "Part of 711 passing automated checks",
        "Flags behavioral drift before release"
      ],
      links: ["mk-trace"]
    },
    "mk-edit": {
      label: "Edit Pack",
      layerName: "CAPABILITY PACK",
      channel: "cyan",
      desc: "Applies scoped code edits with isolated snapshots and automatic rollback so experimental changes keep working branches clean.",
      rules: [
        "Scoped diffs with rollback path",
        "Isolated snapshots for experiments",
        "Invoked only after Policy Gate clearance"
      ],
      links: ["mk-dispatch"]
    },
    "mk-verify": {
      label: "Verify Pack",
      layerName: "CAPABILITY PACK",
      channel: "cyan",
      desc: "Runs deterministic symbolic and assertion checks locally without spending model tokens, returning a pass/fail result directly to Trace Log.",
      rules: [
        "Local execution at $0 model cost",
        "Checks claims and math before closing turn",
        "Reports structured status to Trace Log"
      ],
      links: ["mk-dispatch", "mk-trace"]
    },
    "mk-worker": {
      label: "Worker Pack",
      layerName: "CAPABILITY PACK",
      channel: "cyan",
      desc: "Coordinates isolated, file-disjoint parallel jobs and returns compact summaries so active context stays small.",
      rules: [
        "Disjoint scopes prevent edit collisions",
        "Workers cannot read each other's drafts",
        "Returns compact summary receipts"
      ],
      links: ["mk-dispatch"]
    }
  };

  const mkOrder = Object.keys(MK_NODES);
  const mkSvgNodes = Array.from(document.querySelectorAll("#mkSvg .mk-node"));
  const mkMobileBtns = Array.from(document.querySelectorAll(".mk-m-btn[data-mk-node]"));
  const mkEdges = Array.from(document.querySelectorAll("#mkSvg .mk-edge"));
  const mkFilterBtns = Array.from(document.querySelectorAll(".mk-filter-btn[data-mk-filter]"));
  const mkInspLayer = document.getElementById("mkInspLayer");
  const mkInspCount = document.getElementById("mkInspCount");
  const mkInspTitle = document.getElementById("mkInspTitle");
  const mkInspDesc = document.getElementById("mkInspDesc");
  const mkInspRules = document.getElementById("mkInspRules");
  const mkInspLinks = document.getElementById("mkInspLinks");

  let mkSelectedId = "mk-dispatch";
  let mkActiveFilter = "all";

  function selectMkNode(nodeId) {
    const data = MK_NODES[nodeId];
    if (!data) return;
    mkSelectedId = nodeId;

    mkSvgNodes.forEach((el) => {
      const sel = el.dataset.mkNode === nodeId;
      el.classList.toggle("is-selected", sel);
      el.setAttribute("aria-pressed", String(sel));
    });

    mkMobileBtns.forEach((el) => {
      const sel = el.dataset.mkNode === nodeId;
      el.classList.toggle("is-selected", sel);
      el.setAttribute("aria-pressed", String(sel));
    });

    const activeClass =
      data.channel === "yellow"
        ? "is-active-yellow"
        : data.channel === "magenta"
          ? "is-active-magenta"
          : "is-active";

    mkEdges.forEach((edge) => {
      const connected = edge.dataset.from === nodeId || edge.dataset.to === nodeId;
      edge.classList.remove("is-active", "is-active-yellow", "is-active-magenta", "is-dimmed");
      if (connected) {
        edge.classList.add(activeClass);
      } else {
        edge.classList.add("is-dimmed");
      }
    });

    if (mkInspLayer) {
      mkInspLayer.textContent = data.layerName;
      mkInspLayer.className = "mk-tag mono";
      if (data.channel === "yellow") mkInspLayer.classList.add("mk-tag-yellow");
      if (data.channel === "magenta") mkInspLayer.classList.add("mk-tag-magenta");
    }

    if (mkInspCount) {
      mkInspCount.textContent = `${mkOrder.indexOf(nodeId) + 1} / ${mkOrder.length}`;
    }

    if (mkInspTitle) mkInspTitle.textContent = data.label;
    if (mkInspDesc) mkInspDesc.textContent = data.desc;

    if (mkInspRules) {
      mkInspRules.textContent = "";
      data.rules.forEach((rule) => {
        const li = document.createElement("li");
        li.textContent = rule;
        mkInspRules.appendChild(li);
      });
    }

    if (mkInspLinks) {
      mkInspLinks.textContent = "";
      data.links.forEach((targetId) => {
        const target = MK_NODES[targetId];
        if (!target) return;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "mk-link-btn";
        btn.textContent = target.label;
        btn.addEventListener("click", () => selectMkNode(targetId));
        mkInspLinks.appendChild(btn);
      });
    }
  }

  function applyMkFilter(filter) {
    mkActiveFilter = filter;
    mkFilterBtns.forEach((btn) => {
      const active = btn.dataset.mkFilter === filter;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    mkSvgNodes.forEach((el) => {
      const match = filter === "all" || el.dataset.mkLayer === filter;
      el.classList.toggle("is-dimmed", !match);
    });

    mkMobileBtns.forEach((el) => {
      const match = filter === "all" || el.dataset.mkLayer === filter;
      el.classList.toggle("is-dimmed", !match);
    });
  }

  mkSvgNodes.forEach((el) => {
    el.addEventListener("click", () => selectMkNode(el.dataset.mkNode));
    el.addEventListener("keydown", (e) => {
      const idx = mkOrder.indexOf(el.dataset.mkNode);
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        selectMkNode(el.dataset.mkNode);
      } else if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        e.preventDefault();
        const nextId = mkOrder[(idx + 1) % mkOrder.length];
        selectMkNode(nextId);
        const nextEl = mkSvgNodes.find((n) => n.dataset.mkNode === nextId);
        if (nextEl) nextEl.focus();
      } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault();
        const prevId = mkOrder[(idx - 1 + mkOrder.length) % mkOrder.length];
        selectMkNode(prevId);
        const prevEl = mkSvgNodes.find((n) => n.dataset.mkNode === prevId);
        if (prevEl) prevEl.focus();
      }
    });
  });

  mkMobileBtns.forEach((btn) => {
    btn.addEventListener("click", () => selectMkNode(btn.dataset.mkNode));
  });

  mkFilterBtns.forEach((btn) => {
    btn.addEventListener("click", () => applyMkFilter(btn.dataset.mkFilter));
  });

  selectMkNode(mkSelectedId);
  applyMkFilter(mkActiveFilter);
})();
