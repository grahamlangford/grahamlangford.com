import type { APIRoute } from "astro";
import { renderCard, siteCard } from "@/utils/socialCard";

export const GET: APIRoute = context => renderCard(siteCard(), context.url);
