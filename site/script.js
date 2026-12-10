/* ============================================================
   STRATON ALLY — motion layer
   char-by-char mask reveal · scroll progress · parallax
   ============================================================ */
(() => {
  "use strict";

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));
  const layoutTop = (element) => {
    let top = 0;
    for (let node = element; node; node = node.offsetParent) top += node.offsetTop;
    return top;
  };

  /* Use one progress value for the counter and the ring. */
  const loader = $("#saLoader");
  if (loader) {
    const loaderNum = $("[data-sa-loader-num]", loader);
    const canvas = $("#galTerrain");
    const firstTerrainFrame = new Promise((resolve) => {
      if (!canvas || canvas.classList.contains("is-ready") || document.body.classList.contains("no-gl")) {
        resolve();
      } else {
        window.addEventListener("sa:terrain-ready", resolve, { once: true });
      }
    });
    const finish = () => {
      loader.classList.add("is-done");
      document.documentElement.classList.remove("is-loading");
      document.body.classList.remove("is-locked");
      window.dispatchEvent(new Event("sa:ready"));
    };

    document.body.classList.add("is-locked");
    const essentialImages = $$("#saLoader img, #siteHeader img");
    const resources = [firstTerrainFrame, document.fonts?.ready, ...essentialImages.map((image) => image.decode())];
    let ready = false;
    Promise.allSettled(resources).then(() => { ready = true; });

    let start;
    let tailStart;
    let progress = 0;
    let tailProgress;
    let displayed = 0;
    function tickLoader(now) {
      start ??= now;
      const elapsed = now - start;
      if (ready && elapsed >= (reduceMotion ? 0 : 760) && tailStart === undefined) {
        tailStart = now;
        tailProgress = progress;
      }
      if (tailStart === undefined) {
        // Leave a small arc to complete while essential resources finish loading.
        const t = Math.min(1, elapsed / 760);
        progress = reduceMotion ? 0 : 0.93 * (1 - (1 - t) ** 1.45) +
          0.06 * (1 - Math.exp(-Math.max(0, elapsed - 760) / 850));
      } else {
        const t = reduceMotion ? 1 : Math.min(1, (now - tailStart) / 290);
        progress = t === 1 ? 1 : tailProgress + (1 - tailProgress) * (t * t * (3 - 2 * t));
      }
      const percent = progress >= 1 ? 100 : Math.floor(progress * 100);
      loader.style.setProperty("--sa-arc", String(progress));
      if (loaderNum && percent !== displayed) loaderNum.textContent = `${percent}%`;
      displayed = percent;
      if (percent === 100) {
        requestAnimationFrame(() => window.setTimeout(finish, reduceMotion ? 0 : 110));
      } else {
        requestAnimationFrame(tickLoader);
      }
    }
    requestAnimationFrame(tickLoader);
  }

  /* Reveal content once with a shared viewport observer. It stays readable until enhancement is ready. */
  const startReveals = () => {
    if (reduceMotion || !("IntersectionObserver" in window)) return;
    const reveal = new IntersectionObserver((entries) => {
      entries.forEach(({ target, isIntersecting }) => {
        if (!isIntersecting) return;
        target.classList.add("is-in", "viewport-reveal");
        reveal.unobserve(target);
      });
    });

    const targets = new Set($$("main .reveal, main [data-split], main section:not(.policy-layout) h2"));
    targets.forEach((target) => {
      // A heading can contain split-marked text. Animate the larger element once.
      if (!target.closest(".stacking-cards") && !targets.has(target.parentElement.closest("[data-split], h2, .reveal"))) {
        reveal.observe(target);
      }
    });
  };

  if (document.documentElement.classList.contains("is-loading")) {
    window.addEventListener("sa:ready", startReveals, { once: true });
  } else {
    startReveals();
  }

  const header = $("#siteHeader");
  const decks = $$(".stack-sequence").map((section) => ({
    section,
    content: $(".stack-content", section),
    cards: Array.from($(".stacking-cards", section).children),
  }));
  if (decks.length) {
    const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
    let ranges = [];
    const updateDecks = () => {
      const headerHeight = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--compact-header-h"));
      const available = innerHeight - headerHeight;
      const step = Math.min(155, Math.max(92, Math.round(available * 0.16)));
      const layouts = decks.map(({ content, cards }) => {
        const contentHeight = content.offsetHeight;
        const height = Math.max(available, contentHeight + 60);
        const top = innerHeight - height;
        const contentTop = layoutTop(content);
        const cardOffsets = cards.map((card) => layoutTop(card) - contentTop);
        const inset = (height - contentHeight - 36) / 2;
        // On shorter screens, users read the upper cards on the way to the pin.
        const firstVisible = cardOffsets.findIndex((offset) => offset >= height - available - inset);
        const first = Math.max(1, firstVisible + 1);
        return { height, top, first, cardOffsets, inset, active: !motionPreference.matches && available >= 470 &&
          firstVisible !== -1 && first < cards.length };
      });

      decks.forEach((deck, index) => {
        Object.assign(deck, layouts[index]);
        deck.section.classList.toggle("is-pinned-stack", deck.active);
        if (!deck.active) return;
        deck.section.style.setProperty("--stack-top", `${deck.top}px`);
        deck.section.style.setProperty("--stack-viewport", `${deck.height}px`);
        deck.section.style.setProperty("--stack-run", `${step * (deck.cards.length - deck.first) + 24}px`);
      });
      decks.forEach((deck) => {
        if (!deck.active) return;
        const sectionTop = layoutTop(deck.section);
        deck.start = sectionTop - deck.top;
        deck.ranges = deck.cardOffsets.map((offset, index) => {
          const naturalStart = sectionTop + deck.inset + offset - innerHeight + 12;
          const length = index < deck.first ? 76 : step;
          const start = index < deck.first
            ? Math.min(Math.round(naturalStart), deck.start - length * (deck.first - index))
            : deck.start + (index - deck.first) * step;
          return { start, end: start + length };
        });
        // Equal row offsets and short cards can otherwise share a reveal interval.
        for (let index = deck.first - 2; index >= 0; index -= 1) {
          const range = deck.ranges[index];
          const end = Math.min(range.end, deck.ranges[index + 1].start);
          deck.ranges[index] = { start: end - (range.end - range.start), end };
        }
        deck.lastY = undefined;
      });
      ranges = decks.filter((deck) => deck.active).flatMap((deck) => deck.ranges);
    };
    siteScroll.onLayout(updateDecks);
    const limitRange = (from, target, elapsed) => {
      if (from === target) return target;
      const forward = target > from;
      const range = forward
        ? ranges.find(({ start, end }) => end > from && start < target)
        : ranges.findLast(({ start, end }) => start < from && end > target);
      if (!range) return target;
      const { start, end } = range;
      // Paint each boundary and give every card time to settle, even on a fling.
      if (forward && from < start) return start;
      if (!forward && from > end) return end;
      const distance = Math.max(1, Math.floor((end - start) * elapsed / 160));
      return forward ? Math.min(target, end, from + distance) : Math.max(target, start, from - distance);
    };
    siteScroll.limitScroll(limitRange);
    siteScroll.onFrame(({ y }) => {
      for (const deck of decks) {
        if (!deck.active) continue;
        const { cards, ranges } = deck;
        const position = Math.max(ranges[0].start, Math.min(ranges.at(-1).end, y));
        if (position === deck.lastY) continue;
        deck.lastY = position;
        cards.forEach((card, index) => {
          const { start, end } = ranges[index];
          const progress = Math.max(0, Math.min(1, (position - start) / (end - start)));
          const eased = progress * progress * (3 - 2 * progress);
          const amount = eased.toFixed(3);
          const state = position <= start ? "waiting" : position >= end ? "shown" : "revealing";
          if (card.dataset.stackState !== state) card.dataset.stackState = state;
          if (card.style.getPropertyValue("--card-reveal") !== amount) card.style.setProperty("--card-reveal", amount);
        });
      }
    });
    motionPreference.addEventListener("change", siteScroll.refresh);
    if ("ResizeObserver" in window) {
      const sizes = new ResizeObserver(siteScroll.refresh);
      decks.forEach(({ content }) => sizes.observe(content));
    }
  }

  /* ---------------------------------------------------------
     3. Scroll progress + header behaviour + parallax
     --------------------------------------------------------- */
  const progressNum = $("#progressNum");
  const progressBar = $("#progressBar");
  const toTop = $("#toTop");
  const heroMedia = $(".hero-media video, .hero-media img");
  const process = $(".delivery-process");
  const processDeck = decks.find(({ section }) => section === process);
  let processStart = 0;
  let processHeight = 1;
  let lastProcess;
  let compact = false;
  if (process) siteScroll.onLayout(() => {
    processStart = layoutTop(process);
    processHeight = process.offsetHeight || 1;
  });

  function onScroll({ y, max: docH, height }) {
    const nextCompact = compact ? y > 22 : y >= 64;
    if (header && nextCompact !== compact) {
      compact = nextCompact;
      header.classList.toggle("is-compact", compact);
      if (!compact && document.activeElement === $("#menuBtn") && matchMedia("(min-width: 881px)").matches) {
        $(".header-brand", header).focus({ preventScroll: true });
      }
    }
    const pct = docH > 0 ? Math.min(100, Math.max(0, (y / docH) * 100)) : 0;

    const label = `${Math.round(pct)}%`;
    if (progressNum && progressNum.textContent !== label) progressNum.textContent = label;
    if (progressBar) progressBar.style.transform = `scaleX(${pct / 100})`;

    if (toTop) toTop.classList.toggle("is-visible", y > height * 1.2);
    if (process) {
      let fraction = (height / 2 + y - processStart) / processHeight;
      if (processDeck?.active) {
        const first = processDeck.ranges[0].start;
        const last = processDeck.ranges.at(-1).end;
        fraction = (y - first) / (last - first);
      }
      const progress = Math.max(0, Math.min(1, fraction));
      if (progress !== lastProcess) process.style.setProperty("--process-progress", progress);
      lastProcess = progress;
    }

    if (heroMedia && !reduceMotion && y < height * 1.2) {
      const k = Math.min(1, y / height);
      heroMedia.style.transform = `scale(${1.14 + k * 0.06}) translateY(${k * 40}px)`;
      heroMedia.style.opacity = String(Math.max(0.2, 0.92 - k * 0.55));
    }
  }

  if (header || progressNum || progressBar || toTop || heroMedia || process) {
    siteScroll.onFrame(onScroll);
  }

  /* ---------------------------------------------------------
     4. Counters
     --------------------------------------------------------- */
  const counters = $$("[data-count]");

  function animateCounter(el) {
    const target = parseFloat(el.dataset.count || "0");
    const decimals = parseInt(el.dataset.decimals || "0", 10);
    const suffix = el.dataset.suffix || "";
    const duration = 1600;
    const start = performance.now();

    function frame(now) {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      el.textContent = (target * eased).toFixed(decimals) + suffix;
      if (t < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  if (counters.length) {
    if (reduceMotion || !("IntersectionObserver" in window)) {
      counters.forEach((el) => {
        const decimals = parseInt(el.dataset.decimals || "0", 10);
        el.textContent = parseFloat(el.dataset.count).toFixed(decimals) + (el.dataset.suffix || "");
      });
    } else {
      const cio = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            animateCounter(entry.target);
            cio.unobserve(entry.target);
          });
        },
        { threshold: 0.5 }
      );
      counters.forEach((el) => cio.observe(el));
    }
  }

  /* ---------------------------------------------------------
     6. Work rail: arrows, drag, index
     --------------------------------------------------------- */
  const rail = $("#workRail");
  const prevBtn = $("#workPrev");
  const nextBtn = $("#workNext");
  const workIndex = $("#workIndex");

  if (rail) {
    const showcase = $(".work-showcase");
    const pin = $(".work-showcase-inner", showcase);
    const cards = $$(".work-card", rail);
    const desktop = matchMedia("(min-width: 1000px) and (prefers-reduced-motion: no-preference)");
    let max = 0;
    let start = 0;
    let pinned = false;
    let stops = [];
    let offset = -1;
    const updateIndex = (left) => {
      const current = stops.reduce((best, x, i) =>
        Math.abs(x - left) <= Math.abs(stops[best] - left) ? i : best, 0);
      const idx = max > 1 && left >= max - 2 ? cards.length : current + 1;
      const label = String(idx).padStart(2, "0");
      if (workIndex.textContent !== label) workIndex.textContent = label;
      prevBtn.disabled = left <= 2;
      nextBtn.disabled = left >= max - 2;
    };

    const syncPinnedRail = ({ y }) => {
      if (!pinned) return;
      const left = Math.min(max, Math.max(0, Math.round(y - start)));
      if (left === offset) return;
      offset = left;
      rail.scrollLeft = left;
      updateIndex(left);
    };

    const moveRail = (direction) => {
      const left = rail.scrollLeft;
      const target = direction > 0
        ? stops.find((x) => x > left + 2) ?? max
        : stops.findLast((x) => x < left - 2) ?? 0;
      if (pinned) {
        siteScroll.to(start + target, { throughStacks: false });
      } else {
        rail.scrollTo({ left: target, behavior: reduceMotion ? "instant" : "smooth" });
      }
    };

    const refreshRail = () => {
      const top = parseFloat(getComputedStyle(pin).top) || 0;
      pinned = desktop.matches && pin.offsetHeight + top < innerHeight - 24;
      max = rail.scrollWidth - rail.clientWidth;
      const first = cards[0].offsetLeft;
      stops = [...new Set(cards.map((card) => Math.min(max, card.offsetLeft - first)))];
      start = layoutTop(showcase) - top;
      showcase.classList.toggle("is-pinned", pinned);
      const distance = `${max}px`;
      if (showcase.style.getPropertyValue("--work-distance") !== distance) showcase.style.setProperty("--work-distance", distance);
      offset = -1;
      if (!pinned) updateIndex(rail.scrollLeft);
    };

    prevBtn.addEventListener("click", () => moveRail(-1));
    nextBtn.addEventListener("click", () => moveRail(1));
    rail.addEventListener("keydown", (event) => {
      if (event.target !== rail || !["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      moveRail(event.key === "ArrowRight" ? 1 : -1);
    });
    rail.addEventListener("scroll", () => {
      const left = rail.scrollLeft;
      if (pinned && Math.abs(left - offset) <= 1) return;
      updateIndex(left);
      if (pinned && scrollY >= start - 2 && scrollY <= start + max + 2) {
        siteScroll.to(start + left, { instant: true });
      }
    }, { passive: true });
    siteScroll.onFrame(syncPinnedRail);
    siteScroll.onLayout(refreshRail);
    desktop.addEventListener("change", siteScroll.refresh);
    if ("ResizeObserver" in window) new ResizeObserver(siteScroll.refresh).observe(pin);

    /* drag to scroll (pointer) */
    let down = false;
    let startX = 0;
    let startLeft = 0;

    rail.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "mouse" || e.button !== 0 || e.target.closest("a")) return;
      down = true;
      startX = e.clientX;
      startLeft = rail.scrollLeft;
      rail.style.cursor = "grabbing";
    });
    window.addEventListener("pointermove", (e) => {
      if (!down) return;
      const dx = e.clientX - startX;
      if (Math.abs(dx) <= 4) return;
      const target = Math.min(max, Math.max(0, startLeft - dx));
      if (pinned) {
        siteScroll.to(start + target, { instant: true });
      } else rail.scrollLeft = target;
    });
    ["pointerup", "pointercancel"].forEach((evt) =>
      window.addEventListener(evt, () => {
        down = false;
        rail.style.cursor = "";
      })
    );

  }

  /* ---------------------------------------------------------
     7. Mobile menu
     --------------------------------------------------------- */
  const menuBtn = $("#menuBtn");
  const menuOverlay = $("#menuOverlay");
  const menuClose = $("#menuClose");

  const menuItems = menuOverlay ? $$("button, a[href]", menuOverlay) : [];
  const pageContent = $$("#siteHeader, #main, .site-footer, .to-top, .skip-link");

  function setMenu(open) {
    if (!menuOverlay || !menuBtn) return;
    menuOverlay.classList.toggle("is-open", open);
    document.body.classList.toggle("is-locked", open);
    document.body.classList.toggle("menu-open", open);
    menuBtn.setAttribute("aria-expanded", String(open));
    if (open) {
      menuOverlay.inert = false;
      menuOverlay.setAttribute("aria-hidden", "false");
      menuOverlay.setAttribute("tabindex", "-1");
      menuOverlay.focus({ preventScroll: true });
    }
    pageContent.forEach((element) => { element.inert = open; });
    if (open) return;
    const trigger = !compact && matchMedia("(min-width: 881px)").matches ? $(".header-brand", header) : menuBtn;
    trigger.focus({ preventScroll: true });
    menuOverlay.inert = true;
    menuOverlay.setAttribute("aria-hidden", "true");
  }

  menuBtn?.addEventListener("click", () => setMenu(!menuOverlay.classList.contains("is-open")));
  menuClose?.addEventListener("click", () => setMenu(false));
  menuItems.filter((item) => item.matches("a")).forEach((item) => item.addEventListener("click", () => setMenu(false)));
  document.addEventListener("keydown", (e) => {
    if (!menuOverlay?.classList.contains("is-open")) return;
    if (e.key === "Escape") setMenu(false);
    if (e.key !== "Tab") return;
    const first = menuItems[0];
    const last = menuItems.at(-1);
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === menuOverlay)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  });

  /* ---------------------------------------------------------
     8. Anchor scrolling with header offset
     --------------------------------------------------------- */
  $$('a[href^="#"]').forEach((link) => {
    link.addEventListener("click", (e) => {
      const id = link.getAttribute("href");
      if (!id || id === "#" || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const target = document.getElementById(id.slice(1));
      if (!target) return;
      e.preventDefault();
      const offset = (header?.offsetHeight || 0) + 12;
      if (link.classList.contains("skip-link")) {
        target.tabIndex = -1;
        target.focus({ preventScroll: true });
      }
      siteScroll.to(id === "#top" ? 0 : layoutTop(target) - offset, { throughStacks: false });
      history.replaceState(null, "", id);
    });
  });

  /* ---------------------------------------------------------
     9. Misc
     --------------------------------------------------------- */
  const year = $("#year");
  if (year) year.textContent = String(new Date().getFullYear());

  const form = $("#contactForm");
  if (form) {
    form.addEventListener("submit", (e) => {
      if (!form.checkValidity()) {
        e.preventDefault();
        form.reportValidity();
      }
    });
  }

  const capabilityCards = $("#capability-cards");
  if (capabilityCards) {
    const tabs = $$("[data-capability-tab]");
    const cards = $$(".capability-panel", capabilityCards);
    const selectCapability = (active) => {
      tabs.forEach((tab) => {
        tab.setAttribute("aria-selected", String(tab === active));
        tab.tabIndex = tab === active ? 0 : -1;
      });
      const selected = active.getAttribute("aria-controls");
      cards.forEach((card) => {
        card.hidden = card.id !== selected;
        if (card.hidden) $("video", card)?.pause();
      });
    };
    tabs.forEach((tab, index) => {
      tab.addEventListener("click", () => selectCapability(tab));
      tab.addEventListener("focus", () => selectCapability(tab));
      tab.addEventListener("pointerenter", (event) => {
        if (event.pointerType === "mouse") selectCapability(tab);
      });
      tab.addEventListener("keydown", (event) => {
        const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[event.key];
        let next = offset ? tabs[(index + offset + tabs.length) % tabs.length] : null;
        if (event.key === "Home") next = tabs[0];
        if (event.key === "End") next = tabs.at(-1);
        if (!next) return;
        event.preventDefault();
        selectCapability(next);
        next.focus();
      });
    });
    const selectFromHash = () => {
      const tab = tabs.find((item) => "#" + item.getAttribute("aria-controls") === location.hash);
      if (tab) selectCapability(tab);
    };
    window.addEventListener("hashchange", selectFromHash);
    selectFromHash();
  }

  const concepts = $("#concepts");
  if (concepts) {
    const cards = $$(".gal-card", concepts);
    const count = $("[data-browse-count='concept']");
    let stops = [];
    let active = -1;
    siteScroll.onLayout(() => {
      const first = cards[0].offsetLeft;
      stops = cards.map((card) => card.offsetLeft - first);
    });

    const selectConcept = (index) => {
      const selected = (index + cards.length) % cards.length;
      if (active === selected) return;
      cards[active]?.removeAttribute("aria-current");
      active = selected;
      cards[active].setAttribute("aria-current", "true");
      count.textContent = `${String(active + 1).padStart(2, "0")} / ${String(cards.length).padStart(2, "0")}`;
    };

    const moveConcept = (offset) => {
      selectConcept(active + offset);
      concepts.scrollTo({ left: stops[active], behavior: reduceMotion ? "instant" : "smooth" });
    };
    $("[data-browse='concept-prev']").addEventListener("click", () => moveConcept(-1));
    $("[data-browse='concept-next']").addEventListener("click", () => moveConcept(1));
    concepts.addEventListener("scroll", () => {
      const left = concepts.scrollLeft;
      const nearest = stops.reduce((best, position, index) =>
        Math.abs(position - left) < Math.abs(stops[best] - left) ? index : best, 0);
      selectConcept(nearest);
    }, { passive: true });
    cards.forEach((card, index) => card.addEventListener("focus", () => selectConcept(index)));
    selectConcept(0);
  }

  const team = $(".team-browser");
  if (team) {
    const tabList = $("[aria-label='Office teams']");
    const tabs = $$("[role='tab']", tabList);
    const panels = $$(".team-rail", team);
    let pinned = 0;
    let active = 0;
    let auto = !reduceMotion && "IntersectionObserver" in window;
    let visible = false;
    let frame = 0;
    let position = 0;
    let time = 0;
    let direction = 1;
    const toggle = $("[data-team-motion]", team);

    const animate = (now) => {
      const panel = panels[active];
      const end = panel.scrollWidth - panel.clientWidth;
      position = Math.min(end, Math.max(0, position + direction * (time ? Math.min(now - time, 40) : 0) * 0.03));
      panel.scrollLeft = position;
      if (position === end) direction = -1;
      if (position === 0) direction = 1;
      time = now;
      frame = requestAnimationFrame(animate);
    };

    const updateMotion = () => {
      cancelAnimationFrame(frame);
      time = 0;
      const panel = panels[active];
      const run = auto && visible && !panel.matches(":hover, :focus-within");
      team.classList.toggle("is-advancing", run);
      if (run) {
        position = panel.scrollLeft;
        frame = requestAnimationFrame(animate);
      }
      toggle.textContent = auto ? "Pause team carousel" : "Play team carousel";
    };

    const pauseMotion = () => {
      auto = false;
      updateMotion();
    };

    const showTeam = (index) => {
      active = index;
      tabs.forEach((tab, tabIndex) => {
        const selected = index === tabIndex;
        tab.setAttribute("aria-selected", String(selected));
        tab.tabIndex = selected ? 0 : -1;
        panels[tabIndex].hidden = !selected;
      });
      direction = 1;
      updateMotion();
    };

    tabs.forEach((tab, index) => {
      tab.addEventListener("pointerenter", (event) => {
        if (event.pointerType === "mouse") showTeam(index);
      });
      tab.addEventListener("click", () => showTeam(pinned = index));
      tab.addEventListener("keydown", (event) => {
        let next;
        if (event.key === "Home") next = 0;
        else if (event.key === "End") next = tabs.length - 1;
        else if (event.key === "ArrowLeft" || event.key === "ArrowRight") next = (index + 1) % tabs.length;
        else return;
        event.preventDefault();
        showTeam(pinned = next);
        tabs[next].focus();
      });
    });
    tabList.addEventListener("pointerleave", () => showTeam(pinned));

    const moveProfile = (direction) => {
      pauseMotion();
      const panel = panels[active];
      const step = panel.firstElementChild.offsetWidth;
      panel.scrollBy({ left: direction * step, behavior: reduceMotion ? "instant" : "smooth" });
    };
    $("[data-browse='profile-prev']", team).addEventListener("click", () => moveProfile(-1));
    $("[data-browse='profile-next']", team).addEventListener("click", () => moveProfile(1));
    toggle.hidden = !auto;
    toggle.addEventListener("click", () => {
      auto = !auto;
      updateMotion();
    });
    if (auto) {
      const observer = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        updateMotion();
      }, { threshold: 0.2 });
      observer.observe(team);
    }
    updateMotion();
    panels.forEach((panel) => {
      let drag;
      ["pointerenter", "pointerleave", "focusin", "focusout"].forEach((event) => {
        panel.addEventListener(event, () => requestAnimationFrame(updateMotion));
      });
      panel.addEventListener("pointerdown", (event) => {
        pauseMotion();
        if (event.pointerType !== "mouse" || event.button !== 0) return;
        drag = { id: event.pointerId, x: event.clientX, left: panel.scrollLeft };
        panel.setPointerCapture(event.pointerId);
      });
      panel.addEventListener("pointermove", (event) => {
        if (!drag || event.pointerId !== drag.id || Math.abs(event.clientX - drag.x) < 5) return;
        panel.classList.add("is-dragging");
        panel.scrollLeft = drag.left + drag.x - event.clientX;
      });
      panel.addEventListener("lostpointercapture", () => {
        drag = null;
        if (!panel.classList.contains("is-dragging")) return;
        const step = panel.firstElementChild.offsetWidth;
        panel.classList.remove("is-dragging");
        panel.scrollTo({ left: Math.round(panel.scrollLeft / step) * step, behavior: reduceMotion ? "instant" : "smooth" });
      });
      panel.addEventListener("keydown", (event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        moveProfile(event.key === "ArrowLeft" ? -1 : 1);
      });
    });
  }

  /* 3-step project inquiry form */
  const inquiryForm = $("#inquiryForm:has([data-form-step])");
  if (inquiryForm) {
    const steps = $$("fieldset[data-form-step]", inquiryForm);
    const countEl = $("[data-form-count]", inquiryForm);
    const titleEl = $("[data-form-title]", inquiryForm);
    const backBtn = $("[data-form-back]", inquiryForm);
    const nextBtn = $("[data-form-next]", inquiryForm);
    const statusEl = $("[data-form-status]", inquiryForm);
    let current = 0;

    const renderStep = () => {
      steps.forEach((fs, idx) => fs.classList.toggle("is-active", idx === current));
      if (countEl) countEl.textContent = `${String(current + 1).padStart(2, "0")} / ${String(steps.length).padStart(2, "0")}`;
      if (titleEl) titleEl.textContent = steps[current]?.dataset.stepTitle || "";
      const readyToSubmit = current === steps.length - 1;
      if (backBtn) backBtn.hidden = current === 0;
      if (nextBtn) nextBtn.textContent = readyToSubmit ? "Save project brief ↗" : "Next step ↗";
    };

    backBtn?.addEventListener("click", () => {
      if (current > 0) {
        current -= 1;
        if (statusEl) statusEl.textContent = "";
        renderStep();
      }
    });

    inquiryForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const activeSet = steps[current];
      const fields = $$("input, select, textarea", activeSet || inquiryForm);
      for (const field of fields) {
        if (!field.checkValidity() || (field.required && !field.value.trim())) {
          if (statusEl) {
            statusEl.textContent = field.type === "email"
              ? "Enter a valid work email address."
              : "Please complete every field in this step.";
          }
          field.focus();
          field.reportValidity();
          return;
        }
      }
      if (current < steps.length - 1) {
        current += 1;
        if (statusEl) statusEl.textContent = "";
        renderStep();
        const firstInput = $("input, select, textarea", steps[current]);
        firstInput?.focus();
        return;
      }

      const data = Object.fromEntries(new FormData(inquiryForm).entries());
      try {
        localStorage.setItem("stratonally_brief", JSON.stringify({ ...data, savedAt: new Date().toISOString() }));
      } catch (err) {
        /* ignore storage errors */
      }
      const brief = [
        "STRATON ALLY — PROJECT BRIEF",
        "",
        `Name: ${data.name}`,
        `Email: ${data.email}`,
        `Company: ${data.company}`,
        `Project: ${data.project}`,
        "",
        data.description,
        "",
        "Saved locally. This brief has not been sent.",
      ].join("\n");
      const url = URL.createObjectURL(new Blob([brief], { type: "text/plain;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "straton-ally-project-brief.txt";
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10000);
      if (statusEl) statusEl.textContent = "Your brief is ready to download. Your details remain here for edits.";
    });

    renderStep();
  }

  const noteForm = $(".contact-note-form");
  noteForm?.addEventListener("submit", (event) => {
    event.preventDefault();
    const note = new FormData(noteForm);
    const body = [
      `Name: ${note.get("name")}`,
      `Email: ${note.get("email")}`,
      `Project type: ${note.get("project_type")}`,
      `Budget range: ${note.get("budget_range") || "Prefer to discuss"}`,
      "",
      "What needs to change?",
      note.get("message"),
    ].join("\r\n");
    window.location.href = `${noteForm.action}?subject=Project%20Note&body=${encodeURIComponent(body)}`;
  });

})();
