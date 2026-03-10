import { type Result, err, ok } from "neverthrow";
import { fetchGoogleBooks } from "./providers/google-books.js";
import { fetchOpenLibrary } from "./providers/open-library.js";
import { rankAndDeduplicate } from "./scoring.js";
import type {
  BookFetchError,
  BookResult,
  Provider,
  SearchOptions,
  SearchQuery,
} from "./types.js";
import { DEFAULT_OPTIONS } from "./types.js";

const validateQuery = (query: SearchQuery): Result<void, BookFetchError> => {
  if (!query.title && !query.author && !query.isbn) {
    return err({
      type: "INVALID_QUERY",
      message: "At least one of title, author, or isbn must be provided",
    });
  }
  return ok(undefined);
};

export const searchOpenLibrary = async (
  query: SearchQuery,
  options?: SearchOptions,
): Promise<Result<BookResult[], BookFetchError>> => {
  const validation = validateQuery(query);
  if (validation.isErr()) return err(validation.error);

  return fetchOpenLibrary(query, options);
};

export const searchGoogleBooks = async (
  query: SearchQuery,
  options?: SearchOptions,
): Promise<Result<BookResult[], BookFetchError>> => {
  const validation = validateQuery(query);
  if (validation.isErr()) return err(validation.error);

  return fetchGoogleBooks(query, options);
};

export const searchBooks = async (
  query: SearchQuery,
  options?: SearchOptions,
): Promise<Result<BookResult[], BookFetchError>> => {
  const validation = validateQuery(query);
  if (validation.isErr()) return err(validation.error);

  const maxResults = options?.maxResults ?? DEFAULT_OPTIONS.maxResults;

  const providerPromises = [
    fetchOpenLibrary(query, options),
    fetchGoogleBooks(query, options),
  ];

  const settled = await Promise.allSettled(providerPromises);

  const allResults: BookResult[] = [];
  const errors: Array<{ provider: Provider; message: string }> = [];

  const providerNames: Provider[] = ["open-library", "google-books"];

  for (let i = 0; i < settled.length; i++) {
    const result = settled[i]!;
    const provider = providerNames[i]!;

    if (result.status === "rejected") {
      errors.push({ provider, message: String(result.reason) });
      continue;
    }

    const providerResult = result.value;
    if (providerResult.isErr()) {
      const errorObj = providerResult.error;
      errors.push({
        provider,
        message:
          errorObj.type === "ALL_PROVIDERS_FAILED"
            ? "Provider failed"
            : errorObj.message,
      });
      continue;
    }

    allResults.push(...providerResult.value);
  }

  if (allResults.length === 0 && errors.length > 0) {
    return err({
      type: "ALL_PROVIDERS_FAILED",
      errors,
    });
  }

  return ok(rankAndDeduplicate(allResults, query, maxResults));
};
