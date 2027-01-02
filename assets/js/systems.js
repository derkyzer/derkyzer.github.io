/**
 * KYZER Systems Engineering Node Graph Explorer (/systems/)
 * - Loads canonical data/systems-graph.v1.json
 * - Critically damped spring pan/zoom camera + smooth layout interpolation
 * - BFS hop-depth staggered ripple wavefront (delay = hop * 80ms)
 * - Keyboard traversal (Tab, Arrow keys, Enter/Space, Escape)
 * - Drag-to-pan, wheel zoom, two-finger pinch zoom
 * - Instant snap with zero springs/ripples under prefers-reduced-motion or low-power-mode
 */
(() => {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const VIEW_W = 1160;
  const VIEW_H = 700;
  const NODE_W = 180;
  const NODE_H = 62;
  const MIN_ZOOM = 0.48;
  const MAX_ZOOM = 2.35;
  const BFS_STEP_MS = 80;

  // Critically damped spring constants: c = 2 * sqrt(k)
  const SPRING_K = 140;
  const SPRING_C = 2 * Math.sqrt(SPRING_K);

  const DOMAINS_ACCENT = {
    platform: 'cyan',
    systems: 'cyan',
    simulation: 'yellow',
    audio: 'magenta',
    ml: 'cyan',
    tools: 'magenta'
  };

  function formatCompactCardMeta(node) {
    const domainMap = {
      simulation: 'SIM',
      platform: 'PLAT',
      systems: 'SYS',
      audio: 'AUDIO',
      ml: 'ML',
      tools: 'TOOLS'
    };
    const statusMap = {
      'In Development': 'IN DEV',
      Prototype: 'PROTO',
      Planned: 'PLAN',
      Built: 'BUILT',
      Live: 'LIVE'
    };
    const dom = domainMap[node.domain] || String(node.domain || '').toUpperCase();
    const st = statusMap[node.status] || String(node.status || '').toUpperCase();
    return `${dom} · ${st}`;
  }

  const MARKER_BY_TYPE = {
    signal: 'url(#sysArrSignal)',
    data: 'url(#sysArrData)',
    power: 'url(#sysArrPower)',
    repo: 'url(#sysArrRepo)'
  };

  const workspaceEl = document.getElementById('systemsWorkspace');
  const svgEl = document.getElementById('systemsSvg');
  const wrapEl = document.getElementById('graphViewportWrap');
  const worldEl = document.getElementById('graphWorld');
  const tierGuidesLayer = document.getElementById('tierGuidesLayer');
  const edgesLayer = document.getElementById('edgesLayer');
  const pulsesLayer = document.getElementById('pulsesLayer');
  const nodesLayer = document.getElementById('nodesLayer');
  const domainFiltersEl = document.getElementById('domainFilters');
  const zoomReadoutEl = document.getElementById('zoomReadout');
  const graphStatsEl = document.getElementById('graphStatsReadout');
  const graphFocusEl = document.getElementById('graphFocusReadout');
  const graphErrorEl = document.getElementById('graphErrorBox');

  const btnZoomIn = document.getElementById('btnZoomIn');
  const btnZoomOut = document.getElementById('btnZoomOut');
  const btnResetView = document.getElementById('btnResetView');

  const inspectorEl = document.getElementById('systemsInspector');
  const inspectorPip = document.getElementById('inspectorPip');
  const inspectorDomainTag = document.getElementById('inspectorDomainTag');
  const btnCloseInspector = document.getElementById('btnCloseInspector');
  const inspectorEmptyEl = document.getElementById('inspectorEmptyState');
  const inspectorDetailEl = document.getElementById('inspectorDetailState');
  const quickEntryListEl = document.getElementById('quickEntryList');
  const inspectorTitleEl = document.getElementById('inspectorTitle');
  const inspectorStatusEl = document.getElementById('inspectorStatus');
  const inspectorTagsEl = document.getElementById('inspectorTags');
  const inspectorSummaryEl = document.getElementById('inspectorSummary');
  const inspectorMetricsWrap = document.getElementById('inspectorMetricsWrap');
  const inspectorMetricsEl = document.getElementById('inspectorMetrics');
  const inspectorConnectionsWrap = document.getElementById('inspectorConnectionsWrap');
  const inspectorConnectionsEl = document.getElementById('inspectorConnections');
  const inspectorLinksWrap = document.getElementById('inspectorLinksWrap');
  const inspectorLinksEl = document.getElementById('inspectorLinks');

  if (!svgEl || !worldEl || !nodesLayer || !edgesLayer) return;

  const reducedMotionMql = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

  function isInstantMotion() {
    const body = document.body;
    return Boolean(
      (reducedMotionMql && reducedMotionMql.matches) ||
      (body && body.classList.contains('reduce-motion')) ||
      (body && body.classList.contains('low-power-mode')) ||
      window.KYZER_LOW_POWER
    );
  }

  function syncMotionAttribute() {
    if (!workspaceEl) return;
    workspaceEl.dataset.motionMode = isInstantMotion() ? 'instant' : 'spring';
  }

  // Graph State
  let graphData = null;
  const nodeMap = new Map();
  const nodeEls = new Map();
  const edgeEls = new Map();
  const pulseEls = new Map();

  let activeDomain = 'all';
  let focusedNodeId = null;
  let activeHops = new Map();
  let rippleSeq = 0;

  // Camera & Spring Layout State
  const cam = {
    x: 0,
    y: 0,
    scale: 1,
    vx: 0,
    vy: 0,
    vs: 0,
    tx: 0,
    ty: 0,
    ts: 1
  };

  // Per-node spring positions for smooth layout interpolation
  const nodePos = new Map(); // id -> { x, y, vx, vy, tx, ty, bx, by }

  let springRafId = null;
  let lastStepTime = 0;

  function createSvgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
    }
    return el;
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function stepCriticallyDamped(cur, vel, target, dt) {
    const force = SPRING_K * (target - cur) - SPRING_C * vel;
    const nextVel = vel + force * dt;
    const nextCur = cur + nextVel * dt;
    return [nextCur, nextVel];
  }

  function applyWorldTransform() {
    worldEl.setAttribute(
      'transform',
      `translate(${cam.x.toFixed(2)} ${cam.y.toFixed(2)}) scale(${cam.scale.toFixed(4)})`
    );
    if (zoomReadoutEl) {
      zoomReadoutEl.textContent = `${Math.round(cam.scale * 100)}%`;
    }
  }

  function computeEdgeGeometry(fromPos, toPos, isCurvedCross) {
    const dx = toPos.x - fromPos.x;
    const dy = toPos.y - fromPos.y;
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);

    let sx = fromPos.x;
    let sy = fromPos.y;
    let ex = toPos.x;
    let ey = toPos.y;

    if (absDy >= absDx * 0.55) {
      // Primarily vertical connection (top/bottom ports)
      const dir = dy >= 0 ? 1 : -1;
      sy = fromPos.y + dir * (NODE_H / 2);
      ey = toPos.y - dir * (NODE_H / 2 + 4);
      const midY = sy + (ey - sy) * 0.52;
      const offsetX = isCurvedCross ? (dx >= 0 ? 22 : -22) : 0;
      const d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${(sx + offsetX).toFixed(1)} ${midY.toFixed(1)}, ${(ex - offsetX).toFixed(1)} ${midY.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}`;
      return {
        d,
        revD: `M ${ex.toFixed(1)} ${ey.toFixed(1)} C ${(ex - offsetX).toFixed(1)} ${midY.toFixed(1)}, ${(sx + offsetX).toFixed(1)} ${midY.toFixed(1)}, ${sx.toFixed(1)} ${sy.toFixed(1)}`,
        lx: (sx + ex) * 0.5,
        ly: (sy + ey) * 0.5
      };
    }

    // Primarily horizontal / cross-column connection (side ports)
    const dir = dx >= 0 ? 1 : -1;
    sx = fromPos.x + dir * (NODE_W / 2);
    ex = toPos.x - dir * (NODE_W / 2 + 4);
    const span = Math.max(40, absDx * 0.36);
    const archY = isCurvedCross ? (dy === 0 ? -34 : (dy > 0 ? -18 : 18)) : 0;
    const c1x = sx + dir * span;
    const c1y = sy + archY;
    const c2x = ex - dir * span;
    const c2y = ey + archY;
    const d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${ex.toFixed(1)} ${ey.toFixed(1)}`;
    return {
      d,
      revD: `M ${ex.toFixed(1)} ${ey.toFixed(1)} C ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${sx.toFixed(1)} ${sy.toFixed(1)}`,
      lx: (sx + ex) * 0.5,
      ly: (sy + ey) * 0.5 + archY * 0.68
    };
  }

  function updateNodesAndEdgesGeometry() {
    if (!graphData) return;

    graphData.nodes.forEach((node) => {
      const pos = nodePos.get(node.id);
      const g = nodeEls.get(node.id);
      if (!pos || !g) return;
      g.setAttribute('transform', `translate(${(pos.x - NODE_W / 2).toFixed(2)} ${(pos.y - NODE_H / 2).toFixed(2)})`);
    });

    graphData.edges.forEach((edge) => {
      const pFrom = nodePos.get(edge.from);
      const pTo = nodePos.get(edge.to);
      const ref = edgeEls.get(edge.id);
      const pulseEl = pulseEls.get(edge.id);
      if (!pFrom || !pTo || !ref) return;

      const isCross = edge.id.startsWith('e-x-') || edge.id === 'e-alloy-allo-sig';
      const geom = computeEdgeGeometry(pFrom, pTo, isCross);
      ref.path.setAttribute('d', geom.d);
      if (ref.labelGroup) {
        ref.labelGroup.setAttribute('transform', `translate(${geom.lx.toFixed(1)} ${geom.ly.toFixed(1)})`);
      }
      if (pulseEl) {
        const useReverse = pulseEl.dataset.reverse === 'true';
        pulseEl.setAttribute('d', useReverse ? geom.revD : geom.d);
      }
    });
  }

  function snapSpringsImmediately() {
    if (springRafId !== null) {
      cancelAnimationFrame(springRafId);
      springRafId = null;
    }
    cam.x = cam.tx;
    cam.y = cam.ty;
    cam.scale = cam.ts;
    cam.vx = 0;
    cam.vy = 0;
    cam.vs = 0;

    nodePos.forEach((pos) => {
      pos.x = pos.tx;
      pos.y = pos.ty;
      pos.vx = 0;
      pos.vy = 0;
    });

    applyWorldTransform();
    updateNodesAndEdgesGeometry();
  }

  function startSpringLoop() {
    syncMotionAttribute();
    if (isInstantMotion()) {
      snapSpringsImmediately();
      return;
    }
    if (springRafId !== null) return;
    lastStepTime = performance.now();

    const tick = (now) => {
      if (isInstantMotion()) {
        snapSpringsImmediately();
        return;
      }

      const rawDt = (now - lastStepTime) / 1000;
      lastStepTime = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

      let settled = true;

      [cam.x, cam.vx] = stepCriticallyDamped(cam.x, cam.vx, cam.tx, dt);
      [cam.y, cam.vy] = stepCriticallyDamped(cam.y, cam.vy, cam.ty, dt);
      [cam.scale, cam.vs] = stepCriticallyDamped(cam.scale, cam.vs, cam.ts, dt);

      if (
        Math.abs(cam.tx - cam.x) > 0.15 ||
        Math.abs(cam.ty - cam.y) > 0.15 ||
        Math.abs(cam.ts - cam.scale) > 0.0012 ||
        Math.abs(cam.vx) > 0.25 ||
        Math.abs(cam.vy) > 0.25 ||
        Math.abs(cam.vs) > 0.002
      ) {
        settled = false;
      }

      nodePos.forEach((pos) => {
        [pos.x, pos.vx] = stepCriticallyDamped(pos.x, pos.vx, pos.tx, dt);
        [pos.y, pos.vy] = stepCriticallyDamped(pos.y, pos.vy, pos.ty, dt);
        if (
          Math.abs(pos.tx - pos.x) > 0.12 ||
          Math.abs(pos.ty - pos.y) > 0.12 ||
          Math.abs(pos.vx) > 0.2 ||
          Math.abs(pos.vy) > 0.2
        ) {
          settled = false;
        }
      });

      if (settled) {
        snapSpringsImmediately();
        return;
      }

      applyWorldTransform();
      updateNodesAndEdgesGeometry();
      springRafId = requestAnimationFrame(tick);
    };

    springRafId = requestAnimationFrame(tick);
  }

  /**
   * Compute multi-hop BFS traversal outward from focusId.
   * - Includes descendants via childrenIds and outgoing edges.
   * - Includes direct parents (and ancestor chain for leaves) without fanning sideways through kyzer-platform into unrelated pillars.
   * - Includes cross-cutting typed edges connected to active branch nodes.
   */
  function computeBranchBfs(startId) {
    const hops = new Map();
    if (!graphData || !nodeMap.has(startId)) return hops;

    const rootId = 'kyzer-platform';
    const startIsRoot = startId === rootId;

    hops.set(startId, 0);
    const queue = [startId];

    // 1. Outward BFS along hierarchy children & outgoing typed edges
    while (queue.length > 0) {
      const currId = queue.shift();
      const currHop = hops.get(currId);
      const currNode = nodeMap.get(currId);
      if (!currNode) continue;

      // Children in hierarchy
      const children = Array.isArray(currNode.childrenIds) ? currNode.childrenIds : [];
      children.forEach((cid) => {
        if (!nodeMap.has(cid)) return;
        if (!hops.has(cid)) {
          hops.set(cid, currHop + 1);
          queue.push(cid);
        }
      });

      // Connected cross-edges touching currId (avoid bridging across root to unrelated pillars)
      graphData.edges.forEach((edge) => {
        if (edge.from === currId) {
          const nextId = edge.to;
          if (!startIsRoot && nextId === rootId && currId !== startId) return;
          if (!hops.has(nextId)) {
            hops.set(nextId, currHop + 1);
            if (nextId !== rootId || startIsRoot) {
              queue.push(nextId);
            }
          }
        } else if (edge.to === currId) {
          const prevId = edge.from;
          const isCrossEdge = edge.type !== 'repo';
          const isDirectParent = Array.isArray(currNode.parentIds) && currNode.parentIds.includes(prevId);
          if ((isDirectParent || isCrossEdge) && !hops.has(prevId)) {
            if (!startIsRoot && prevId === rootId && currId !== startId) {
              // Include root as ancestor at hop + 1 for leaf nodes, but do not expand root's other children
              hops.set(prevId, currHop + 1);
              return;
            }
            hops.set(prevId, currHop + 1);
            // Expand upward from leaves to their immediate pillar parent, or cross-domain partner (1 hop only)
            if (isDirectParent && prevId !== rootId) {
              queue.push(prevId);
            }
          }
        }
      });
    }

    return hops;
  }

  /**
   * Subtle layout interpolation: gently breathes/opens nodes in the active branch
   * around the focused node while returning all nodes to crisp baseline positions on reset.
   */
  function updateLayoutTargets(focusId, hopsMap) {
    if (!graphData) return;

    if (!focusId || !nodePos.has(focusId)) {
      nodePos.forEach((pos) => {
        pos.tx = pos.bx;
        pos.ty = pos.by;
      });
      return;
    }

    const focusBase = nodePos.get(focusId);
    nodePos.forEach((pos, id) => {
      if (id === focusId) {
        pos.tx = pos.bx;
        pos.ty = pos.by;
        return;
      }

      if (hopsMap.has(id)) {
        const hop = hopsMap.get(id);
        const dx = pos.bx - focusBase.bx;
        const dy = pos.by - focusBase.by;
        const dist = Math.hypot(dx, dy) || 1;
        const push = hop === 1 ? 14 : 8;
        pos.tx = pos.bx + (dx / dist) * push;
        pos.ty = pos.by + (dy / dist) * push;
      } else {
        pos.tx = pos.bx;
        pos.ty = pos.by;
      }
    });
  }

  function computeFitCameraForNodeIds(ids) {
    if (!ids || ids.length === 0) {
      return { tx: 0, ty: 0, ts: 1 };
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    ids.forEach((id) => {
      const pos = nodePos.get(id);
      if (!pos) return;
      minX = Math.min(minX, pos.tx - NODE_W / 2);
      maxX = Math.max(maxX, pos.tx + NODE_W / 2);
      minY = Math.min(minY, pos.ty - NODE_H / 2);
      maxY = Math.max(maxY, pos.ty + NODE_H / 2);
    });

    if (!Number.isFinite(minX)) {
      return { tx: 0, ty: 0, ts: 1 };
    }

    const padX = ids.length <= 4 ? 120 : 72;
    const padY = ids.length <= 4 ? 104 : 64;
    const boxW = Math.max(240, (maxX - minX) + padX * 2);
    const boxH = Math.max(180, (maxY - minY) + padY * 2);

    const rawScale = Math.min(VIEW_W / boxW, VIEW_H / boxH);
    const ts = clamp(rawScale, 0.72, ids.length <= 5 ? 1.38 : 1.05);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;

    return {
      tx: VIEW_W / 2 - cx * ts,
      ty: VIEW_H / 2 - cy * ts,
      ts
    };
  }

  function applyVisualFocusAndRipple() {
    if (!graphData) return;
    const instant = isInstantMotion();
    const hasFocus = Boolean(focusedNodeId && activeHops.size > 0);
    const hasDomainFilter = activeDomain !== 'all';

    rippleSeq += 1;
    if (workspaceEl) {
      workspaceEl.dataset.focusedNode = focusedNodeId || '';
      workspaceEl.dataset.rippleSeq = String(rippleSeq);
    }

    // Update Nodes
    graphData.nodes.forEach((node) => {
      const g = nodeEls.get(node.id);
      if (!g) return;

      const inDomain = !hasDomainFilter || node.domain === activeDomain;
      const inBranch = hasFocus && activeHops.has(node.id);
      const isFocused = focusedNodeId === node.id;

      let dimmed = false;
      if (hasFocus) {
        dimmed = !inBranch;
      } else if (hasDomainFilter) {
        dimmed = !inDomain;
      }

      g.classList.toggle('is-focused', isFocused);
      g.classList.toggle('is-branch', inBranch);
      g.classList.toggle('is-dimmed', dimmed);
      g.classList.remove('is-rippling');
      g.setAttribute('aria-pressed', isFocused ? 'true' : 'false');
      g.dataset.dimmed = dimmed ? 'true' : 'false';

      const hopBadgeText = g.querySelector('.sys-node-hop-text');
      if (inBranch) {
        const hop = activeHops.get(node.id);
        g.dataset.bfsHop = String(hop);
        g.style.setProperty('--bfs-delay', `${hop * BFS_STEP_MS}ms`);
        if (hopBadgeText) {
          hopBadgeText.textContent = hop === 0 ? 'ROOT' : `H${hop}`;
        }
      } else {
        delete g.dataset.bfsHop;
        g.style.removeProperty('--bfs-delay');
      }
    });

    // Update Edges & Traveling Pulse Overlays
    const activePulseRefs = [];

    graphData.edges.forEach((edge) => {
      const ref = edgeEls.get(edge.id);
      const pulseEl = pulseEls.get(edge.id);
      if (!ref) return;

      const fromNode = nodeMap.get(edge.from);
      const toNode = nodeMap.get(edge.to);
      const inDomain = !hasDomainFilter || (
        (fromNode && fromNode.domain === activeDomain) ||
        (toNode && toNode.domain === activeDomain)
      );

      let active = false;
      let dimmed = false;
      let edgeHop = 0;
      let reversePulse = false;

      if (hasFocus) {
        const hasU = activeHops.has(edge.from);
        const hasV = activeHops.has(edge.to);
        if (hasU && hasV) {
          const hopU = activeHops.get(edge.from);
          const hopV = activeHops.get(edge.to);
          // Highlight edges that belong to the BFS propagation tree / active branch
          if (Math.abs(hopU - hopV) <= 1) {
            active = true;
            edgeHop = Math.min(hopU, hopV);
            reversePulse = hopV < hopU;
          }
        }
        dimmed = !active;
      } else if (hasDomainFilter) {
        dimmed = !inDomain;
      }

      ref.group.classList.toggle('is-active', active);
      ref.group.classList.toggle('is-dimmed', dimmed);
      ref.group.dataset.dimmed = dimmed ? 'true' : 'false';

      if (pulseEl) {
        pulseEl.classList.remove('is-rippling');
        pulseEl.dataset.reverse = reversePulse ? 'true' : 'false';
        if (active) {
          ref.group.dataset.bfsHop = String(edgeHop);
          pulseEl.dataset.bfsHop = String(edgeHop);
          pulseEl.style.setProperty('--bfs-delay', `${edgeHop * BFS_STEP_MS}ms`);
          activePulseRefs.push(pulseEl);
        } else {
          delete ref.group.dataset.bfsHop;
          delete pulseEl.dataset.bfsHop;
          pulseEl.style.removeProperty('--bfs-delay');
        }
      }
    });

    // Ensure pulse paths reflect reverse orientation before starting CSS animation
    updateNodesAndEdgesGeometry();

    if (hasFocus && !instant) {
      // Single reflow + next frame to cleanly replay wavefront animations
      void svgEl.getBoundingClientRect();
      graphData.nodes.forEach((node) => {
        if (!activeHops.has(node.id)) return;
        const g = nodeEls.get(node.id);
        if (g) g.classList.add('is-rippling');
      });
      activePulseRefs.forEach((p) => p.classList.add('is-rippling'));
    }

    if (graphFocusEl) {
      if (hasFocus) {
        const focusNode = nodeMap.get(focusedNodeId);
        const maxHop = Math.max(...activeHops.values());
        graphFocusEl.textContent = `${focusNode ? focusNode.label : focusedNodeId} · ${activeHops.size} NODES · ${maxHop} HOP${maxHop === 1 ? '' : 'S'}`;
      } else if (hasDomainFilter) {
        graphFocusEl.textContent = `DOMAIN: ${activeDomain.toUpperCase()}`;
      } else {
        graphFocusEl.textContent = 'OVERVIEW';
      }
    }
  }

  function renderInspector(nodeId) {
    if (!inspectorEl) return;

    if (!nodeId || !nodeMap.has(nodeId)) {
      inspectorEl.dataset.hasSelection = 'false';
      if (btnCloseInspector) btnCloseInspector.hidden = true;
      if (inspectorEmptyEl) inspectorEmptyEl.hidden = false;
      if (inspectorDetailEl) inspectorDetailEl.hidden = true;
      if (inspectorDomainTag) inspectorDomainTag.textContent = 'ARCHITECTURE OVERVIEW';
      if (inspectorPip) inspectorPip.className = 'pip pip-cyan';
      return;
    }

    const node = nodeMap.get(nodeId);
    const accent = DOMAINS_ACCENT[node.domain] || 'cyan';

    inspectorEl.dataset.hasSelection = 'true';
    if (btnCloseInspector) btnCloseInspector.hidden = false;
    if (inspectorEmptyEl) inspectorEmptyEl.hidden = true;
    if (inspectorDetailEl) inspectorDetailEl.hidden = false;

    if (inspectorPip) inspectorPip.className = `pip pip-${accent}`;
    if (inspectorDomainTag) {
      const domainObj = (graphData.domains || []).find((d) => d.id === node.domain);
      inspectorDomainTag.textContent = domainObj ? domainObj.label.toUpperCase() : node.domain.toUpperCase();
    }

    if (inspectorTitleEl) inspectorTitleEl.textContent = node.label;
    if (inspectorStatusEl) {
      inspectorStatusEl.textContent = node.status || 'Active';
      inspectorStatusEl.dataset.status = node.status || '';
    }

    if (inspectorTagsEl) {
      const tags = [
        node.domain.toUpperCase(),
        `ID: ${node.id}`
      ];
      if (activeHops.size > 0) {
        tags.push(`BRANCH: ${activeHops.size} NODES`);
      }
      inspectorTagsEl.replaceChildren(
        ...tags.map((text) => {
          const span = document.createElement('span');
          span.className = 'tag';
          span.textContent = text;
          return span;
        })
      );
    }

    if (inspectorSummaryEl) {
      inspectorSummaryEl.textContent = node.summary || '';
    }

    // Verified Metrics
    const metrics = Array.isArray(node.metrics) ? node.metrics : [];
    if (inspectorMetricsWrap && inspectorMetricsEl) {
      inspectorMetricsWrap.hidden = metrics.length === 0;
      const rows = metrics.map((m) => {
        const row = document.createElement('div');
        row.className = 'sys-metric-row';
        const dt = document.createElement('dt');
        dt.textContent = m.label;
        const dd = document.createElement('dd');
        dd.textContent = m.value;
        row.appendChild(dt);
        row.appendChild(dd);
        return row;
      });
      inspectorMetricsEl.replaceChildren(...rows);
    }

    // Direct Connected Nodes (clickable jump buttons)
    const connectedEntries = [];
    const seenConn = new Set();
    graphData.edges.forEach((edge) => {
      if (edge.from === node.id && nodeMap.has(edge.to)) {
        const key = `${edge.to}:${edge.type}:out`;
        if (!seenConn.has(key)) {
          seenConn.add(key);
          connectedEntries.push({
            target: nodeMap.get(edge.to),
            type: edge.type,
            direction: '→',
            label: edge.label || edge.type
          });
        }
      } else if (edge.to === node.id && nodeMap.has(edge.from)) {
        const key = `${edge.from}:${edge.type}:in`;
        if (!seenConn.has(key)) {
          seenConn.add(key);
          connectedEntries.push({
            target: nodeMap.get(edge.from),
            type: edge.type,
            direction: '←',
            label: edge.label || edge.type
          });
        }
      }
    });

    if (inspectorConnectionsWrap && inspectorConnectionsEl) {
      inspectorConnectionsWrap.hidden = connectedEntries.length === 0;
      const btns = connectedEntries.map((entry) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sys-conn-btn';
        btn.dataset.jumpNode = entry.target.id;

        const left = document.createElement('span');
        left.className = 'sys-conn-left';

        const dot = document.createElement('span');
        dot.className = `sys-conn-dot sys-conn-dot-${entry.type}`;
        dot.setAttribute('aria-hidden', 'true');

        const name = document.createElement('span');
        name.className = 'sys-conn-name';
        name.textContent = `${entry.direction} ${entry.target.label}`;

        left.appendChild(dot);
        left.appendChild(name);

        const meta = document.createElement('span');
        meta.className = 'sys-conn-meta';
        meta.textContent = entry.type;

        btn.appendChild(left);
        btn.appendChild(meta);

        btn.addEventListener('click', () => {
          focusNode(entry.target.id);
          const svgNode = nodeEls.get(entry.target.id);
          if (svgNode && typeof svgNode.focus === 'function') {
            svgNode.focus({ preventScroll: true });
          }
        });

        return btn;
      });
      inspectorConnectionsEl.replaceChildren(...btns);
    }

    // Direct Links
    const links = Array.isArray(node.links) ? node.links : [];
    if (inspectorLinksWrap && inspectorLinksEl) {
      inspectorLinksWrap.hidden = links.length === 0;
      const linkEls = links.map((link, idx) => {
        const a = document.createElement('a');
        a.href = link.url;
        const btnVariant = idx === 0
          ? (accent === 'magenta' ? 'btn btn-primary btn-magenta' : accent === 'yellow' ? 'btn btn-primary btn-yellow' : 'btn btn-primary')
          : 'btn btn-secondary';
        a.className = btnVariant;
        if (link.external || /^https?:\/\//i.test(link.url)) {
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
        }
        a.appendChild(document.createTextNode(link.label));
        const arrow = document.createElement('span');
        arrow.className = 'arrow';
        arrow.setAttribute('aria-hidden', 'true');
        arrow.textContent = '↗';
        a.appendChild(arrow);
        return a;
      });
      inspectorLinksEl.replaceChildren(...linkEls);
    }
  }

  function focusNode(nodeId) {
    if (!graphData || !nodeMap.has(nodeId)) return;
    focusedNodeId = nodeId;
    activeHops = computeBranchBfs(nodeId);

    updateLayoutTargets(nodeId, activeHops);
    const fit = computeFitCameraForNodeIds(Array.from(activeHops.keys()));
    cam.tx = fit.tx;
    cam.ty = fit.ty;
    cam.ts = fit.ts;

    applyVisualFocusAndRipple();
    renderInspector(nodeId);
    startSpringLoop();
  }

  function resetView() {
    if (!graphData) return;
    focusedNodeId = null;
    activeHops = new Map();

    updateLayoutTargets(null, activeHops);
    const visibleIds = activeDomain === 'all'
      ? graphData.nodes.map((n) => n.id)
      : graphData.nodes.filter((n) => n.domain === activeDomain).map((n) => n.id);

    const fit = computeFitCameraForNodeIds(visibleIds.length ? visibleIds : graphData.nodes.map((n) => n.id));
    cam.tx = fit.tx;
    cam.ty = fit.ty;
    cam.ts = fit.ts;

    applyVisualFocusAndRipple();
    renderInspector(null);
    startSpringLoop();
  }

  function setDomainFilter(domainId) {
    if (!graphData) return;
    activeDomain = domainId;
    focusedNodeId = null;
    activeHops = new Map();

    if (domainFiltersEl) {
      domainFiltersEl.querySelectorAll('.sys-chip').forEach((btn) => {
        const active = btn.dataset.domain === domainId;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }

    updateLayoutTargets(null, activeHops);
    const matching = domainId === 'all'
      ? graphData.nodes.map((n) => n.id)
      : graphData.nodes.filter((n) => n.domain === domainId).map((n) => n.id);

    const fit = computeFitCameraForNodeIds(matching.length ? matching : graphData.nodes.map((n) => n.id));
    cam.tx = fit.tx;
    cam.ty = fit.ty;
    cam.ts = fit.ts;

    applyVisualFocusAndRipple();
    renderInspector(null);
    startSpringLoop();
  }

  function zoomBy(factor, pivotSvgX = VIEW_W / 2, pivotSvgY = VIEW_H / 2) {
    const nextScale = clamp(cam.ts * factor, MIN_ZOOM, MAX_ZOOM);
    const ratio = nextScale / (cam.ts || 1);
    cam.tx = pivotSvgX - (pivotSvgX - cam.tx) * ratio;
    cam.ty = pivotSvgY - (pivotSvgY - cam.ty) * ratio;
    cam.ts = nextScale;
    startSpringLoop();
  }

  function clientToSvgPoint(clientX, clientY) {
    const rect = svgEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: VIEW_W / 2, y: VIEW_H / 2 };
    // Account for default preserveAspectRatio="xMidYMid meet"
    const scale = Math.min(rect.width / VIEW_W, rect.height / VIEW_H);
    const renderedW = VIEW_W * scale;
    const renderedH = VIEW_H * scale;
    const offsetX = rect.left + (rect.width - renderedW) / 2;
    const offsetY = rect.top + (rect.height - renderedH) / 2;
    return {
      x: (clientX - offsetX) / scale,
      y: (clientY - offsetY) / scale
    };
  }

  function findSpatialNeighbor(currentId, direction) {
    const cur = nodePos.get(currentId);
    if (!cur || !graphData) return null;

    const dirVec = {
      ArrowRight: { x: 1, y: 0 },
      ArrowLeft: { x: -1, y: 0 },
      ArrowDown: { x: 0, y: 1 },
      ArrowUp: { x: 0, y: -1 }
    }[direction];
    if (!dirVec) return null;

    let bestId = null;
    let bestScore = Infinity;

    graphData.nodes.forEach((candidate) => {
      if (candidate.id === currentId) return;
      const pos = nodePos.get(candidate.id);
      if (!pos) return;

      const dx = pos.bx - cur.bx;
      const dy = pos.by - cur.by;
      const primary = dx * dirVec.x + dy * dirVec.y;
      if (primary <= 12) return;

      const perp = Math.abs(dx * dirVec.y - dy * dirVec.x);
      // Prefer aligned candidates along the axis of travel
      const score = primary + perp * 2.1;
      if (score < bestScore) {
        bestScore = score;
        bestId = candidate.id;
      }
    });

    return bestId;
  }

  function renderTierGuides() {
    if (!tierGuidesLayer) return;
    const guides = [
      { y: 76, label: '00 · PLATFORM' },
      { y: 236, label: '01 · SYSTEMS & PROJECTS' },
      { y: 392, label: '02 · SUBSYSTEMS & CONTRACTS' },
      { y: 530, label: '03 · EXECUTION & LABS' }
    ];

    const frag = document.createDocumentFragment();
    guides.forEach((g) => {
      const line = createSvgEl('line', {
        x1: 20,
        y1: g.y,
        x2: VIEW_W - 20,
        y2: g.y,
        class: 'sys-tier-guide-line'
      });
      const text = createSvgEl('text', {
        x: 24,
        y: g.y - 38,
        class: 'sys-tier-guide-label'
      });
      text.textContent = g.label;
      frag.appendChild(line);
      frag.appendChild(text);
    });
    tierGuidesLayer.replaceChildren(frag);
  }

  function buildGraphDom() {
    if (!graphData) return;

    nodeMap.clear();
    nodeEls.clear();
    edgeEls.clear();
    pulseEls.clear();
    nodePos.clear();

    renderTierGuides();

    graphData.nodes.forEach((node) => {
      nodeMap.set(node.id, node);
      const bx = node.layout && typeof node.layout.x === 'number' ? node.layout.x : VIEW_W / 2;
      const by = node.layout && typeof node.layout.y === 'number' ? node.layout.y : VIEW_H / 2;
      nodePos.set(node.id, { x: bx, y: by, vx: 0, vy: 0, tx: bx, ty: by, bx, by });
    });

    // Build Edges + Pulse Overlays
    const edgesFrag = document.createDocumentFragment();
    const pulsesFrag = document.createDocumentFragment();

    graphData.edges.forEach((edge) => {
      const type = ['signal', 'data', 'power', 'repo'].includes(edge.type) ? edge.type : 'repo';
      const group = createSvgEl('g', {
        class: `sys-edge-group sys-edge-type-${type}`,
        'data-edge-id': edge.id,
        'data-edge-type': type,
        'data-from': edge.from,
        'data-to': edge.to
      });

      const path = createSvgEl('path', {
        class: 'sys-edge-path',
        'marker-end': MARKER_BY_TYPE[type]
      });
      group.appendChild(path);

      let labelGroup = null;
      if (edge.label) {
        labelGroup = createSvgEl('g', { class: 'sys-edge-label-group' });
        const approxW = Math.max(46, edge.label.length * 6.2 + 12);
        const bg = createSvgEl('rect', {
          x: -approxW / 2,
          y: -9,
          width: approxW,
          height: 18,
          class: 'sys-edge-label-bg'
        });
        const text = createSvgEl('text', {
          x: 0,
          y: 0,
          class: 'sys-edge-label-text'
        });
        text.textContent = edge.label;
        labelGroup.appendChild(bg);
        labelGroup.appendChild(text);
        group.appendChild(labelGroup);
      }

      edgesFrag.appendChild(group);
      edgeEls.set(edge.id, { group, path, labelGroup });

      const pulse = createSvgEl('path', {
        class: `sys-edge-pulse sys-pulse-${type}`,
        pathLength: '100',
        'data-edge-id': edge.id
      });
      pulsesFrag.appendChild(pulse);
      pulseEls.set(edge.id, pulse);
    });

    edgesLayer.replaceChildren(edgesFrag);
    pulsesLayer.replaceChildren(pulsesFrag);

    // Build Interactive Accessible Nodes
    const nodesFrag = document.createDocumentFragment();
    graphData.nodes.forEach((node) => {
      const g = createSvgEl('g', {
        class: `sys-node sys-domain-${node.domain || 'platform'}`,
        role: 'button',
        tabindex: '0',
        'data-node-id': node.id,
        'data-domain': node.domain || 'platform',
        'aria-label': `${node.label} (${node.domain}, ${node.status})`,
        'aria-pressed': 'false'
      });

      const card = createSvgEl('rect', {
        x: 0,
        y: 0,
        width: NODE_W,
        height: NODE_H,
        rx: 0,
        ry: 0,
        class: 'sys-node-card'
      });
      g.appendChild(card);

      const bar = createSvgEl('rect', {
        x: 0,
        y: 0,
        width: NODE_W,
        height: 3,
        class: 'sys-node-accent-bar'
      });
      g.appendChild(bar);

      const sheen = createSvgEl('ellipse', {
        cx: NODE_W / 2,
        cy: NODE_H / 2,
        rx: NODE_W * 0.49,
        ry: NODE_H * 0.48,
        class: 'sys-node-sheen'
      });
      g.appendChild(sheen);

      const meta = createSvgEl('text', {
        x: 12,
        y: 21,
        class: 'sys-node-meta'
      });
      meta.textContent = formatCompactCardMeta(node);
      g.appendChild(meta);

      const title = createSvgEl('text', {
        x: 12,
        y: 44,
        class: 'sys-node-title'
      });
      title.textContent = node.label;
      g.appendChild(title);

      const hopBadge = createSvgEl('g', {
        class: 'sys-node-hop-badge',
        transform: `translate(${NODE_W - 22} 17)`
      });
      const hopBg = createSvgEl('rect', {
        x: -16,
        y: -7,
        width: 32,
        height: 14,
        class: 'sys-node-hop-bg'
      });
      const hopText = createSvgEl('text', {
        x: 0,
        y: 0,
        class: 'sys-node-hop-text'
      });
      hopBadge.appendChild(hopBg);
      hopBadge.appendChild(hopText);
      g.appendChild(hopBadge);

      g.addEventListener('click', (e) => {
        e.stopPropagation();
        if (pointerState.didDrag) return;
        focusNode(node.id);
      });

      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          focusNode(node.id);
          return;
        }
        if (['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
          e.preventDefault();
          const nextId = findSpatialNeighbor(node.id, e.key);
          if (nextId && nodeEls.has(nextId)) {
            nodeEls.get(nextId).focus({ preventScroll: true });
          }
        }
      });

      nodesFrag.appendChild(g);
      nodeEls.set(node.id, g);
    });

    nodesLayer.replaceChildren(nodesFrag);

    // Build Domain Filter Chips
    if (domainFiltersEl && Array.isArray(graphData.domains)) {
      const chipFrag = document.createDocumentFragment();
      const allBtn = document.createElement('button');
      allBtn.type = 'button';
      allBtn.className = 'sys-chip is-active';
      allBtn.dataset.domain = 'all';
      allBtn.setAttribute('aria-pressed', 'true');
      allBtn.textContent = 'ALL';
      allBtn.addEventListener('click', () => setDomainFilter('all'));
      chipFrag.appendChild(allBtn);

      graphData.domains.forEach((dom) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sys-chip';
        btn.dataset.domain = dom.id;
        btn.setAttribute('aria-pressed', 'false');
        btn.textContent = dom.label;
        btn.addEventListener('click', () => setDomainFilter(dom.id));
        chipFrag.appendChild(btn);
      });
      domainFiltersEl.replaceChildren(chipFrag);
    }

    // Populate Quick Entry Points in Overview Inspector
    if (quickEntryListEl) {
      const quickIds = [
        'kyzer-platform',
        'allo-runtime',
        'offaxis-sim',
        'neobyte-player',
        'neural-drones',
        'applets-suite'
      ].filter((id) => nodeMap.has(id));

      const qBtns = quickIds.map((id) => {
        const n = nodeMap.get(id);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sys-conn-btn';

        const left = document.createElement('span');
        left.className = 'sys-conn-left';
        const dot = document.createElement('span');
        const dotClass = n.domain === 'audio' || n.domain === 'tools'
          ? 'data'
          : n.domain === 'simulation'
            ? 'power'
            : 'signal';
        dot.className = `sys-conn-dot sys-conn-dot-${dotClass}`;
        dot.setAttribute('aria-hidden', 'true');

        const name = document.createElement('span');
        name.className = 'sys-conn-name';
        name.textContent = n.label;
        left.appendChild(dot);
        left.appendChild(name);

        const meta = document.createElement('span');
        meta.className = 'sys-conn-meta';
        meta.textContent = n.status;

        btn.appendChild(left);
        btn.appendChild(meta);
        btn.addEventListener('click', () => focusNode(n.id));
        return btn;
      });
      quickEntryListEl.replaceChildren(...qBtns);
    }

    if (graphStatsEl) {
      graphStatsEl.textContent = `${graphData.nodes.length} NODES · ${graphData.edges.length} EDGES`;
    }

    // Initial Fit
    const initFit = computeFitCameraForNodeIds(graphData.nodes.map((n) => n.id));
    cam.tx = initFit.tx;
    cam.ty = initFit.ty;
    cam.ts = initFit.ts;
    snapSpringsImmediately();
    applyVisualFocusAndRipple();
    renderInspector(null);
  }

  // Pointer Pan + Pinch-to-Zoom + Wheel Zoom
  const pointerState = {
    activePointers: new Map(),
    isDragging: false,
    didDrag: false,
    startClientX: 0,
    startClientY: 0,
    startCamX: 0,
    startCamY: 0,
    pinchStartDist: 0,
    pinchStartScale: 1
  };

  function getSvgScaleFactor() {
    const rect = svgEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return 1;
    return Math.min(rect.width / VIEW_W, rect.height / VIEW_H) || 1;
  }

  if (wrapEl) {
    wrapEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      // Do not hijack toolbar/HUD clicks if any ever sit inside
      if (e.target && e.target.closest && e.target.closest('button, a')) return;

      pointerState.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      pointerState.didDrag = false;

      if (pointerState.activePointers.size === 1) {
        pointerState.isDragging = true;
        pointerState.startClientX = e.clientX;
        pointerState.startClientY = e.clientY;
        pointerState.startCamX = cam.x;
        pointerState.startCamY = cam.y;
      } else if (pointerState.activePointers.size === 2) {
        pointerState.isDragging = false;
        const pts = Array.from(pointerState.activePointers.values());
        pointerState.pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
        pointerState.pinchStartScale = cam.scale;
      }
    });

    wrapEl.addEventListener('pointermove', (e) => {
      if (!pointerState.activePointers.has(e.pointerId)) return;
      pointerState.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (pointerState.activePointers.size === 2) {
        const pts = Array.from(pointerState.activePointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        if (pointerState.pinchStartDist > 0 && dist > 0) {
          const midClientX = (pts[0].x + pts[1].x) / 2;
          const midClientY = (pts[0].y + pts[1].y) / 2;
          const pivot = clientToSvgPoint(midClientX, midClientY);
          const nextScale = clamp(pointerState.pinchStartScale * (dist / pointerState.pinchStartDist), MIN_ZOOM, MAX_ZOOM);
          const ratio = nextScale / (cam.scale || 1);
          cam.x = pivot.x - (pivot.x - cam.x) * ratio;
          cam.y = pivot.y - (pivot.y - cam.y) * ratio;
          cam.scale = nextScale;
          cam.tx = cam.x;
          cam.ty = cam.y;
          cam.ts = cam.scale;
          cam.vx = 0;
          cam.vy = 0;
          cam.vs = 0;
          pointerState.didDrag = true;
          applyWorldTransform();
        }
        return;
      }

      if (!pointerState.isDragging) return;
      const dxClient = e.clientX - pointerState.startClientX;
      const dyClient = e.clientY - pointerState.startClientY;
      if (!pointerState.didDrag && Math.hypot(dxClient, dyClient) < 5) return;

      pointerState.didDrag = true;
      wrapEl.classList.add('is-panning');
      const svgScale = getSvgScaleFactor();
      cam.x = pointerState.startCamX + dxClient / svgScale;
      cam.y = pointerState.startCamY + dyClient / svgScale;
      cam.tx = cam.x;
      cam.ty = cam.y;
      cam.vx = 0;
      cam.vy = 0;
      applyWorldTransform();
    });

    const releasePointer = (e) => {
      pointerState.activePointers.delete(e.pointerId);
      if (pointerState.activePointers.size === 0) {
        pointerState.isDragging = false;
        wrapEl.classList.remove('is-panning');
        // Clear didDrag after click event turn completes
        setTimeout(() => {
          pointerState.didDrag = false;
        }, 0);
      }
    };

    wrapEl.addEventListener('pointerup', releasePointer);
    wrapEl.addEventListener('pointercancel', releasePointer);

    wrapEl.addEventListener('wheel', (e) => {
      e.preventDefault();
      const pivot = clientToSvgPoint(e.clientX, e.clientY);
      const factor = e.deltaY < 0 ? 1.14 : 1 / 1.14;
      zoomBy(factor, pivot.x, pivot.y);
    }, { passive: false });

    // Clicking empty background resets view
    svgEl.addEventListener('click', (e) => {
      if (pointerState.didDrag) return;
      if (e.target && e.target.closest && e.target.closest('.sys-node')) return;
      if (focusedNodeId) resetView();
    });
  }

  // Toolbar & Inspector Controls
  if (btnZoomIn) btnZoomIn.addEventListener('click', () => zoomBy(1.2));
  if (btnZoomOut) btnZoomOut.addEventListener('click', () => zoomBy(1 / 1.2));
  if (btnResetView) btnResetView.addEventListener('click', () => resetView());
  if (btnCloseInspector) btnCloseInspector.addEventListener('click', () => resetView());

  // Global Keyboard Shortcuts (Escape to reset, +/- zoom when not typing)
  document.addEventListener('keydown', (e) => {
    if (document.body && document.body.classList.contains('kp-open')) return;
    const tag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.key === 'Escape') {
      const tray = document.getElementById('contentTray');
      const a11y = document.getElementById('a11yPanel');
      if ((tray && tray.classList.contains('open')) || (a11y && a11y.classList.contains('open'))) {
        return;
      }
      resetView();
    } else if (e.key === '+' || e.key === '=') {
      zoomBy(1.18);
    } else if (e.key === '-') {
      zoomBy(1 / 1.18);
    }
  });

  function clearActiveRipples() {
    nodeEls.forEach((g) => g.classList.remove('is-rippling'));
    pulseEls.forEach((p) => p.classList.remove('is-rippling'));
  }

  // React cleanly to live a11y / power / theme changes
  window.addEventListener('reducemotionchange', () => {
    syncMotionAttribute();
    if (isInstantMotion()) {
      clearActiveRipples();
      snapSpringsImmediately();
    }
  });
  window.addEventListener('lowpowerchange', () => {
    syncMotionAttribute();
    if (isInstantMotion()) {
      clearActiveRipples();
      snapSpringsImmediately();
    }
  });
  if (reducedMotionMql && typeof reducedMotionMql.addEventListener === 'function') {
    reducedMotionMql.addEventListener('change', () => {
      syncMotionAttribute();
      if (isInstantMotion()) {
        clearActiveRipples();
        snapSpringsImmediately();
      }
    });
  }

  // Expose lightweight debug/inspection hook without polluting global scope
  window.KYZER_SYSTEMS_GRAPH = {
    focusNode,
    resetView,
    setDomainFilter,
    getState: () => ({
      focusedNodeId,
      activeDomain,
      activeHops: Object.fromEntries(activeHops),
      camera: { x: cam.x, y: cam.y, scale: cam.scale },
      motionMode: isInstantMotion() ? 'instant' : 'spring',
      nodeCount: graphData ? graphData.nodes.length : 0,
      edgeCount: graphData ? graphData.edges.length : 0
    })
  };

  async function init() {
    syncMotionAttribute();
    try {
      const res = await fetch('../data/systems-graph.v1.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!data || !Array.isArray(data.nodes) || !Array.isArray(data.edges)) {
        throw new Error('Invalid systems graph schema');
      }
      graphData = data;
      buildGraphDom();

      // Optional deep link via ?node=<id>
      try {
        const params = new URLSearchParams(window.location.search);
        const targetNode = params.get('node');
        if (targetNode && nodeMap.has(targetNode)) {
          focusNode(targetNode);
        }
      } catch {
        // Ignore URL search parsing errors
      }
    } catch (err) {
      if (graphStatsEl) graphStatsEl.textContent = 'GRAPH LOAD FAILED';
      if (graphErrorEl) {
        graphErrorEl.hidden = false;
        graphErrorEl.textContent = `Unable to load systems-graph.v1.json (${err && err.message ? err.message : 'network error'}). Serve via HTTP to inspect the live graph.`;
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
