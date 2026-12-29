import { defineCollection } from "astro:content";
import { titles } from "@speicherstadt/docs";
import { docsLoader, pageSchema } from "@speicherstadt/docs/content";
import { nav } from "./nav.ts";
import { LANGUAGES } from "./site.ts";

// docs/*.md and the German pages in docs/de/ only: docs/solid-2.0/ (the copy for the agents, docs/entwicklung.md) is not part of the website, and neither
// is docs/plan.md, the project plan (src/pages/plan.html.ts sends its old address to GitHub)
export const collections = {
  docs: defineCollection({
    loader: docsLoader({
      titles: titles(nav, Object.keys(LANGUAGES)),
      pattern: ["*.md", "de/*.md", "!plan.md"],
    }),
    schema: pageSchema,
  }),
};
