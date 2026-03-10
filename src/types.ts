export type SearchQuery = {
  title?: string;
  author?: string;
  isbn?: string;
};

export type SearchOptions = {
  googleApiKey?: string;
  maxResults?: number;
  timeout?: number;
  userAgent?: string;
};

export type Provider = "open-library" | "google-books";

export type CoverImage = {
  small?: string;
  medium?: string;
  large?: string;
};

export type BookResult = {
  provider: Provider;
  title: string;
  subtitle?: string;
  authors: string[];
  publishedDate?: string;
  publishers: string[];
  isbn13?: string;
  isbn10?: string;
  pageCount?: number;
  language?: string;
  subjects: string[];
  description?: string;
  covers: CoverImage;
  score: number;
  providerKey: string;
};

export type BookFetchError =
  | { type: "INVALID_QUERY"; message: string }
  | { type: "NETWORK_ERROR"; provider: Provider; message: string }
  | { type: "PARSE_ERROR"; provider: Provider; message: string }
  | {
      type: "ALL_PROVIDERS_FAILED";
      errors: Array<{ provider: Provider; message: string }>;
    };

export const DEFAULT_OPTIONS: Required<SearchOptions> = {
  googleApiKey: "",
  maxResults: 10,
  timeout: 10000,
  userAgent: "meta-fetch/0.1.0",
};
