(() => {
  const videos = [...document.querySelectorAll("[data-preview-video]")];
  if (!videos.length || !("IntersectionObserver" in window)) return;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const visible = new Set();

  function attach(video) {
    const source = video.querySelector("source[data-src]");
    if (!source) return;
    video.preload = "metadata";
    source.src = source.dataset.src;
    source.removeAttribute("data-src");
    video.load();
  }

  function sync(video) {
    if (document.hidden || reducedMotion.matches || !visible.has(video)) {
      video.pause();
      return;
    }
    attach(video);
    if (video.paused) video.play().catch(() => {});
  }

  const warm = new IntersectionObserver((entries, observer) => {
    if (reducedMotion.matches || navigator.connection?.saveData) return;
    entries.forEach(({ target, isIntersecting, boundingClientRect }) => {
      if (!isIntersecting || !boundingClientRect.width) return;
      attach(target);
      observer.unobserve(target);
    });
  }, { rootMargin: "220px 0px" });

  const play = new IntersectionObserver((entries) => {
    entries.forEach(({ target, intersectionRatio }) => {
      if (intersectionRatio >= 0.2) visible.add(target);
      else visible.delete(target);
      sync(target);
    });
  }, { threshold: 0.2 });

  videos.forEach((video) => {
    video.addEventListener("playing", () => video.classList.add("has-video-frame"), { once: true });
    warm.observe(video);
    play.observe(video);
  });

  const syncVisible = () => visible.forEach(sync);
  document.addEventListener("visibilitychange", syncVisible);
  reducedMotion.addEventListener("change", syncVisible);
})();
