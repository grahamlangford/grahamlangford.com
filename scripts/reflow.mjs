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
 * themselves, so only hidden or clip boxes count as clipping text.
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
 * @param {import("playwright-core").Page} page
 * @param {string} label
 */
export async function reflowProblems(page, label) {
  const viewport = page.viewportSize();
  /** @param {string} at */
  const withSpacing = async at => {
    const style = await page.addStyleTag({ content: TEXT_SPACING });
    const measurement = await page.evaluate(measure);
    await page.evaluate(tag => {
      tag.parentNode?.removeChild(tag);
    }, style);
    return formatReflow(`${label} ${at}, text spacing`, measurement);
  };

  // Text spacing at the page's own width too: 1.4.12 has no width, and
  // desktop-only UI is hidden at 320px. Sideways scrolling there isn't 1.4.10.
  const problems = (await withSpacing("as loaded")).filter(
    line => !line.includes("scrolls sideways")
  );

  const at = `at ${String(REFLOW_WIDTH)}px`;
  await page.setViewportSize({ width: REFLOW_WIDTH, height: 640 });
  problems.push(
    ...formatReflow(`${label} ${at}`, await page.evaluate(measure)),
    ...(await withSpacing(at))
  );
  if (viewport) await page.setViewportSize(viewport);
  return problems;
}
