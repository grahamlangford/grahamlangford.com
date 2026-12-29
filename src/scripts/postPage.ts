function createProgressBar() {
  const progressContainer = document.createElement("div");
  progressContainer.className =
    "progress-container fixed top-0 z-10 h-1 w-full bg-background print:hidden";

  const progressBar = document.createElement("div");
  progressBar.className = "progress-bar h-1 w-0 bg-accent";
  progressBar.id = "myBar";

  progressContainer.appendChild(progressBar);
  document.body.appendChild(progressContainer);
}
/** Returns a function that stops tracking. */
function updateScrollProgress() {
  const onScroll = () => {
    const winScroll =
      document.body.scrollTop || document.documentElement.scrollTop;
    const height =
      document.documentElement.scrollHeight -
      document.documentElement.clientHeight;
    const scrolled = (winScroll / height) * 100;
    const myBar = document.getElementById("myBar");
    if (myBar) {
      myBar.style.width = `${scrolled}%`;
    }
  };
  document.addEventListener("scroll", onScroll);
  return () => {
    document.removeEventListener("scroll", onScroll);
  };
}
function addHeadingLinks() {
  const icon =
    document.querySelector<HTMLTemplateElement>("#heading-link-icon");
  if (!icon) {
    return;
  }
  const headings = Array.from(
    document.querySelectorAll<HTMLElement>("#article :is(h2, h3, h4, h5, h6)")
  );
  for (const heading of headings) {
    if (heading.classList.contains("sr-only") || !heading.id) {
      continue;
    }
    // Beside the heading, not inside, so the link stays out of its accessible name.
    const style = getComputedStyle(heading);
    const wrapper = document.createElement("div");
    wrapper.className = "heading-wrapper group flex items-baseline";
    wrapper.style.marginTop = style.marginTop;
    wrapper.style.marginBottom = style.marginBottom;
    heading.style.margin = "0";
    heading.style.minWidth = "0";

    const link = document.createElement("a");
    link.className =
      "ms-2 min-w-6 px-1 text-center no-underline md:opacity-0 md:group-hover:opacity-100 md:focus:opacity-100 print:hidden";
    link.href = `#${heading.id}`;
    link.setAttribute(
      "aria-label",
      `Link to section: ${heading.textContent.trim()}`
    );
    link.style.fontSize = style.fontSize;
    link.style.lineHeight = style.lineHeight;

    link.appendChild(icon.content.cloneNode(true));
    heading.before(wrapper);
    wrapper.append(heading, link);
  }
}
function attachCopyButtons() {
  const copyButtonLabel = "Copy";
  const codeBlocks = Array.from(document.querySelectorAll("pre"));

  for (const codeBlock of codeBlocks) {
    const wrapper = document.createElement("div");
    wrapper.style.position = "relative";

    const copyButton = document.createElement("button");
    // See the 5rem caption limit in fileName.ts.
    copyButton.className = `copy-code absolute end-3 -top-3 rounded bg-muted border border-control-border px-2 py-1 text-xs leading-4 text-foreground font-medium print:hidden`;
    copyButton.textContent = copyButtonLabel;
    codeBlock.setAttribute("tabindex", "0");
    codeBlock.appendChild(copyButton);

    codeBlock.parentNode?.insertBefore(wrapper, codeBlock);
    wrapper.appendChild(codeBlock);

    copyButton.addEventListener("click", () => {
      void copyCode(codeBlock, copyButton);
    });
  }

  async function copyCode(block: HTMLElement, button: HTMLButtonElement) {
    const code = block.querySelector("code");
    const text = code?.innerText;

    await navigator.clipboard.writeText(text ?? "");

    button.innerText = "Copied";

    setTimeout(() => {
      button.innerText = copyButtonLabel;
    }, 700);
  }
}
/** Accessible image lightbox for article images. Returns a function that closes it. */
function initLightbox(article: HTMLElement) {
  const prefersReducedMotion = () =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let overlay: HTMLDivElement | null = null;
  let lastFocused: HTMLElement | null = null;
  let removeDragListeners: (() => void) | null = null;

  // Defer attribute mutations so they don't push the LCP timestamp.
  // Event listeners below use delegation and don't need the attributes to exist yet.
  requestAnimationFrame(() => {
    const images = Array.from(article.querySelectorAll("img"));
    for (const image of images) {
      if (image.closest("a")) {
        continue;
      }
      image.setAttribute("role", "button");
      image.setAttribute("tabindex", "0");
      image.setAttribute("aria-haspopup", "dialog");
      image.setAttribute(
        "aria-label",
        image.alt ? `Zoom image: ${image.alt}` : "Zoom image"
      );
    }
  });

  function open(src: string, alt: string, trigger: HTMLElement) {
    if (overlay) {
      return;
    }
    lastFocused = trigger;

    const dialog = document.createElement("div");
    overlay = dialog;
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute(
      "aria-label",
      alt ? `Image preview: ${alt}` : "Image preview"
    );
    dialog.className =
      "fixed inset-0 z-50 flex cursor-zoom-out items-center justify-center bg-black/70 backdrop-blur-sm opacity-0 transition-opacity duration-200 motion-reduce:transition-none print:hidden";

    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.setAttribute("aria-label", "Close image preview");
    closeButton.className =
      "absolute end-4 top-4 z-1 flex size-11 items-center justify-center rounded bg-black/50 text-3xl leading-none text-white";
    closeButton.innerHTML = "&#10005;";
    closeButton.addEventListener("click", close);

    const image = document.createElement("img");
    image.src = src;
    image.alt = "";
    image.className =
      "max-h-[90dvh] max-w-[90dvw] cursor-default object-contain transition-transform duration-100 ease-out motion-reduce:transition-none data-[zoom=drag]:cursor-grabbing data-[zoom=drag]:transition-none data-[zoom=in]:cursor-grab";

    dialog.append(closeButton, image);
    dialog.addEventListener("click", event => {
      if (event.target === dialog && currentScale <= 1) {
        close();
      }
    });

    let currentScale = 1;
    let translateX = 0;
    let translateY = 0;
    let initialDist = 0;
    let initialScale = 1;
    let panStartX = 0;
    let panStartY = 0;
    let panStartTranslateX = 0;
    let panStartTranslateY = 0;
    let lastTapTime = 0;

    function applyTransform() {
      image.style.transform = `scale(${currentScale}) translate(${translateX}px, ${translateY}px)`;
      // A backdrop click only closes at fit size, so drop the zoom-out cursor while zoomed.
      dialog.classList.toggle("cursor-zoom-out", currentScale <= 1);
    }

    function resetTransform() {
      currentScale = 1;
      translateX = 0;
      translateY = 0;
      image.style.transform = "";
      image.removeAttribute("data-zoom");
      dialog.classList.add("cursor-zoom-out");
    }

    // Keep the zoomed image from being panned past its edges.
    function clampTranslate() {
      if (!overlay) {
        return;
      }
      const maxX = Math.max(
        0,
        (image.clientWidth - dialog.clientWidth / currentScale) / 2
      );
      const maxY = Math.max(
        0,
        (image.clientHeight - dialog.clientHeight / currentScale) / 2
      );
      translateX = Math.min(maxX, Math.max(-maxX, translateX));
      translateY = Math.min(maxY, Math.max(-maxY, translateY));
    }

    dialog.addEventListener(
      "touchstart",
      event => {
        const t = event.touches;
        const a = t[0];
        const b = t[1];
        if (t.length === 2 && a && b) {
          image.setAttribute("data-zoom", "drag");
          initialDist = Math.hypot(
            b.clientX - a.clientX,
            b.clientY - a.clientY
          );
          initialScale = currentScale;
        } else if (t.length === 1 && a) {
          const now = Date.now();
          if (now - lastTapTime < 300) {
            event.preventDefault();
            if (currentScale > 1) {
              resetTransform();
            } else {
              currentScale = 2;
              translateX = 0;
              translateY = 0;
              applyTransform();
              image.setAttribute("data-zoom", "in");
            }
            lastTapTime = 0;
            panStartX = a.clientX;
            panStartY = a.clientY;
            panStartTranslateX = translateX;
            panStartTranslateY = translateY;
          } else {
            lastTapTime = now;
            if (currentScale > 1) {
              image.setAttribute("data-zoom", "drag");
              panStartX = a.clientX;
              panStartY = a.clientY;
              panStartTranslateX = translateX;
              panStartTranslateY = translateY;
            }
          }
        }
      },
      { passive: false }
    );

    dialog.addEventListener(
      "touchmove",
      event => {
        const t = event.touches;
        const a = t[0];
        const b = t[1];
        if (t.length === 2 && a && b) {
          event.preventDefault();
          const dist = Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
          const oldScale = currentScale;
          currentScale = Math.min(
            4,
            Math.max(1, initialScale * (dist / initialDist))
          );

          const midX = (a.clientX + b.clientX) / 2;
          const midY = (a.clientY + b.clientY) / 2;
          const ox = dialog.clientWidth / 2;
          const oy = dialog.clientHeight / 2;
          translateX =
            (midX - ox) * (1 / currentScale - 1 / oldScale) + translateX;
          translateY =
            (midY - oy) * (1 / currentScale - 1 / oldScale) + translateY;
          clampTranslate();
          applyTransform();
        } else if (t.length === 1 && a) {
          if (currentScale > 1) {
            event.preventDefault();
            image.setAttribute("data-zoom", "drag");
            translateX =
              panStartTranslateX + (a.clientX - panStartX) / currentScale;
            translateY =
              panStartTranslateY + (a.clientY - panStartY) / currentScale;
            clampTranslate();
            applyTransform();
          } else {
            event.preventDefault();
          }
        }
      },
      { passive: false }
    );

    dialog.addEventListener("touchend", event => {
      if (event.touches.length === 0) {
        if (currentScale > 1) {
          image.setAttribute("data-zoom", "in");
        } else {
          image.removeAttribute("data-zoom");
        }
        if (currentScale <= 1.05) {
          resetTransform();
        }
      }
    });

    dialog.addEventListener("touchcancel", event => {
      if (event.touches.length === 0) {
        if (currentScale > 1) {
          image.setAttribute("data-zoom", "in");
        } else {
          image.removeAttribute("data-zoom");
        }
        if (currentScale <= 1.05) {
          resetTransform();
        }
      }
    });

    dialog.addEventListener(
      "wheel",
      event => {
        event.preventDefault();
        const oldScale = currentScale;
        const delta = -event.deltaY * 0.001;
        currentScale = Math.min(4, Math.max(1, currentScale * (1 + delta)));

        if (currentScale <= 1.05) {
          resetTransform();
        } else {
          image.setAttribute("data-zoom", "in");
          // Keep the point under the cursor fixed while zooming
          const ox = dialog.clientWidth / 2;
          const oy = dialog.clientHeight / 2;
          translateX =
            (event.clientX - ox) * (1 / currentScale - 1 / oldScale) +
            translateX;
          translateY =
            (event.clientY - oy) * (1 / currentScale - 1 / oldScale) +
            translateY;
          clampTranslate();
          applyTransform();
        }
      },
      { passive: false }
    );

    let isMouseDown = false;
    let mouseStartX = 0;
    let mouseStartY = 0;

    dialog.addEventListener("mousedown", event => {
      if (event.button !== 0 || currentScale <= 1) {
        return;
      }
      if (event.target instanceof Element && event.target.closest("button")) {
        return;
      }
      isMouseDown = true;
      mouseStartX = event.clientX;
      mouseStartY = event.clientY;
      panStartTranslateX = translateX;
      panStartTranslateY = translateY;
      image.setAttribute("data-zoom", "drag");
      event.preventDefault();
    });

    function onMouseMove(event: MouseEvent) {
      if (!isMouseDown || !overlay) {
        return;
      }
      translateX =
        panStartTranslateX + (event.clientX - mouseStartX) / currentScale;
      translateY =
        panStartTranslateY + (event.clientY - mouseStartY) / currentScale;
      clampTranslate();
      applyTransform();
    }

    function onMouseUp() {
      if (!isMouseDown) {
        return;
      }
      isMouseDown = false;
      if (currentScale > 1) {
        image.setAttribute("data-zoom", "in");
      } else {
        image.removeAttribute("data-zoom");
      }
    }

    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
    removeDragListeners = () => {
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
    };

    document.body.appendChild(dialog);
    document.documentElement.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);

    requestAnimationFrame(() => overlay?.classList.add("opacity-100"));
    closeButton.focus();
  }

  function close() {
    if (!overlay) {
      return;
    }
    const el = overlay;
    overlay = null;
    el.classList.add("pointer-events-none");

    document.removeEventListener("keydown", onKeyDown);
    removeDragListeners?.();
    removeDragListeners = null;
    document.documentElement.style.overflow = "";
    lastFocused?.focus();
    lastFocused = null;

    if (prefersReducedMotion()) {
      el.remove();
      return;
    }
    const remove = () => {
      el.remove();
    };
    el.addEventListener("transitionend", remove, { once: true });
    setTimeout(remove, 250); // fallback in case transitionend never fires
    el.classList.remove("opacity-100");
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      close();
    } else if (event.key === "Tab") {
      trapFocus(event);
    }
  }

  // Keep keyboard focus inside the open dialog.
  function trapFocus(event: KeyboardEvent) {
    if (!overlay) {
      return;
    }
    const focusables = overlay.querySelectorAll<HTMLElement>(
      'a[href], button, [tabindex]:not([tabindex="-1"])'
    );
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (!first || !last) {
      return;
    }
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function triggerFromEvent(event: Event) {
    const image =
      event.target instanceof Element ? event.target.closest("img") : null;
    if (!image || !article.contains(image) || image.closest("a")) {
      return null;
    }
    return image;
  }

  function activate(image: HTMLImageElement) {
    open(image.currentSrc || image.src, image.alt, image);
  }

  article.addEventListener("click", event => {
    const image = triggerFromEvent(event);
    if (!image) {
      return;
    }
    event.preventDefault();
    activate(image);
  });

  article.addEventListener("keydown", event => {
    if (
      event.key !== "Enter" &&
      event.key !== " " &&
      event.key !== "Spacebar"
    ) {
      return;
    }
    const image = triggerFromEvent(event);
    if (!image) {
      return;
    }
    event.preventDefault();
    activate(image);
  });

  return close;
}

let cleanup: (() => void) | undefined;

function initPostPage() {
  cleanup?.();
  cleanup = undefined;

  // Astro runs this module once, then this reruns on every navigation: do nothing off a post page.
  const article = document.getElementById("article");
  if (!article) {
    return;
  }

  createProgressBar();
  const stopScrollProgress = updateScrollProgress();
  addHeadingLinks();
  attachCopyButtons();
  const closeLightbox = initLightbox(article);

  cleanup = () => {
    stopScrollProgress();
    closeLightbox();
  };
}

// Not astro:page-load, which waits for every image on a first visit.
initPostPage();
document.addEventListener("astro:before-swap", () => {
  cleanup?.();
});
document.addEventListener("astro:after-swap", initPostPage);
