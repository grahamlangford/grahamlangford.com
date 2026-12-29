// What axe can't see: content that needs sideways scrolling at 320px (WCAG
// 1.4.10, Reflow) or gets clipped once a reader widens text spacing (1.4.12).

const REFLOW_WIDTH = 320;

// WCAG 1.4.12's test values.
const TEXT_SPACING = `* {
  line-height: 1.5 !important;
  letter-spacing: 0.12em !important;
  word-spacing: 0.16em !important;
}
p {
  margin-bottom: 2em !important;
}`;

/** @typedef {{ overflow: number, clipped: string[] }} Measurement */

/**
 * Runs in the page. 1.4.10 lets code blocks and tables scroll inside
 * themselves, so only an axis that hides or clips its overflow counts.
 * @returns {Measurement}
 */
function measure() {
  const root = document.documentElement;
  /** @type {Element[]} */
  const found = [];
  for (const el of [document.body, ...document.body.querySelectorAll("*")]) {
    if (!(el instanceof HTMLElement)) {
      continue;
    }
    const style = getComputedStyle(el);
    // Paint containment clips an axis left visible, like overflow: clip.
    // content-visibility: auto contains paint without showing it in contain.
    const contained =
      /paint|content|strict/.test(style.contain) ||
      style.contentVisibility === "auto";
    /** @param {string} overflow */
    const clips = overflow =>
      /hidden|clip/.test(overflow) || (contained && overflow === "visible");
    // An ellipsis truncates only sideways, a line clamp only downward.
    const clipsX =
      style.textOverflow !== "ellipsis" &&
      clips(style.overflowX) &&
      el.scrollWidth > el.clientWidth + 1;
    const clipsY =
      style.webkitLineClamp === "none" &&
      clips(style.overflowY) &&
      el.scrollHeight > el.clientHeight + 1;
    if (!clipsX && !clipsY) {
      continue;
    }
    if (el.clientWidth <= 1 || el.clientHeight <= 1) {
      continue;
    }
    if (found.some(outer => outer.contains(el)) || !el.innerText.trim()) {
      continue;
    }
    found.push(el);
  }
  const clipped = found.map(el => {
    const id = el.id ? `#${el.id}` : "";
    const classes = [...el.classList].slice(0, 3).map(name => `.${name}`);
    return `${el.tagName.toLowerCase()}${id}${classes.join("")}`;
  });
  return { overflow: root.scrollWidth - root.clientWidth, clipped };
}

/**
 * @param {string} label
 * @param {Measurement} measurement
 */
export function formatReflow(label, { overflow, clipped }) {
  return [
    ...(overflow > 0
      ? [`${label}: scrolls sideways by ${String(overflow)}px (WCAG 1.4.10)`]
      : []),
    ...clipped.map(element => `${label}: clips text in ${element}`),
  ];
}

/**
 * @param {import("playwright-core").Page} page
 * @param {string} label
 */
export async function reflowProblems(page, label) {
  const viewport = page.viewportSize();
  /**
   * @param {string} at
   * @param {boolean} reflow whether sideways scrolling counts (only at 320px)
   */
  const withSpacing = async (at, reflow) => {
    const style = await page.addStyleTag({ content: TEXT_SPACING });
    const measurement = await page.evaluate(measure);
    await page.evaluate(tag => {
      tag.parentNode?.removeChild(tag);
    }, style);
    if (!reflow) {
      measurement.overflow = 0;
    }
    return formatReflow(`${label} ${at}, text spacing`, measurement);
  };

  // Text spacing at the loaded width too: 1.4.12 has no width, and
  // desktop-only UI is hidden at 320px.
  const problems = await withSpacing("as loaded", false);

  const at = `at ${String(REFLOW_WIDTH)}px`;
  await page.setViewportSize({ width: REFLOW_WIDTH, height: 640 });
  problems.push(
    ...formatReflow(`${label} ${at}`, await page.evaluate(measure)),
    ...(await withSpacing(at, true))
  );
  if (viewport) {
    await page.setViewportSize(viewport);
  }
  return problems;
}
