/* Contact & Channels Page Script */
document.addEventListener('DOMContentLoaded', () => {
  const SVG_NS = 'http://www.w3.org/2000/svg';

  // Safe inline SVG path map keyed by normalized channel id/name
  const ICON_PATHS = {
    github:
      'M12 1C5.923 1 1 5.923 1 12c0 4.867 3.149 8.979 7.521 10.436.55.096.756-.233.756-.522 0-.262-.013-1.128-.013-2.049-2.764.509-3.479-.674-3.699-1.292-.124-.317-.66-1.293-1.127-1.554-.385-.207-.936-.715-.014-.729.866-.014 1.485.797 1.691 1.128.99 1.663 2.571 1.196 3.204.907.096-.745.383-1.253.734-1.541-2.459-.279-5.04-1.233-5.04-5.455 0-1.204.432-2.188 1.142-2.957-.115-.282-.497-1.401.109-2.921 0 0 .93-.299 3.047 1.138.887-.247 1.838-.371 2.792-.375.954.004 1.905.128 2.792.375 2.117-1.437 3.045-1.138 3.045-1.138.607 1.52.225 2.639.11 2.921.711.769 1.141 1.753 1.141 2.957 0 4.232-2.585 5.172-5.05 5.451.413.356.782 1.056.782 2.128 0 1.535-.013 2.773-.013 3.153 0 .292.206.623.756.522C19.851 20.979 23 16.867 23 12c0-6.077-4.923-11-11-11Z',
    steam:
      'M11.979 0C5.678 0 .511 4.86.022 11.037l6.432 2.658c.545-.371 1.203-.59 1.912-.59.063 0 .125.004.188.006l2.861-4.142V8.91c0-2.495 2.028-4.524 4.524-4.524 2.494 0 4.524 2.031 4.524 4.527s-2.03 4.525-4.524 4.525h-.105l-4.076 2.911c0 .052.004.105.004.159 0 1.875-1.515 3.396-3.39 3.396-1.635 0-3.016-1.173-3.331-2.727L.436 15.27C1.862 20.307 6.486 24 11.979 24c6.627 0 11.999-5.373 11.999-12S18.605 0 11.979 0M7.54 18.21l-1.473-.61c.262.543.714.999 1.314 1.25a2.551 2.551 0 0 0 3.337-3.324 2.547 2.547 0 0 0-3.255-1.413l1.523.63a1.878 1.878 0 0 1-1.445 3.467zm11.415-9.303a3.02 3.02 0 0 0-3.015-3.015a3.015 3.015 0 1 0 3.015 3.015m-5.273-.005a2.264 2.264 0 1 1 4.531 0a2.267 2.267 0 0 1-2.266 2.265a2.264 2.264 0 0 1-2.265-2.265Z',
    discord:
      'M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z',
    x: 'M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z',
    youtube:
      'M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z',
    linkedin:
      'M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z',
    email:
      'M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z',
    pgp: 'M12.65 10C11.83 7.67 9.61 6 7 6c-3.31 0-6 2.69-6 6s2.69 6 6 6c2.61 0 4.83-1.67 5.65-4H17v4h4v-4h2v-4H12.65zM7 14c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2z',
  };

  const FALLBACK_SOCIALS = [
    { id: 'github', name: 'GitHub', url: 'https://github.com/derkyzer' },
    { id: 'steam', name: 'Steam', url: 'https://steamcommunity.com/id/derkyzer' },
    { id: 'discord', name: 'Discord', url: 'https://discord.com/users/derkyzer' },
    { id: 'x', name: 'X', url: 'https://twitter.com/derkyzer' },
    { id: 'youtube', name: 'YouTube', url: 'https://youtube.com/@derkyzer' },
    { id: 'linkedin', name: 'LinkedIn', url: 'https://www.linkedin.com/in/kyzerw' },
    { id: 'email', name: 'Message', url: null },
  ];

  const ring = document.getElementById('radarRing');
  const viewport = document.getElementById('radarViewport');
  const targetName = document.getElementById('targetName');
  const channelsRack = document.getElementById('channelsRack');
  const senderNameInput = document.getElementById('senderName');
  const senderEmailInput = document.getElementById('senderEmail');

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
  const DRAG_THRESHOLD_PX = 6;
  const FRICTION = 0.945;
  const MAX_VELOCITY = 0.22;
  let isHovered = false;
  let isDragging = false;
  let activePointerId = null;
  let lastPointerX = 0;
  let lastMoveTime = 0;
  let dragDistance = 0;
  let suppressClickUntil = 0;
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
    if (raw.includes('steam')) return 'steam';
    if (raw.includes('discord')) return 'discord';
    if (raw.includes('youtube')) return 'youtube';
    if (raw.includes('linkedin')) return 'linkedin';
    if (raw.includes('mail') || raw.includes('email') || raw.includes('form')) return 'email';
    if (raw.includes('pgp')) return 'pgp';
    if (raw === 'x' || raw.includes('twitter')) return 'x';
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
    if (isDragging) {
      targetName.textContent = 'Spinning';
    } else if (isMotionReduced()) {
      targetName.textContent = 'Stationary';
    } else if (Math.abs(angularVelocity) > BASE_SPEED * 2.2) {
      targetName.textContent = 'Spinning';
    } else if (isHovered) {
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
        if (Date.now() < suppressClickUntil) {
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
    if (reduced && !isDragging && Math.abs(angularVelocity) < 0.0005) {
      angularVelocity = 0;
      stopLoop();
      applyStationaryLayout();
      return;
    }

    const targetTilt = isDragging ? 52 : isHovered && !reduced ? 0 : reduced ? 0 : 60;
    if (Math.abs(targetTilt - currentTilt) > 0.01) {
      currentTilt += (targetTilt - currentTilt) * 0.09;
    } else {
      currentTilt = targetTilt;
    }

    if (!isDragging) {
      if (reduced) {
        currentAngle += angularVelocity;
        angularVelocity *= 0.92;
      } else if (isHovered) {
        // Let a user-imparted spin coast even while hovering, then settle softly to a pause
        currentAngle += angularVelocity;
        angularVelocity *= Math.abs(angularVelocity) > 0.0008 ? FRICTION : 0;
      } else {
        // Ease smoothly from throw velocity back to the calm base rotation speed
        currentAngle += angularVelocity;
        const targetSpeed = angularVelocity < 0 ? -BASE_SPEED : BASE_SPEED;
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
    if (!isDragging || (e && e.pointerId !== activePointerId)) return;
    const wasDrag = dragDistance >= DRAG_THRESHOLD_PX;
    isDragging = false;
    activePointerId = null;
    if (viewport) {
      viewport.classList.remove('is-dragging');
      if (e && typeof viewport.releasePointerCapture === 'function') {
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
      suppressClickUntil = Date.now() + 260;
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
      if (e.pointerType === 'mouse') {
        isHovered = true;
        setIdleReadout();
      }
    });
    viewport.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse') {
        isHovered = false;
        hoveredNodeName = null;
        setIdleReadout();
      }
    });
    viewport.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      isDragging = true;
      activePointerId = e.pointerId;
      lastPointerX = e.clientX;
      lastMoveTime = performance.now();
      dragDistance = 0;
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
    });
    viewport.addEventListener('pointermove', (e) => {
      if (!isDragging || e.pointerId !== activePointerId) return;
      const now = performance.now();
      const dx = e.clientX - lastPointerX;
      const dt = Math.max(8, now - lastMoveTime);
      lastPointerX = e.clientX;
      lastMoveTime = now;
      dragDistance += Math.abs(dx);
      const deltaAngle = dx * DRAG_SENSITIVITY;
      currentAngle += deltaAngle;
      // Smooth velocity estimate normalized to ~60fps frame step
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
