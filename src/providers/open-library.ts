import { type Result, err, ok } from "neverthrow";
import type {
  BookFetchError,
  BookResult,
  SearchOptions,
  SearchQuery,
} from "../types.js";
import { DEFAULT_OPTIONS } from "../types.js";
import type { OLISBNResponse, OLSearchDoc, OLSearchResponse } from "./types.js";

const OL_SEARCH_URL = "https://openlibrary.org/search.json";
const OL_ISBN_URL = "https://openlibrary.org/isbn";
const OL_COVER_URL = "https://covers.openlibrary.org/b/id";

const buildCoverUrls = (coverId: number | undefined) => {
  if (coverId === undefined) return {};
  return {
    small: `${OL_COVER_URL}/${coverId}-S.jpg`,
    medium: `${OL_COVER_URL}/${coverId}-M.jpg`,
    large: `${OL_COVER_URL}/${coverId}-L.jpg`,
  };
};

const extractIsbn13 = (isbns: string[] | undefined): string | undefined =>
  isbns?.find((isbn) => isbn.length === 13);

const extractIsbn10 = (isbns: string[] | undefined): string | undefined =>
  isbns?.find((isbn) => isbn.length === 10);

const normalizeSearchDoc = (doc: OLSearchDoc): BookResult => ({
  provider: "open-library",
  title: doc.title ?? "Unknown Title",
  subtitle: doc.subtitle,
  authors: doc.author_name ?? [],
  publishedDate: doc.first_publish_year?.toString(),
  publishers: doc.publisher ?? [],
  isbn13: extractIsbn13(doc.isbn),
  isbn10: extractIsbn10(doc.isbn),
  pageCount: doc.number_of_pages_median,
  language: doc.language?.[0],
  subjects: doc.subject?.slice(0, 20) ?? [],
  description: undefined,
  covers: buildCoverUrls(doc.cover_i),
  score: 0,
  providerKey: doc.key ?? "",
});

const extractDescription = (
  desc: string | { value?: string } | undefined,
): string | undefined => {
  if (desc === undefined) return undefined;
  if (typeof desc === "string") return desc;
  return desc.value;
};

const normalizeIsbnResponse = (data: OLISBNResponse): BookResult => ({
  provider: "open-library",
  title: data.title ?? "Unknown Title",
  subtitle: data.subtitle,
  authors:
    data.authors
      ?.map((a) => a.name)
      .filter((n): n is string => n !== undefined) ?? [],
  publishedDate: data.publish_date,
  publishers: data.publishers ?? [],
  isbn13: data.isbn_13?.[0],
  isbn10: data.isbn_10?.[0],
  pageCount: data.number_of_pages,
  language: undefined,
  subjects:
    data.subjects
      ?.map((s) => s.name)
      .filter((n): n is string => n !== undefined) ?? [],
  description: extractDescription(data.description),
  covers: data.covers?.[0] !== undefined ? buildCoverUrls(data.covers[0]) : {},
  score: 0,
  providerKey: data.key ?? "",
});

const fetchWithTimeout = (
  url: string,
  options: { timeout: number; userAgent: string },
): Promise<Response> =>
  fetch(url, {
    headers: { "User-Agent": options.userAgent },
    signal: AbortSignal.timeout(options.timeout),
  });

const fetchByIsbn = async (
  isbn: string,
  opts: { timeout: number; userAgent: string },
): Promise<Result<BookResult[], BookFetchError>> => {
  try {
    const url = `${OL_ISBN_URL}/${isbn}.json`;
    const response = await fetchWithTimeout(url, opts);

    if (!response.ok) {
      return err({
        type: "NETWORK_ERROR",
        provider: "open-library",
        message: `ISBN lookup failed with status ${response.status}`,
      });
    }

    const data = (await response.json()) as OLISBNResponse;
    return ok([normalizeIsbnResponse(data)]);
  } catch (error) {
    return err({
      type: "NETWORK_ERROR",
      provider: "open-library",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
};

const fetchBySearch = async (
  query: SearchQuery,
  opts: { timeout: number; userAgent: string; maxResults: number },
): Promise<Result<BookResult[], BookFetchError>> => {
  try {
    const params = new URLSearchParams();
    if (query.title) params.set("title", query.title);
    if (query.author) params.set("author", query.author);
    if (query.isbn) params.set("isbn", query.isbn);
    params.set("limit", opts.maxResults.toString());

    const url = `${OL_SEARCH_URL}?${params.toString()}`;
    const response = await fetchWithTimeout(url, opts);

    if (!response.ok) {
      return err({
        type: "NETWORK_ERROR",
        provider: "open-library",
        message: `Search failed with status ${response.status}`,
      });
    }

    const data = (await response.json()) as OLSearchResponse;

    if (!data.docs) {
      return ok([]);
    }

    return ok(data.docs.map(normalizeSearchDoc));
  } catch (error) {
    if (error instanceof SyntaxError) {
      return err({
        type: "PARSE_ERROR",
        provider: "open-library",
        message: "Failed to parse response JSON",
      });
    }
    return err({
      type: "NETWORK_ERROR",
      provider: "open-library",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
};

export const fetchOpenLibrary = async (
  query: SearchQuery,
  options?: SearchOptions,
): Promise<Result<BookResult[], BookFetchError>> => {
  const opts = {
    timeout: options?.timeout ?? DEFAULT_OPTIONS.timeout,
    userAgent: options?.userAgent ?? DEFAULT_OPTIONS.userAgent,
    maxResults: options?.maxResults ?? DEFAULT_OPTIONS.maxResults,
  };

  // If ISBN is provided, try direct ISBN lookup first
  if (query.isbn) {
    const isbnResult = await fetchByIsbn(query.isbn, opts);
    if (isbnResult.isOk() && isbnResult.value.length > 0) {
      return isbnResult;
    }
    // Fall through to search if ISBN lookup fails
  }

  return fetchBySearch(query, opts);
};
