import { fontData, experimental_getFontFileURL } from "astro:assets";
import satori from "satori";
import sharp from "sharp";
import { getFontPathByWeight } from "@/utils/getFontPathByWeight";
import config from "@/config";

// Abyss palette from src/styles/theme.css. Each text color is at least 8:1
// against the background.
const color = {
  background: "#071316",
  foreground: "#e3f1f1",
  muted: "#8fb3b5",
  accent: "#22d3ee",
  accent2: "#facc15",
  border: "#173039",
};

type Node = {
  type: string;
  key: null;
  props: { style: Record<string, unknown>; children?: unknown };
};

const el = (
  type: string,
  style: Record<string, unknown>,
  ...children: unknown[]
): Node => ({
  type,
  key: null,
  props: {
    style: { display: "flex", boxSizing: "border-box", ...style },
    children: children.length === 1 ? children[0] : children,
  },
});

async function loadFont(
  cssVariable: keyof typeof fontData,
  weight: number,
  url: URL
) {
  const path = getFontPathByWeight(fontData[cssVariable], weight, {
    format: "woff",
  });
  if (path === undefined) {
    throw new Error(`Cannot find ${cssVariable} ${weight} woff font.`);
  }
  const response = await fetch(experimental_getFontFileURL(path, url));
  if (!response.ok) {
    throw new Error(`Font fetch failed (${response.status}): ${path}`);
  }
  return response.arrayBuffer();
}

function truncate(text: string, max: number) {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function card(
  path: string,
  middle: Node,
  author: string,
  footerEnd: Node
): Node {
  return el(
    "div",
    {
      width: "100%",
      height: "100%",
      background: color.background,
      fontFamily: "Mona Sans",
      padding: "64px 72px",
      flexDirection: "column",
      justifyContent: "space-between",
      borderTop: `14px solid ${color.accent}`,
    },
    el(
      "div",
      { fontFamily: "Monaspace Neon", fontSize: 26, color: color.accent },
      truncate(path, 56)
    ),
    middle,
    el(
      "div",
      {
        justifyContent: "space-between",
        alignItems: "center",
        fontSize: 28,
        borderTop: `2px solid ${color.border}`,
        paddingTop: 24,
      },
      el("span", { fontWeight: 700, color: color.foreground }, author),
      footerEnd
    )
  );
}

export function siteCard(): Node {
  return card(
    "~/ $ cat README",
    el(
      "div",
      { flexDirection: "column" },
      el(
        "div",
        {
          fontSize: 96,
          fontWeight: 700,
          color: color.foreground,
          lineHeight: 1.02,
          marginBottom: 24,
        },
        config.site.title
      ),
      el(
        "div",
        { fontSize: 34, color: color.muted, maxWidth: 1056, lineHeight: 1.3 },
        config.site.description
      )
    ),
    config.site.author,
    el("span", { color: color.accent2 }, new URL(config.site.url).hostname)
  );
}

export function postCard(post: {
  title: string;
  slug: string;
  tags: string[];
  author: string;
  date: string;
}): Node {
  const titleSize =
    post.title.length <= 60 ? 68 : post.title.length <= 90 ? 60 : 52;

  return card(
    `~/posts/${post.slug}`,
    el(
      "div",
      { flexDirection: "column", gap: 28 },
      el(
        "div",
        {
          fontSize: titleSize,
          fontWeight: 700,
          color: color.foreground,
          lineHeight: 1.1,
          maxWidth: 1040,
          maxHeight: titleSize * 1.1 * 4,
          overflow: "hidden",
        },
        post.title
      ),
      el(
        "div",
        { gap: 12, flexWrap: "wrap" },
        ...post.tags.slice(0, 3).map(tag =>
          el(
            "span",
            {
              color: color.accent2,
              border: `2px solid ${color.accent2}`,
              borderRadius: 999,
              padding: "4px 16px",
              fontSize: 24,
            },
            tag
          )
        )
      )
    ),
    post.author,
    el("span", { color: color.muted }, post.date)
  );
}

let fontsPromise: Promise<[ArrayBuffer, ArrayBuffer, ArrayBuffer]> | undefined;

async function loadFonts(
  url: URL
): Promise<[ArrayBuffer, ArrayBuffer, ArrayBuffer]> {
  try {
    return await Promise.all([
      loadFont("--font-mona-sans", 400, url),
      loadFont("--font-mona-sans", 700, url),
      loadFont("--font-monaspace-neon", 400, url),
    ]);
  } catch (error) {
    // Let the next card retry.
    fontsPromise = undefined;
    throw error;
  }
}

export async function renderCard(node: Node, url: URL): Promise<Response> {
  fontsPromise ??= loadFonts(url);
  const [regular, bold, mono] = await fontsPromise;

  const svg = await satori(node, {
    width: 1200,
    height: 630,
    embedFont: true,
    fonts: [
      { name: "Mona Sans", data: regular, weight: 400, style: "normal" },
      { name: "Mona Sans", data: bold, weight: 700, style: "normal" },
      { name: "Monaspace Neon", data: mono, weight: 400, style: "normal" },
    ],
  });

  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  return new Response(new Uint8Array(png), {
    headers: { "Content-Type": "image/png" },
  });
}
