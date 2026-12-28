import { defineCollection } from "astro:content";
import { titles } from "@speicherstadt/docs";
import { docsLoader, pageSchema } from "@speicherstadt/docs/content";
import { nav } from "./nav.ts";
import { LANGUAGES } from "./site.ts";

// docs/*.md only: docs/solid-2.0/ (the copy for the agents, docs/entwicklung.md) is not part of the website
export const collections = {
  docs: defineCollection({
    loader: docsLoader({ titles: titles(nav, Object.keys(LANGUAGES)), pattern: ["*.md"] }),
    schema: pageSchema,
  }),
};
