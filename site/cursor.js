(() => {
  const finePointer = matchMedia("(any-hover: hover) and (any-pointer: fine)");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const root = document.documentElement;
  const nativeTargets = "input, textarea, select, [contenteditable]:not([contenteditable='false']), video[controls], iframe";
  const cursor = document.createElement("div");
  cursor.className = "ring-cursor";
  cursor.setAttribute("aria-hidden", "true");
  const ring = document.createElement("span");
  ring.className = "ring-cursor-outline";
  const dot = document.createElement("span");
  dot.className = "ring-cursor-dot";
  cursor.append(ring, dot);
  document.body.append(cursor);

  let x = 0;
  let y = 0;
  let ringX = 0;
  let ringY = 0;
  let lastTime = 0;
  let frame = 0;
  let visible = false;
  const setPosition = (element, left, top) => {
    element.style.transform = `translate3d(${left}px, ${top}px, 0)`;
  };

  function hide() {
    visible = false;
    root.classList.remove("has-ring-cursor");
    cancelAnimationFrame(frame);
    frame = 0;
    lastTime = 0;
  }

  function draw(now) {
    frame = 0;
    if (!visible) return;
    const dt = lastTime ? Math.min(now - lastTime, 40) : 16;
    const follow = reducedMotion.matches ? 1 : 1 - Math.exp(-dt / 37);
    const targetX = x + 9;
    const targetY = y + 9;
    ringX += (targetX - ringX) * follow;
    ringY += (targetY - ringY) * follow;
    const moving = Math.hypot(targetX - ringX, targetY - ringY) > 0.25;
    setPosition(dot, x, y);
    setPosition(ring, moving ? ringX : targetX, moving ? ringY : targetY);
    lastTime = moving ? now : 0;
    if (moving) frame = requestAnimationFrame(draw);
  }

  function update(event) {
    if (!finePointer.matches || event.pointerType !== "mouse" ||
        event.target.closest?.(nativeTargets) ||
        event.clientX < 0 || event.clientY < 0 ||
        event.clientX >= root.clientWidth || event.clientY >= root.clientHeight) {
      if (visible) hide();
      return;
    }
    x = event.clientX;
    y = event.clientY;
    if (!visible) {
      visible = true;
      ringX = x + 9;
      ringY = y + 9;
      draw(performance.now());
      root.classList.add("has-ring-cursor");
    } else if (!frame) {
      frame = requestAnimationFrame(draw);
    }
  }

  document.addEventListener("pointermove", update, { passive: true });
  document.addEventListener("pointerover", update, { passive: true });
  document.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "mouse") hide();
  }, { passive: true });
  document.addEventListener("pointerout", (event) => {
    if (!event.relatedTarget) hide();
  }, { passive: true });
  document.addEventListener("pointercancel", hide, { passive: true });
  window.addEventListener("blur", hide);
  window.addEventListener("pagehide", hide);
  finePointer.addEventListener("change", hide);
})();
