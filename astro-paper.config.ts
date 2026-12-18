import { defineAstroPaperConfig } from "./src/types/config";

export default defineAstroPaperConfig({
  site: {
    url: "https://grahamlangford.com/",
    title: "Still in the Loop",
    description: "What's left for the engineer when AI agents write the code",
    author: "Graham Langford",
    profile: "https://grahamlangford.com/about/",
    ogImage: "default-og.jpg",
    lang: "en",
    timezone: "America/Chicago",
    dir: "ltr",
  },
  posts: {
    perPage: 4,
    perIndex: 4,
  },
  features: {
    lightAndDarkMode: true,
    dynamicOgImage: true,
    showArchives: false,
    showBackButton: false,
    editPost: {
      enabled: true,
      url: "https://github.com/grahamlangford/grahamlangford.com/edit/main/",
    },
    search: "pagefind",
    toc: true,
  },
  socials: [
    {
      name: "github",
      url: "https://github.com/grahamlangford",
      linkTitle: "Graham Langford on GitHub",
    },
    {
      name: "linkedin",
      url: "https://www.linkedin.com/in/graham-langford/",
      linkTitle: "Graham Langford on LinkedIn",
    },
  ],
  shareLinks: [
    {
      name: "linkedin",
      url: "https://www.linkedin.com/sharing/share-offsite/?url=",
      linkTitle: "Share this post on LinkedIn",
    },
    { name: "mail", url: "mailto:?subject=See%20this%20post&body=" },
  ],
});