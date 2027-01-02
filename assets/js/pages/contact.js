/* Contact & Channels Page Script */
document.addEventListener('DOMContentLoaded', () => {
  const SVG_NS = 'http://www.w3.org/2000/svg';

  // Safe inline SVG path map keyed by normalized channel id/name
  const ICON_PATHS = {
    github:
      'M12 1C5.923 1 1 5.923 1 12c0 4.867 3.149 8.979 7.521 10.436.55.096.756-.233.756-.522 0-.262-.013-1.128-.013-2.049-2.764.509-3.479-.674-3.699-1.292-.124-.317-.66-1.293-1.127-1.554-.385-.207-.936-.715-.014-.729.866-.014 1.485.797 1.691 1.128.99 1.663 2.571 1.196 3.204.907.096-.745.383-1.253.734-1.541-2.459-.279-5.04-1.233-5.04-5.455 0-1.204.432-2.188 1.142-2.957-.115-.282-.497-1.401.109-2.921 0 0 .93-.299 3.047 1.138.887-.247 1.838-.371 2.792-.375.954.004 1.905.128 2.792.375 2.117-1.437 3.045-1.138 3.045-1.138.607 1.52.225 2.639.11 2.921.711.769 1.141 1.753 1.141 2.957 0 4.232-2.585 5.172-5.05 5.451.413.356.782 1.056.782 2.128 0 1.535-.013 2.773-.013 3.153 0 .292.206.623.756.522C19.851 20.979 23 16.867 23 12c0-6.077-4.923-11-11-11Z',
    youtube:
      'M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z',
    substack:
      'M22.539 8.242H1.46V5.406h21.08v2.836zM1.46 10.812V24L12 18.11 22.54 24V10.812H1.46zM22.54 0H1.46v2.836h21.08V0z',
    itch:
      'M3.13 1.338C2.08 1.96.02 4.328 0 4.95v1.03c0 1.303 1.22 2.45 2.325 2.45 1.33 0 2.436-1.102 2.436-2.41 0 1.308 1.07 2.41 2.4 2.41 1.328 0 2.362-1.102 2.362-2.41 0 1.308 1.137 2.41 2.466 2.41h.024c1.33 0 2.466-1.102 2.466-2.41 0 1.308 1.034 2.41 2.363 2.41 1.33 0 2.4-1.102 2.4-2.41 0 1.308 1.106 2.41 2.435 2.41C22.78 8.43 24 7.282 24 5.98V4.95c-.02-.62-2.082-2.99-3.13-3.612-3.253-.114-5.508-.134-8.87-.133-3.362 0-7.945.053-8.87.133zm6.376 6.477a2.74 2.74 0 0 1-.468.602c-.5.49-1.19.795-1.947.795a2.786 2.786 0 0 1-1.95-.795c-.182-.178-.32-.37-.446-.59-.127.222-.303.412-.486.59a2.788 2.788 0 0 1-1.95.795c-.092 0-.187-.025-.264-.052-.107 1.113-.152 2.176-.168 2.95v.005l-.006 1.167c.02 2.334-.23 7.564 1.03 8.85 1.952.454 5.545.662 9.15.663 3.605 0 7.198-.21 9.15-.664 1.26-1.284 1.01-6.514 1.03-8.848l-.006-1.167v-.004c-.016-.775-.06-1.838-.168-2.95-.077.026-.172.052-.263.052a2.788 2.788 0 0 1-1.95-.795c-.184-.178-.36-.368-.486-.59-.127.22-.265.412-.447.59a2.786 2.786 0 0 1-1.95.794c-.76 0-1.446-.303-1.948-.793a2.74 2.74 0 0 1-.468-.602 2.738 2.738 0 0 1-.463.602 2.787 2.787 0 0 1-1.95.794h-.16a2.787 2.787 0 0 1-1.95-.793 2.738 2.738 0 0 1-.464-.602zm-2.004 2.59v.002c.795.002 1.5 0 2.373.953.687-.072 1.406-.108 2.125-.107.72 0 1.438.035 2.125.107.873-.953 1.578-.95 2.372-.953.376 0 1.876 0 2.92 2.934l1.123 4.028c.832 2.995-.266 3.068-1.636 3.07-2.03-.075-3.156-1.55-3.156-3.025-1.124.184-2.436.276-3.828.277-1.392 0-2.704-.093-3.828-.277 0 1.475-1.126 2.95-3.156 3.026-1.37-.004-2.468-.077-1.636-3.072l1.122-4.027c1.045-2.934 2.545-2.934 2.92-2.934zM12 12.714c-.002.002-2.14 1.964-2.523 2.662l1.4-.056v1.22c0 .056.56.033 1.123.007.562.026 1.124.05 1.124-.008v-1.22l1.4.055C14.138 14.677 12 12.713 12 12.713z',
    kofi:
      'M11.351 2.715c-2.7 0-4.986.025-6.83.26C2.078 3.285 0 5.154 0 8.61c0 3.506.182 6.13 1.585 8.493 1.584 2.701 4.233 4.182 7.662 4.182h.83c4.209 0 6.494-2.234 7.637-4a9.5 9.5 0 0 0 1.091-2.338C21.792 14.688 24 12.22 24 9.208v-.415c0-3.247-2.13-5.507-5.792-5.87-1.558-.156-2.65-.208-6.857-.208m0 1.947c4.208 0 5.09.052 6.571.182 2.624.311 4.13 1.584 4.13 4v.39c0 2.156-1.792 3.844-3.87 3.844h-.935l-.156.649c-.208 1.013-.597 1.818-1.039 2.546-.909 1.428-2.545 3.064-5.922 3.064h-.805c-2.571 0-4.831-.883-6.078-3.195-1.09-2-1.298-4.155-1.298-7.506 0-2.181.857-3.402 3.012-3.714 1.533-.233 3.559-.26 6.39-.26m6.547 2.287c-.416 0-.65.234-.65.546v2.935c0 .311.234.545.65.545 1.324 0 2.051-.754 2.051-2s-.727-2.026-2.052-2.026m-10.39.182c-1.818 0-3.013 1.48-3.013 3.142 0 1.533.858 2.857 1.949 3.897.727.701 1.87 1.429 2.934 1.896a1.47 1.47 0 0 0 1.247 0c1.064-.467 2.207-1.195 2.934-1.896 1.091-1.04 1.949-2.364 1.949-3.897 0-1.662-1.195-3.142-3.013-3.142-1.091 0-1.87.649-2.493 1.351-.623-.702-1.402-1.351-2.493-1.351',
    linkedin:
      'M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z',
    email:
      'M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z',
    pgp: 'M12.65 10C11.83 7.67 9.61 6 7 6c-3.31 0-6 2.69-6 6s2.69 6 6 6c2.61 0 4.83-1.67 5.65-4H17v4h4v-4h2v-4H12.65zM7 14c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2z',
  };

  const FALLBACK_SOCIALS = [
    { id: 'github', name: 'GitHub', url: 'https://github.com/derkyzer' },
    { id: 'youtube', name: 'YouTube', url: 'https://youtube.com/@kyzerweber' },
    { id: 'substack', name: 'Substack', url: 'https://substack.com/@kyzerweber' },
    { id: 'itch', name: 'itch.io', url: 'https://kyzerweber.itch.io/' },
    { id: 'kofi', name: 'Ko-fi', url: 'https://ko-fi.com/kyzerweber' },
    { id: 'linkedin', name: 'LinkedIn', url: 'https://www.linkedin.com/in/kyzerw' },
  ];

  const ring = document.getElementById('radarRing');
  const viewport = document.getElementById('radarViewport');
  const targetName = document.getElementById('targetName');
  const channelsRack = document.getElementById('channelsRack');
  const senderNameInput = document.getElementById('senderName');
  const senderEmailInput = document.getElementById('senderEmail');
  const senderMessageInput = document.getElementById('senderMessage');
  const directMessagePanel = document.getElementById('directMessagePanel');
  const resumeFormJump = document.getElementById('resumeFormJump');
  const emailCopyChip = document.getElementById('emailCopyChip');
  const copyEmailBtn = document.getElementById('copyEmailBtn');

  const RADIUS = 100;
  let nodes = [];
  let socialsList = FALLBACK_SOCIALS;
  let pgpEnabled = false;
  let pgpFingerprint = '';
  let currentTilt = 60;
  let currentAngle = 0;
  let angularVelocity = 0.0055;
  const BASE_SPEED = 0.0055;
  const DRAG_SENSITIVITY = 0.0085;
  const DRAG_THRESHOLD_PX = 10;
  const FRICTION = 0.945;
  const MAX_VELOCITY = 0.22;
  let isHovered = false;
  let isPointerDown = false;
  let isDragging = false;
  let activePointerId = null;
  let dragStartX = 0;
  let dragStartY = 0;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let lastPointerAngle = 0;
  let lastMoveTime = 0;

  function wrapPi(rad) {
    let a = rad;
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function pointerAngleOnEllipse(clientX, clientY) {
    if (!viewport) return 0;
    const rect = viewport.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const rx = Math.max(1, rect.width * 0.5);
    const ry = Math.max(1, rect.height * 0.5);
    return Math.atan2((clientY - cy) / ry, (clientX - cx) / rx);
  }
  let dragDistance = 0;
  let suppressClick = false;
  let suppressClickTimer = null;
  let hoveredNodeName = null;
  let rafId = null;

  const reducedMotionQuery = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

  function isMotionReduced() {
    return (
      document.body.classList.contains('reduce-motion') ||
      (reducedMotionQuery ? reducedMotionQuery.matches : false)
    );
  }

  function safeChannelUrl(raw) {
    if (typeof raw !== 'string' || !raw.trim()) return null;
    const trimmed = raw.trim();
    if (trimmed.toLowerCase().startsWith('mailto:')) {
      return trimmed;
    }
    try {
      const url = new URL(trimmed);
      if (url.protocol === 'http:' || url.protocol === 'https:') {
        return url.href;
      }
      return null;
    } catch {
      return null;
    }
  }

  function iconKeyFor(item) {
    const raw = String(item.id || item.key || item.name || '').toLowerCase();
    if (raw.includes('github') || raw === 'gh') return 'github';
    if (raw.includes('youtube')) return 'youtube';
    if (raw.includes('substack')) return 'substack';
    if (raw.includes('itch')) return 'itch';
    if (raw.includes('kofi') || raw.includes('ko-fi')) return 'kofi';
    if (raw.includes('linkedin')) return 'linkedin';
    if (raw.includes('mail') || raw.includes('email') || raw.includes('form')) return 'email';
    if (raw.includes('pgp')) return 'pgp';
    return 'email';
  }

  function createIconSvg(item) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', item.viewBox || '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');

    const pathEl = document.createElementNS(SVG_NS, 'path');
    const pathData =
      typeof item.svgPath === 'string' && item.svgPath.trim()
        ? item.svgPath.trim()
        : typeof item.path === 'string' && item.path.trim()
        ? item.path.trim()
        : ICON_PATHS[iconKeyFor(item)] || ICON_PATHS.email;
    pathEl.setAttribute('d', pathData);
    svg.appendChild(pathEl);
    return svg;
  }

  function normalizeSocials(rawList) {
    if (!Array.isArray(rawList) || rawList.length === 0) {
      return FALLBACK_SOCIALS;
    }
    const cleaned = rawList
      .filter((item) => item && typeof item === 'object' && typeof item.name === 'string')
      .map((item) => ({
        id: item.id || item.key || item.name,
        name: item.name.trim(),
        label: typeof item.label === 'string' ? item.label.trim() : item.name.trim(),
        url: item.url ? safeChannelUrl(item.url) : null,
        svgPath: item.svgPath || item.path || null,
        viewBox: typeof item.viewBox === 'string' ? item.viewBox : null,
      }))
      .filter((item) => item.name.length > 0);
    return cleaned.length > 0 ? cleaned : FALLBACK_SOCIALS;
  }

  function setIdleReadout() {
    if (!targetName || hoveredNodeName) return;
    const pointerInside = Boolean(viewport && typeof viewport.matches === 'function' && viewport.matches(':hover'));
    if (isDragging) {
      targetName.textContent = 'Spinning';
    } else if (isMotionReduced()) {
      targetName.textContent = 'Stationary';
    } else if (isHovered || pointerInside) {
      targetName.textContent = 'Paused';
    } else {
      targetName.textContent = 'Rotating';
    }
  }

  function focusFormField(preferEmail = false) {
    const el = preferEmail && senderEmailInput ? senderEmailInput : senderNameInput;
    if (el) el.focus();
  }

  function renderRadarNodes(items) {
    if (!ring) return;
    const frag = document.createDocumentFragment();
    nodes = [];

    items.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'radar-node';
      btn.setAttribute('aria-label', item.name);
      btn.title = item.name;
      btn.appendChild(createIconSvg(item));

      btn.addEventListener('mouseenter', () => {
        hoveredNodeName = item.name;
        if (targetName) targetName.textContent = item.name;
      });
      btn.addEventListener('mouseleave', () => {
        hoveredNodeName = null;
        setIdleReadout();
      });
      btn.addEventListener('focus', () => {
        hoveredNodeName = item.name;
        if (targetName) targetName.textContent = item.name;
      });
      btn.addEventListener('blur', () => {
        hoveredNodeName = null;
        setIdleReadout();
      });
      btn.addEventListener('click', (e) => {
        if (suppressClick) {
          suppressClick = false;
          if (suppressClickTimer) {
            clearTimeout(suppressClickTimer);
            suppressClickTimer = null;
          }
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        if (item.url && !item.url.toLowerCase().startsWith('mailto:')) {
          window.open(item.url, '_blank', 'noopener,noreferrer');
        } else {
          focusFormField(false);
        }
      });

      frag.appendChild(btn);
      nodes.push(btn);
    });

    ring.replaceChildren(frag);
  }

  function copyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text);
    }
    return new Promise((resolve, reject) => {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) resolve();
        else reject(new Error('execCommand copy failed'));
      } catch (err) {
        reject(err);
      }
    });
  }

  function attachPgpHandler(pill, textEl) {
    if (!pill || !textEl) return;
    let resetTimer = null;
    const defaultLabel = `PGP · ${pgpFingerprint}`;
    textEl.textContent = defaultLabel;

    pill.addEventListener('click', () => {
      if (resetTimer) clearTimeout(resetTimer);
      copyText(pgpFingerprint)
        .then(() => {
          pill.classList.remove('is-error');
          pill.classList.add('is-copied');
          textEl.textContent = 'Copied';
          resetTimer = setTimeout(() => {
            pill.classList.remove('is-copied');
            textEl.textContent = defaultLabel;
          }, 2000);
        })
        .catch(() => {
          pill.classList.remove('is-copied');
          pill.classList.add('is-error');
          textEl.textContent = 'Copy failed';
          resetTimer = setTimeout(() => {
            pill.classList.remove('is-error');
            textEl.textContent = defaultLabel;
          }, 2000);
        });
    });
  }

  function renderChannelPills(items) {
    if (!channelsRack) return;
    const frag = document.createDocumentFragment();

    items.forEach((item) => {
      const isDirectForm = !item.url || item.url.toLowerCase().startsWith('mailto:');
      const el = document.createElement('a');
      el.className = 'channel-pill glow-container';
      el.appendChild(createIconSvg(item));

      const span = document.createElement('span');
      span.textContent = item.label || item.name;
      el.appendChild(span);

      if (isDirectForm) {
        el.href = item.url || '#contactForm';
        el.addEventListener('click', (e) => {
          e.preventDefault();
          focusFormField(true);
        });
      } else {
        el.href = item.url;
        el.target = '_blank';
        el.rel = 'noopener noreferrer';
      }

      frag.appendChild(el);
    });

    if (pgpEnabled && pgpFingerprint) {
      const pgpBtn = document.createElement('button');
      pgpBtn.type = 'button';
      pgpBtn.className = 'channel-pill glow-container pgp-pill';
      pgpBtn.id = 'pgpChannelPill';
      pgpBtn.title = 'Copy PGP fingerprint';
      pgpBtn.setAttribute('aria-label', `Copy PGP key fingerprint ${pgpFingerprint}`);
      pgpBtn.appendChild(createIconSvg({ id: 'pgp' }));

      const pgpText = document.createElement('span');
      pgpText.id = 'pgpText';
      pgpBtn.appendChild(pgpText);
      attachPgpHandler(pgpBtn, pgpText);

      frag.appendChild(pgpBtn);
    }
    channelsRack.replaceChildren(frag);
  }

  function applyStationaryLayout() {
    if (!ring) return;
    currentTilt = 0;
    ring.style.transform = 'rotateX(0deg)';
    nodes.forEach((node, index) => {
      const angle = (index / nodes.length) * Math.PI * 2;
      const x = Math.cos(angle) * RADIUS;
      const y = Math.sin(angle) * RADIUS;
      node.style.zIndex = '1';
      node.style.opacity = '1';
      node.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 5px) rotateX(0deg) scale(1)`;
    });
    setIdleReadout();
  }

  function stopLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function animateRing() {
    const reduced = isMotionReduced();
    const pointerInside = Boolean(viewport && typeof viewport.matches === 'function' && viewport.matches(':hover'));
    const engaged = isHovered || pointerInside || Boolean(hoveredNodeName);

    if (reduced && !isDragging && Math.abs(angularVelocity) < 0.0005) {
      angularVelocity = 0;
      stopLoop();
      applyStationaryLayout();
      return;
    }

    // Only lay back down while actively spinning/dragging; stand straight up (0deg) on hover/focus
    const targetTilt = isDragging ? 52 : (engaged || reduced) ? 0 : 60;
    const tiltLerp = isDragging ? 0.16 : engaged ? 0.18 : 0.09;
    if (Math.abs(targetTilt - currentTilt) > 0.01) {
      currentTilt += (targetTilt - currentTilt) * tiltLerp;
    } else {
      currentTilt = targetTilt;
    }

    if (!isDragging) {
      if (reduced) {
        currentAngle += angularVelocity;
        angularVelocity *= 0.92;
      } else if (hoveredNodeName) {
        // Hard-stop under the cursor when hovering a node so clicking is effortless
        angularVelocity = 0;
      } else if (engaged) {
        // Stop promptly when mousing over the frame so icons sit still and clickable
        currentAngle += angularVelocity;
        angularVelocity *= 0.72;
        if (Math.abs(angularVelocity) < 0.002) angularVelocity = 0;
      } else {
        // Ease smoothly from throw velocity back to the calm base rotation speed
        currentAngle += angularVelocity;
        const targetSpeed = BASE_SPEED;
        angularVelocity += (targetSpeed - angularVelocity) * 0.045;
      }
    }

    if (ring) {
      ring.style.transform = `rotateX(${currentTilt.toFixed(2)}deg)`;
      const tiltFactor = Math.max(0, Math.min(1, currentTilt / 60));
      nodes.forEach((node, index) => {
        const angle = (index / nodes.length) * Math.PI * 2 + currentAngle;
        const x = Math.cos(angle) * RADIUS;
        const y = Math.sin(angle) * RADIUS;
        const depth = (Math.sin(angle) + 1) / 2;
        const nodeOpacity = 1 + ((0.45 + depth * 0.55) - 1) * tiltFactor;
        const nodeScale = 1 + ((0.82 + depth * 0.24) - 1) * tiltFactor;
        const nodeZ = 5 + depth * 4 * tiltFactor;
        node.style.zIndex = String(Math.round(1 + depth * 20 * tiltFactor));
        node.style.opacity = nodeOpacity.toFixed(3);
        node.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, ${nodeZ.toFixed(2)}px) rotateX(${(-currentTilt).toFixed(2)}deg) scale(${nodeScale.toFixed(3)})`;
      });
    }

    if (!isDragging && !hoveredNodeName) {
      setIdleReadout();
    }

    rafId = requestAnimationFrame(animateRing);
  }

  function syncMotionState() {
    if (isMotionReduced() && !isDragging && Math.abs(angularVelocity) < 0.0005) {
      stopLoop();
      applyStationaryLayout();
    } else if (rafId === null) {
      setIdleReadout();
      rafId = requestAnimationFrame(animateRing);
    }
  }

  function endDrag(e) {
    if (!isPointerDown || (e && e.pointerId !== activePointerId)) return;
    const wasDrag = isDragging && dragDistance >= DRAG_THRESHOLD_PX;
    isPointerDown = false;
    isDragging = false;
    activePointerId = null;
    if (viewport) {
      viewport.classList.remove('is-dragging');
      if (wasDrag && e && typeof viewport.releasePointerCapture === 'function') {
        try {
          if (viewport.hasPointerCapture(e.pointerId)) {
            viewport.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore if capture was already lost
        }
      }
    }
    if (wasDrag) {
      suppressClick = true;
      if (suppressClickTimer) clearTimeout(suppressClickTimer);
      suppressClickTimer = setTimeout(() => {
        suppressClick = false;
        suppressClickTimer = null;
      }, 50);
      // Decay velocity if pointer lingered before release
      const ageMs = performance.now() - lastMoveTime;
      if (ageMs > 90) {
        angularVelocity *= 0.25;
      }
    }
    setIdleReadout();
    syncMotionState();
  }

  if (viewport) {
    viewport.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'touch') {
        isHovered = true;
        setIdleReadout();
      }
    });
    viewport.addEventListener('mouseenter', () => {
      isHovered = true;
      setIdleReadout();
    });
    viewport.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'touch') {
        isHovered = false;
        hoveredNodeName = null;
        setIdleReadout();
      }
    });
    viewport.addEventListener('mouseleave', () => {
      isHovered = false;
      hoveredNodeName = null;
      setIdleReadout();
    });
    viewport.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      suppressClick = false;
      if (suppressClickTimer) {
        clearTimeout(suppressClickTimer);
        suppressClickTimer = null;
      }
      // Do NOT preventDefault, do NOT capture pointer, and do NOT suppress click until deadzone exceeded
      isPointerDown = true;
      isDragging = false;
      activePointerId = e.pointerId;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      lastPointerAngle = pointerAngleOnEllipse(e.clientX, e.clientY);
      lastMoveTime = performance.now();
      dragDistance = 0;
    });
    viewport.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'touch') {
        isHovered = true;
      }
      if (!isPointerDown || e.pointerId !== activePointerId) return;
      const distFromStart = Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY);
      if (!isDragging) {
        if (distFromStart < DRAG_THRESHOLD_PX) return;
        isDragging = true;
        angularVelocity = 0;
        viewport.classList.add('is-dragging');
        if (typeof viewport.setPointerCapture === 'function') {
          try {
            viewport.setPointerCapture(e.pointerId);
          } catch {
            // Ignore capture errors on unsupported targets
          }
        }
        setIdleReadout();
        if (rafId === null) {
          rafId = requestAnimationFrame(animateRing);
        }
      }
      const now = performance.now();
      const dt = Math.max(8, now - lastMoveTime);
      const angle = pointerAngleOnEllipse(e.clientX, e.clientY);
      const deltaAngle = wrapPi(angle - lastPointerAngle);
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      lastPointerAngle = angle;
      lastMoveTime = now;
      dragDistance = Math.max(dragDistance, distFromStart);
      currentAngle += deltaAngle;
      // Smooth angular velocity estimate normalized to ~60fps frame step
      const rawVelocity = (deltaAngle / dt) * 16.67;
      angularVelocity = Math.max(
        -MAX_VELOCITY,
        Math.min(MAX_VELOCITY, angularVelocity * 0.45 + rawVelocity * 0.55)
      );
    });
    viewport.addEventListener('pointerup', endDrag);
    viewport.addEventListener('pointercancel', endDrag);
  }

  // Watch body.reduce-motion toggles and OS prefers-reduced-motion changes
  const bodyObserver = new MutationObserver(() => {
    syncMotionState();
  });
  bodyObserver.observe(document.body, {
    attributes: true,
    attributeFilter: ['class'],
  });

  if (reducedMotionQuery && typeof reducedMotionQuery.addEventListener === 'function') {
    reducedMotionQuery.addEventListener('change', syncMotionState);
  }

  if (resumeFormJump && directMessagePanel) {
    let highlightTimer = null;
    resumeFormJump.addEventListener('click', (e) => {
      e.preventDefault();
      if (highlightTimer) clearTimeout(highlightTimer);
      directMessagePanel.classList.remove('is-highlighted');
      // Force reflow so repeat clicks replay the subtle border pulse
      void directMessagePanel.offsetWidth;
      directMessagePanel.classList.add('is-highlighted');
      highlightTimer = setTimeout(() => {
        directMessagePanel.classList.remove('is-highlighted');
      }, 1400);

      directMessagePanel.scrollIntoView({
        behavior: isMotionReduced() ? 'auto' : 'smooth',
        block: 'center',
      });

      if (senderMessageInput && !senderMessageInput.value.trim()) {
        senderMessageInput.value = 'Resume request — ';
      }

      const focusTarget =
        senderNameInput && !senderNameInput.value.trim()
          ? senderNameInput
          : senderMessageInput || senderNameInput;
      if (focusTarget && typeof focusTarget.focus === 'function') {
        try {
          focusTarget.focus({ preventScroll: true });
        } catch {
          focusTarget.focus();
        }
      }
    });
  }

  if (copyEmailBtn) {
    const labelEl = copyEmailBtn.querySelector('.email-chip-copy-label');
    const defaultAria =
      copyEmailBtn.getAttribute('aria-label') || 'Copy contact@kyzerweber.com to clipboard';
    let copyResetTimer = null;

    copyEmailBtn.addEventListener('click', () => {
      const email = copyEmailBtn.dataset.email || 'contact@kyzerweber.com';
      if (copyResetTimer) clearTimeout(copyResetTimer);

      copyText(email)
        .then(() => {
          if (emailCopyChip) {
            emailCopyChip.classList.remove('is-error');
            emailCopyChip.classList.add('is-copied');
          }
          copyEmailBtn.classList.remove('is-error');
          copyEmailBtn.classList.add('is-copied');
          copyEmailBtn.setAttribute('aria-label', `Copied ${email}`);
          if (labelEl) labelEl.textContent = 'Copied';
          copyResetTimer = setTimeout(() => {
            if (emailCopyChip) emailCopyChip.classList.remove('is-copied');
            copyEmailBtn.classList.remove('is-copied');
            copyEmailBtn.setAttribute('aria-label', defaultAria);
            if (labelEl) labelEl.textContent = 'Copy';
          }, 2000);
        })
        .catch(() => {
          if (emailCopyChip) {
            emailCopyChip.classList.remove('is-copied');
            emailCopyChip.classList.add('is-error');
          }
          copyEmailBtn.classList.remove('is-copied');
          copyEmailBtn.classList.add('is-error');
          copyEmailBtn.setAttribute('aria-label', 'Failed to copy email address');
          if (labelEl) labelEl.textContent = 'Failed';
          copyResetTimer = setTimeout(() => {
            if (emailCopyChip) emailCopyChip.classList.remove('is-error');
            copyEmailBtn.classList.remove('is-error');
            copyEmailBtn.setAttribute('aria-label', defaultAria);
            if (labelEl) labelEl.textContent = 'Copy';
          }, 2000);
        });
    });
  }

  // Render immediately from fallback so the page never sits empty
  renderRadarNodes(socialsList);
  renderChannelPills(socialsList);
  syncMotionState();

  // Hydrate from shared site.json when available
  fetch('../data/site.json')
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then((site) => {
      if (!site || typeof site !== 'object') return;
      if (
        site.pgp &&
        typeof site.pgp === 'object' &&
        site.pgp.enabled === true &&
        typeof site.pgp.fingerprint === 'string' &&
        site.pgp.fingerprint.trim()
      ) {
        pgpEnabled = true;
        pgpFingerprint = site.pgp.fingerprint.trim();
      } else {
        pgpEnabled = false;
        pgpFingerprint = '';
      }
      socialsList = normalizeSocials(site.socials);
      renderRadarNodes(socialsList);
      renderChannelPills(socialsList);
      if (isMotionReduced()) {
        applyStationaryLayout();
      }
    })
    .catch((err) => {
      console.warn('site.json unavailable, using inline contact fallback:', err);
    });
});
