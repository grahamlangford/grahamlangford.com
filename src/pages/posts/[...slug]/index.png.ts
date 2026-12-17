import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import { getPostSlug } from "@/utils/getPostPaths";
import { postFilter } from "@/utils/postFilter";
import { resolveTimezone } from "@/utils/resolveTimezone";
import { postCard, renderCard } from "@/utils/socialCard";
import config from "@/config";

dayjs.extend(utc);
dayjs.extend(timezone);

export async function getStaticPaths() {
  if (!config.features.dynamicOgImage) {
    return [];
  }

  const posts = await getCollection("posts").then(p =>
    p.filter(post => postFilter(post) && !post.data.ogImage)
  );

  return posts.map(post => ({
    params: { slug: getPostSlug(post.id, post.filePath) },
    props: { ...post, slug: getPostSlug(post.id, post.filePath) },
  }));
}

export const GET: APIRoute = async ({ props, url }) => {
  if (!config.features.dynamicOgImage) {
    return new Response(null, { status: 404, statusText: "Not found" });
  }

  const { title, tags, pubDatetime, modDatetime } = props.data;
  const isModified = modDatetime && modDatetime > pubDatetime;
  const date = dayjs(isModified ? modDatetime : pubDatetime)
    .tz(resolveTimezone(props.data.timezone ?? config.site.timezone))
    .format("D MMM, YYYY");

  return renderCard(
    postCard({
      title,
      slug: props.slug,
      tags,
      date: isModified ? `Updated ${date}` : date,
    }),
    url
  );
};
