import { defineConfig } from "void/config";

const preview = process.env.CLOUDFLARE_PREVIEW_BUILD === "true";
const name = "Counter Culture";
const sampling = { enabled: true, head_sampling_rate: 0.1 };

export default defineConfig({
  inference: { build: "vp build" },
  worker: {
    compatibility_date: "2026-12-10",
    compatibility_flags: ["nodejs_compat"],
  },
  cloudflare: {
    name: "counter-culture",
    // Only the custom domain has the zone's bot rules.
    routes: preview ? [] : [{ pattern: "counter-culture.cc", custom_domain: true }],
    workers_dev: false,
    preview_urls: false,
    version_metadata: { binding: "VERSION" },
    assets: {
      binding: "ASSETS",
      html_handling: "none",
      not_found_handling: "none",
    },
    exports: { default: { type: "worker", cache: { enabled: true } } },
    observability: { ...sampling, issues: { enabled: true }, logs: sampling, traces: sampling },
  },
  head: {
    title: name,
    titleTemplate: "%s · Counter Culture",
    htmlAttrs: { lang: "en", class: "font-sans" },
    bodyAttrs: { class: "font-sans" },
    meta: [
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "application-name", content: name },
      { name: "apple-mobile-web-app-title", content: name },
      {
        name: "description",
        content:
          "NFL and college football players, teams, games and stat leaders, from published public records.",
      },
    ],
    link: [
      { rel: "icon", href: "/icon.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/apple-icon.png" },
      { rel: "manifest", href: "/manifest.webmanifest" },
    ],
  },
});
