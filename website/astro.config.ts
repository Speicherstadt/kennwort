// docs/ as a website at https://kennwort.app/; most of it comes from @speicherstadt/docs (Speicherstadt/bausteine).
// .github/workflows/docs.yml publishes it and adds the demo under /demo/.
import { docsConfig } from "@speicherstadt/docs";
import { defineConfig } from "astro/config";
import { version } from "../package.json";
import { footer } from "./src/footer.ts";
import { movedAnchors } from "./src/moved-anchors.ts";
import { nav } from "./src/nav.ts";
import { DESCRIPTION, LANGUAGES, REPO, SITE, structuredData } from "./src/site.ts";

export default defineConfig(
  docsConfig({
    site: SITE,
    title: "Kennwort",
    description: DESCRIPTION,
    languages: LANGUAGES,
    // The indigo of the website as it was (the app itself is black and white), also on the main button; as text 6.9:1
    // on white, 8.3:1 on the dark background
    accent: { light: "#4051b5", dark: "#94a3f7", button: true },
    version,
    repo: REPO,
    nav,
    movedAnchors,
    footer,
    // CNAME keeps the custom domain on GitHub Pages
    files: ["CNAME", "assets/**"],
    pictures: ["assets/screenshots/*.webp", "assets/screenshots/de/*.webp"],
    previewImage: {
      en: "assets/screenshots/entry-desktop-light.webp",
      de: "assets/screenshots/de/entry-desktop-light.webp",
    },
    structuredData,
    starlight: {
      logo: { src: "../apps/web/public/icons/icon.svg" },
      head: [{ tag: "meta", attrs: { name: "author", content: "Tristan Teufel" } }],
      customCss: ["./src/styles/showcase.css"],
    },
  }),
);
