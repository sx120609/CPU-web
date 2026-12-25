import { z } from "zod";
import articles from "../data/redResources.json";

// Only reviewed, published text is shipped. No runtime requests to the source sites.
const text = z.string().trim().min(1);
const source = z.object({
  name: text,
  url: z.string().url().refine((raw) => {
    try {
      const url = new URL(raw);
      return url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash;
    } catch {
      return false;
    }
  }, "请使用不含凭据和分享参数的 HTTPS 来源链接"),
}).strict();
const article = z.object({
  slug: z.string().max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  title: text.max(80),
  summary: text.max(240),
  category: text.max(24),
  publishedOn: z.string().date(),
  sections: z.array(z.object({ heading: text, paragraphs: z.array(text).nonempty() }).strict()).nonempty(),
  sources: z.array(source).nonempty(),
}).strict();

const published = z.array(article).parse(articles)
  .sort((a, b) => b.publishedOn.localeCompare(a.publishedOn));
const bySlug = new Map(published.map((item) => [item.slug, item]));
if (bySlug.size !== published.length) throw new Error("红色资源文章的 slug 不能重复");

// The service page and SEO registry only need the compact catalogue.
export const redResourceSummaries = published.map(({ slug, title, summary, category, publishedOn }) =>
  ({ slug, title, summary, category, publishedOn }));

export function findRedResource(slug: string) {
  return bySlug.get(slug);
}

const name = "红色资源";
const path = "/services/red-resources";
const index = published.map(({ slug, title, summary, category, sections, sources }) => ({
  slug, title, summary,
  text: [name, title, summary, category, ...sections.flatMap(s => [s.heading, ...s.paragraphs]),
    ...sources.map(s => s.name)].join("\n").toLowerCase(),
}));

// The site search returns ordinary, public service links. Never send the full text or source URLs.
export function searchRedResources(query: string) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.some(term => term.length >= 2)) return [];
  const card = { category: name, icon: "📚", needSso: false, requireLogin: false };
  if (terms.every(term => name.includes(term))) {
    return [{ ...card, id: "red-resources", code: "RED_RESOURCES", name, owner: "校园服务",
      url: path, description: "查看全部红色资源文章" }];
  }
  return index.filter(item => terms.every(term => item.text.includes(term)))
    .slice(0, 3).map(({ slug, title, summary }) => ({
      ...card, id: "red-resources:" + slug, code: "RED_" + slug.replaceAll("-", "_").toUpperCase(),
      name: title, owner: name, url: path + "/" + slug, description: summary,
    }));
}
