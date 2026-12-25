import { request, type RequestOptions } from "./request";

export interface RedResourceSummary {
  slug: string;
  title: string;
  summary: string;
  category: string;
  /** YYYY-MM-DD */
  publishedOn: string;
}

export interface RedResourceDetail extends RedResourceSummary {
  sections: Array<{ heading: string; paragraphs: string[] }>;
  sources: Array<{ name: string; url: string }>;
}

export const redResourcesApi = {
  list: (options?: RequestOptions) =>
    request.get<{ items: RedResourceSummary[] }>("/services/red-resources", undefined, { suppressErrorMessage: true, ...options }),
  detail: (slug: string, options?: RequestOptions) =>
    request.get<RedResourceDetail>(`/services/red-resources/${encodeURIComponent(slug)}`, undefined, { suppressErrorMessage: true, ...options }),
};
