(() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const observer = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries)
        if (isIntersecting) {
          observer.unobserve(target);
          if (!reduce.matches)
            target.animate(
              [
                { opacity: 0.45, translate: "0 14px" },
                { opacity: 1, translate: "0 0" },
              ],
              { duration: 420, easing: "cubic-bezier(.22,.68,.21,1)" },
            );
        }
    },
    { rootMargin: "0px 0px 32px" },
  );
  const seen = new WeakSet();
  let scheduled = false;
  function scan() {
    scheduled = false;
    for (const el of document.querySelectorAll(
      ".art,.lift,.panel,.metrics article,.cards article,.list,.mapgrid,.ops .scroll,dialog[open]",
    )) {
      if (!seen.has(el)) {
        observer.observe(el);
        seen.add(el);
      }
    }
  }
  function queue() {
    if (!scheduled) {
      scheduled = true;
      requestAnimationFrame(scan);
    }
  }
  new MutationObserver(queue).observe(document.body, {
    childList: true,
    subtree: true,
  });
  scan();
  document.addEventListener(
    "pointermove",
    (e) => {
      const scene = document.querySelector(".art");
      if (!scene || reduce.matches || e.pointerType === "touch") return;
      scene.style.setProperty(
        "--dx",
        (e.clientX / innerWidth - 0.5) * 24 + "px",
      );
      scene.style.setProperty(
        "--dy",
        (e.clientY / innerHeight - 0.5) * 16 + "px",
      );
    },
    { passive: true },
  );
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (reduce.matches || !e.target.closest('button,a,.art,[role="button"]'))
        return;
      const dot = document.createElement("span");
      dot.className = "touch-wave";
      dot.style.left = e.clientX + "px";
      dot.style.top = e.clientY + "px";
      document.body.append(dot);
      dot
        .animate(
          [
            { transform: "scale(.1)", opacity: 0.7 },
            { transform: "scale(1)", opacity: 0 },
          ],
          { duration: 420, easing: "ease-out" },
        )
        .finished.then(() => dot.remove());
    },
    { passive: true },
  );
})();
