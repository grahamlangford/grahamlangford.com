import type { APIRoute, InferGetStaticPropsType } from "astro";
import { getCollection } from "astro:content";
import { getPostSlug, getPostSlugPath } from "@/utils/getPostPaths";
import { postFilter } from "@/utils/postFilter";
import { getPostDates } from "@/utils/getPostDates";
import { useTranslations } from "@/i18n";
import { postCard, renderCard } from "@/utils/socialCard";
import config from "@/config";

export async function getStaticPaths() {
  if (!config.features.dynamicOgImage) {
    return [];
  }

  const posts = await getCollection("posts").then(p =>
    p.filter(post => postFilter(post) && !post.data.ogImage)
  );

  return posts.map(post => ({
    params: { slug: getPostSlug(post.id, post.filePath) },
    props: { ...post, slugPath: getPostSlugPath(post.id, post.filePath) },
  }));
}

type Props = InferGetStaticPropsType<typeof getStaticPaths>;

export const GET: APIRoute<Props> = async ({ props, url }) => {
  if (!config.features.dynamicOgImage) {
    return new Response(null, { status: 404, statusText: "Not found" });
  }

  const { title, tags } = props.data;
  const { published, updated } = getPostDates(props.data);
  const t = useTranslations(config.site.lang);

  return renderCard(
    postCard({
      title,
      slug: props.slugPath,
      tags,
      author: props.data.author,
      date: updated ? `${t.post.updatedAt} ${updated.date}` : published.date,
    }),
    url
  );
};
