/* Keep the document as the scroll surface. Only discrete inputs need easing. */
(() => {
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const observers = new Set();
  const layoutObservers = new Set();
  const renderers = new Set();
  let frame = 0;
  let dirty = true;
  let layoutDirty = true;
  let max = 0;
  let view;
  let motion;
  let nativeMotion;
  let scrollLimit;
  let instantPosition;
  let lastFrame;
  let wheelMode;
  let lastWheel = 0;

  const bounds = () => Math.max(0, document.documentElement.scrollHeight - innerHeight);
  const clamp = (value, limit) => Math.max(0, Math.min(limit, value));
  const stop = () => { motion = undefined; };
  const interrupt = () => { stop(); nativeMotion = undefined; };

  function queue() {
    if (!frame) frame = requestAnimationFrame(update);
  }

  function invalidate() {
    dirty = true;
    queue();
  }

  function refresh() {
    layoutDirty = true;
    invalidate();
  }

  function update(now) {
    frame = 0;
    const elapsed = Math.max(1, Math.min(32, now - (lastFrame ?? now - 16)));
    lastFrame = now;
    const resized = layoutDirty;
    if (resized) {
      layoutDirty = false;
      layoutObservers.forEach((observer) => observer());
      max = bounds();
    }
    const actual = scrollY;
    const from = view?.y ?? actual;
    const instant = instantPosition === actual;
    instantPosition = undefined;
    if (document.body.classList.contains("is-locked")) {
      interrupt();
    } else if (!instant && actual !== from && scrollLimit && !reducedMotion.matches) {
      stop();
      const direction = Math.sign(actual - from);
      const base = nativeMotion?.direction === direction ? nativeMotion.target : from;
      nativeMotion = { direction, target: clamp(base + actual - from, max) };
    }
    const limit = (target) => scrollLimit && !reducedMotion.matches ? scrollLimit(from, target, elapsed) : target;
    if (motion) {
      const state = motion;
      const goal = state.target = clamp(state.target, max);
      const dt = Math.max(0, Math.min((now - (state.time ?? state.started)) / 1000, 0.064));
      const distance = state.position - goal;
      const rate = state.rate;
      const slope = state.velocity + rate * distance;
      const decay = Math.exp(-rate * dt);
      state.position = clamp(goal + (distance + slope * dt) * decay, max);
      state.velocity = (state.velocity - rate * slope * dt) * decay;
      state.time = now;
      const settled = Math.abs(state.position - goal) < 0.48 && Math.abs(state.velocity) < 9;
      const proposed = Math.round(settled ? goal : state.position);
      const next = state.throughStacks ? limit(proposed) : proposed;
      if (next !== actual) window.scrollTo({ top: next, behavior: "instant" });
      if (settled && next === Math.round(goal)) stop();
    } else if (nativeMotion) {
      const target = Math.round(clamp(nativeMotion.target, max));
      const next = limit(target);
      if (next !== actual) window.scrollTo({ top: next, behavior: "instant" });
      if (next === target) nativeMotion = undefined;
    }
    const y = scrollY;
    if (dirty || !view || y !== view.y) {
      dirty = false;
      view = { y, max, height: innerHeight, width: innerWidth };
      observers.forEach((observer) => observer(view));
    }
    if (!reducedMotion.matches && !document.hidden) renderers.forEach((render) => render(now, view));
    if (motion || nativeMotion || (!reducedMotion.matches && !document.hidden && renderers.size)) queue();
  }

  function move(top, { instant = false, direction = 0, throughStacks = true } = {}) {
    const target = clamp(top, layoutDirty ? bounds() : max);
    nativeMotion = undefined;
    if (instant || reducedMotion.matches) {
      stop();
      window.scrollTo({ top: target, behavior: "instant" });
      instantPosition = scrollY;
      invalidate();
      return;
    }
    if (!motion) motion = { position: scrollY, velocity: 0, started: performance.now() - 8 };
    const distance = target - motion.position;
    const braking = motion.velocity * distance < 0;
    motion.rate = braking ? 28 : direction ? 20 : 19;
    // Keep velocity through retargeting. Bound it only when it could overshoot the new stop.
    if (!braking && Math.abs(motion.velocity) > Math.abs(distance) * motion.rate) {
      motion.velocity = distance * motion.rate;
    }
    motion.target = target;
    motion.direction = direction;
    motion.throughStacks = throughStacks;
    queue();
  }

  function by(delta, limit = Infinity) {
    const direction = Math.sign(delta);
    // A new direction should brake immediately, even after a burst of wheel events.
    if (motion?.direction !== direction && motion && Math.abs(motion.position - scrollY) > 4) stop();
    const start = motion?.direction === direction ? motion.target : motion?.position ?? scrollY;
    const target = start + delta;
    const pending = Math.max(-limit, Math.min(limit, target - scrollY));
    move(scrollY + pending, { direction });
  }

  function canScrollInside(event, delta) {
    return event.composedPath().some((element) => {
      if (!(element instanceof HTMLElement) || element === document.body || element === document.documentElement) return false;
      if (element.scrollHeight <= element.clientHeight + 1) return false;
      const style = getComputedStyle(element);
      if (!/^(auto|scroll)$/.test(style.overflowY)) return false;
      return style.overscrollBehaviorY !== "auto" ||
        (delta > 0 ? element.scrollTop + element.clientHeight < element.scrollHeight - 1 : element.scrollTop > 1);
    });
  }

  window.addEventListener("wheel", (event) => {
    const { deltaMode, deltaX, deltaY } = event;
    if (!event.cancelable || event.defaultPrevented || reducedMotion.matches || document.body.classList.contains("is-locked")) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey || Math.abs(deltaX) >= Math.abs(deltaY)) {
      stop();
      wheelMode = undefined;
      return;
    }
    if (event.timeStamp - lastWheel > 160 || wheelMode === undefined) {
      // Small or fractional pixel deltas usually carry trackpad momentum.
      wheelMode = deltaMode !== 0 || (Number.isInteger(deltaY) && Math.abs(deltaY) >= 48);
    }
    if (deltaMode === 0 && !Number.isInteger(deltaY)) wheelMode = false;
    lastWheel = event.timeStamp;
    if (!wheelMode || canScrollInside(event, deltaY)) {
      stop();
      return;
    }
    event.preventDefault();
    by(deltaY * (deltaMode === 1 ? 16 : deltaMode === 2 ? innerHeight : 1), innerHeight * 1.6);
  }, { passive: false });

  window.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || reducedMotion.matches || document.body.classList.contains("is-locked") ||
        event.altKey || event.ctrlKey || event.metaKey ||
        event.target.closest?.("input, select, textarea, [contenteditable], [role='tab'], [role='slider']")) return;
    if (event.key === " " && event.target.closest?.("button, a[href], summary")) return;
    const page = Math.max(40, innerHeight * 0.87);
    const delta = { ArrowDown: 52, ArrowUp: -52, PageDown: page, PageUp: -page, " ": event.shiftKey ? -page : page }[event.key];
    if (event.key === "Home" || event.key === "End") {
      if (canScrollInside(event, event.key === "End" ? 1 : -1)) return;
      event.preventDefault();
      move(event.key === "End" ? bounds() : 0);
    } else if (delta && !canScrollInside(event, delta)) {
      event.preventDefault();
      by(delta);
    }
  });

  window.addEventListener("scroll", () => {
    if (scrollY !== view?.y) queue();
  }, { passive: true });
  window.addEventListener("pointerdown", interrupt, { passive: true });
  window.addEventListener("resize", refresh);
  window.addEventListener("sa:ready", refresh);
  if ("ResizeObserver" in window) new ResizeObserver(refresh).observe(document.body);
  window.addEventListener("pagehide", interrupt);
  document.addEventListener("visibilitychange", invalidate);
  reducedMotion.addEventListener("change", () => {
    interrupt();
    invalidate();
  });

  window.siteScroll = {
    to: move,
    refresh,
    limitScroll(limit) {
      scrollLimit = limit;
    },
    onLayout(observer) {
      layoutObservers.add(observer);
      refresh();
    },
    onFrame(observer) {
      observers.add(observer);
      invalidate();
    },
    animate(render) {
      renderers.add(render);
      invalidate();
    },
  };
})();
