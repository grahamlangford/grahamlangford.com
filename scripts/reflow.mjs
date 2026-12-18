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
 * Runs in the page. Code blocks and tables may scroll inside themselves, which
 * 1.4.10 allows; the page itself may not. Text clipped by its own box is lost,
 * except the 1px screen-reader-only kind and deliberate truncation (an
 * ellipsis or line clamp). Only the outermost clipping box is reported.
 * @returns {Measurement}
 */
function measure() {
  const root = document.documentElement;
  /** @type {Element[]} */
  const found = [];
  for (const el of document.body.querySelectorAll("*")) {
    if (!(el instanceof HTMLElement)) continue;
    const style = getComputedStyle(el);
    if (!/hidden|clip/.test(`${style.overflowX} ${style.overflowY}`)) continue;
    if (
      el.scrollWidth <= el.clientWidth + 1 &&
      el.scrollHeight <= el.clientHeight + 1
    ) {
      continue;
    }
    if (el.clientWidth <= 1 || el.clientHeight <= 1) continue;
    if (style.textOverflow === "ellipsis" || style.webkitLineClamp !== "none") {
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
 * Measures the page at REFLOW_WIDTH, then again with WCAG text spacing, and puts the
 * page back as it was.
 * @param {import("playwright-core").Page} page
 * @param {string} label
 */
export async function reflowProblems(page, label) {
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: REFLOW_WIDTH, height: 640 });
  const problems = formatReflow(
    `${label} at ${String(REFLOW_WIDTH)}px`,
    await page.evaluate(measure)
  );

  const spacing = await page.addStyleTag({ content: TEXT_SPACING });
  problems.push(
    ...formatReflow(
      `${label} at ${String(REFLOW_WIDTH)}px, text spacing`,
      await page.evaluate(measure)
    )
  );

  await page.evaluate(style => {
    style.parentNode?.removeChild(style);
  }, spacing);
  if (viewport) await page.setViewportSize(viewport);
  return problems;
}
