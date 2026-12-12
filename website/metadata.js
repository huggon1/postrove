import { copy, repo, escapeHTML as e } from "./content.js";
import { editionPath } from "./routes.js";

export const siteUrl = "https://huggon1.github.io/postrove/";
export const languages = ["en", "zh-CN"];

export function pageUrl(language, section) {
  return siteUrl + editionPath(language, section);
}

export function pageLinks(language, section) {
  return [
    `<link rel="canonical" href="${pageUrl(language, section)}">`,
    ...languages.map((lang) =>
      `<link rel="alternate" hreflang="${lang}" href="${pageUrl(lang, section)}">`),
    `<link rel="alternate" hreflang="x-default" href="${pageUrl("en", section)}">`,
  ].join("\n    ");
}

export const socialSize = { width: 1280, height: 640 };
export const socialImage = (language) => `media/postrove-${language}.png`;

export function renderHead(language) {
  const url = pageUrl(language);
  const c = copy[language];
  const image = siteUrl + socialImage(language);
  const title = e(c.title);
  const intro = e(c.intro);
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${siteUrl}#website`,
        name: "Postrove",
        url: siteUrl,
        inLanguage: languages,
      },
      {
        "@type": "SoftwareApplication",
        "@id": `${siteUrl}#application`,
        name: "Postrove",
        url,
        description: c.description,
        operatingSystem: ["macOS (Apple silicon)", "Windows (x64)"],
        applicationCategory: "ProductivityApplication",
        downloadUrl: `${repo}/releases/latest`,
        screenshot: `${siteUrl}assets/screenshots/reading-${language}.png`,
        license: `${repo}/blob/main/LICENSE`,
      },
    ],
  };

  return [
    `<title>${title}</title>`,
    `<meta name="description" content="${e(c.description)}">`,
    pageLinks(language),
    `<meta property="og:title" content="${title}">`,
    `<meta property="og:description" content="${intro}">`,
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="Postrove">',
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:locale" content="${language === "en" ? "en_US" : "zh_CN"}">`,
    `<meta property="og:locale:alternate" content="${language === "en" ? "zh_CN" : "en_US"}">`,
    `<meta property="og:image" content="${image}">`,
    `<meta property="og:image:alt" content="${title}">`,
    '<meta property="og:image:type" content="image/png">',
    `<meta property="og:image:width" content="${socialSize.width}">`,
    `<meta property="og:image:height" content="${socialSize.height}">`,
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${title}">`,
    `<meta name="twitter:description" content="${intro}">`,
    `<meta name="twitter:image" content="${image}">`,
    `<meta name="twitter:image:alt" content="${title}">`,
    `<script type="application/ld+json">${JSON.stringify(structuredData).replaceAll("<", "\\u003c")}</script>`,
  ].join("\n    ");
}

export function renderSitemap() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${["", "architecture/"].flatMap((section) => languages.map((language) =>
    `  <url><loc>${pageUrl(language, section)}</loc></url>`)).join("\n")}
</urlset>
`;
}
