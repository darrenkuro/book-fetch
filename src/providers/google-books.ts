import { type Result, err, ok } from "neverthrow";
import type {
  BookFetchError,
  BookResult,
  SearchOptions,
  SearchQuery,
} from "../types.js";
import { DEFAULT_OPTIONS } from "../types.js";
import type { GBSearchResponse, GBVolume } from "./types.js";

const GB_URL = "https://www.googleapis.com/books/v1/volumes";

const ensureHttps = (url: string): string => url.replace(/^http:/, "https:");

const cleanImageUrl = (url: string | undefined): string | undefined => {
  if (!url) return undefined;
  return ensureHttps(url).replace(/&edge=curl/g, "");
};

const extractIsbn = (
  identifiers: GBVolume["volumeInfo"] extends infer V
    ? V extends {
        industryIdentifiers?: Array<{ type?: string; identifier?: string }>;
      }
      ? V["industryIdentifiers"]
      : never
    : never,
  type: string,
): string | undefined =>
  identifiers?.find((id) => id.type === type)?.identifier;

const normalizeVolume = (volume: GBVolume): BookResult => {
  const info = volume.volumeInfo;
  const identifiers = info?.industryIdentifiers;

  return {
    provider: "google-books",
    title: info?.title ?? "Unknown Title",
    subtitle: info?.subtitle,
    authors: info?.authors ?? [],
    publishedDate: info?.publishedDate,
    publishers: info?.publisher ? [info.publisher] : [],
    isbn13: extractIsbn(identifiers, "ISBN_13"),
    isbn10: extractIsbn(identifiers, "ISBN_10"),
    pageCount: info?.pageCount,
    language: info?.language,
    subjects: info?.categories ?? [],
    description: info?.description,
    covers: {
      small: cleanImageUrl(info?.imageLinks?.smallThumbnail),
      medium: cleanImageUrl(
        info?.imageLinks?.thumbnail ?? info?.imageLinks?.small,
      ),
      large: cleanImageUrl(info?.imageLinks?.medium ?? info?.imageLinks?.large),
    },
    score: 0,
    providerKey: volume.id ?? "",
  };
};

const buildQuery = (query: SearchQuery): string => {
  const parts: string[] = [];
  if (query.title) parts.push(`intitle:${query.title}`);
  if (query.author) parts.push(`inauthor:${query.author}`);
  if (query.isbn) parts.push(`isbn:${query.isbn}`);
  return parts.join("+");
};

export const fetchGoogleBooks = async (
  query: SearchQuery,
  options?: SearchOptions,
): Promise<Result<BookResult[], BookFetchError>> => {
  const timeout = options?.timeout ?? DEFAULT_OPTIONS.timeout;
  const userAgent = options?.userAgent ?? DEFAULT_OPTIONS.userAgent;
  const maxResults = options?.maxResults ?? DEFAULT_OPTIONS.maxResults;
  const apiKey = options?.googleApiKey ?? DEFAULT_OPTIONS.googleApiKey;

  try {
    const q = buildQuery(query);
    const params = new URLSearchParams({
      q,
      maxResults: maxResults.toString(),
    });
    if (apiKey) {
      params.set("key", apiKey);
    }

    const url = `${GB_URL}?${params.toString()}`;
    const response = await fetch(url, {
      headers: { "User-Agent": userAgent },
      signal: AbortSignal.timeout(timeout),
    });

    if (!response.ok) {
      return err({
        type: "NETWORK_ERROR",
        provider: "google-books",
        message: `Search failed with status ${response.status}`,
      });
    }

    const data = (await response.json()) as GBSearchResponse;

    if (!data.items || data.items.length === 0) {
      return ok([]);
    }

    return ok(data.items.map(normalizeVolume));
  } catch (error) {
    if (error instanceof SyntaxError) {
      return err({
        type: "PARSE_ERROR",
        provider: "google-books",
        message: "Failed to parse response JSON",
      });
    }
    return err({
      type: "NETWORK_ERROR",
      provider: "google-books",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
};
