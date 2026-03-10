import type { BookResult, SearchQuery } from "./types.js";

const normalize = (s: string): string =>
  s.toLowerCase().trim().replace(/\s+/g, " ");

const getBigrams = (s: string): string[] => {
  const bigrams: string[] = [];
  for (let i = 0; i < s.length - 1; i++) {
    bigrams.push(s.slice(i, i + 2));
  }
  return bigrams;
};

export const diceSimilarity = (a: string, b: string): number => {
  const na = normalize(a);
  const nb = normalize(b);

  if (na === nb) return 1;
  if (na.length === 0 || nb.length === 0) return 0;
  if (na.length === 1 && nb.length === 1) return na === nb ? 1 : 0;
  if (na.length === 1 || nb.length === 1) {
    // One is single char, other has bigrams — no meaningful bigram overlap
    return 0;
  }

  const bigramsA = getBigrams(na);
  const bigramsB = getBigrams(nb);

  let intersectionCount = 0;
  const bCounts = new Map<string, number>();

  for (const bg of bigramsB) {
    bCounts.set(bg, (bCounts.get(bg) ?? 0) + 1);
  }

  for (const bg of bigramsA) {
    const count = bCounts.get(bg);
    if (count !== undefined && count > 0) {
      intersectionCount++;
      bCounts.set(bg, count - 1);
    }
  }

  return (2 * intersectionCount) / (bigramsA.length + bigramsB.length);
};

const WEIGHTS = {
  title: 0.45,
  author: 0.25,
  isbn: 0.2,
  provider: 0.05,
  date: 0.05,
} as const;

const stripHyphens = (s: string): string => s.replace(/-/g, "");

export const scoreResult = (result: BookResult, query: SearchQuery): number => {
  const components: { weight: number; score: number }[] = [];

  if (query.title) {
    components.push({
      weight: WEIGHTS.title,
      score: diceSimilarity(query.title, result.title),
    });
  }

  if (query.author) {
    components.push({
      weight: WEIGHTS.author,
      score: diceSimilarity(query.author, result.authors.join(" ")),
    });
  }

  if (query.isbn) {
    const normalizedQuery = stripHyphens(query.isbn);
    const matchesIsbn13 = result.isbn13
      ? stripHyphens(result.isbn13) === normalizedQuery
      : false;
    const matchesIsbn10 = result.isbn10
      ? stripHyphens(result.isbn10) === normalizedQuery
      : false;
    components.push({
      weight: WEIGHTS.isbn,
      score: matchesIsbn13 || matchesIsbn10 ? 1.0 : 0.0,
    });
  }

  // Provider boost and date are always present
  components.push({ weight: WEIGHTS.provider, score: 1.0 });
  components.push({ weight: WEIGHTS.date, score: 1.0 });

  // Redistribute weights proportionally to present fields
  const totalWeight = components.reduce((sum, c) => sum + c.weight, 0);
  if (totalWeight === 0) return 0;

  return components.reduce(
    (sum, c) => sum + (c.weight / totalWeight) * c.score,
    0,
  );
};

const mergeResults = (
  primary: BookResult,
  secondary: BookResult,
): BookResult => ({
  ...primary,
  subtitle: primary.subtitle ?? secondary.subtitle,
  publishedDate: primary.publishedDate ?? secondary.publishedDate,
  publishers:
    primary.publishers.length > 0 ? primary.publishers : secondary.publishers,
  isbn13: primary.isbn13 ?? secondary.isbn13,
  isbn10: primary.isbn10 ?? secondary.isbn10,
  pageCount: primary.pageCount ?? secondary.pageCount,
  language: primary.language ?? secondary.language,
  subjects: primary.subjects.length > 0 ? primary.subjects : secondary.subjects,
  description: primary.description ?? secondary.description,
  covers: {
    small: primary.covers.small ?? secondary.covers.small,
    medium: primary.covers.medium ?? secondary.covers.medium,
    large: primary.covers.large ?? secondary.covers.large,
  },
});

export const rankAndDeduplicate = (
  results: BookResult[],
  query: SearchQuery,
  maxResults: number,
): BookResult[] => {
  // Score each result
  const scored = results.map((r) => ({
    ...r,
    score: scoreResult(r, query),
  }));

  // Group by ISBN
  const isbnGroups = new Map<string, BookResult[]>();
  const noIsbn: BookResult[] = [];

  for (const result of scored) {
    const isbn = result.isbn13 ?? result.isbn10;
    if (isbn) {
      const key = stripHyphens(isbn);
      const group = isbnGroups.get(key);
      if (group) {
        group.push(result);
      } else {
        isbnGroups.set(key, [result]);
      }
    } else {
      noIsbn.push(result);
    }
  }

  // Merge ISBN groups
  const merged: BookResult[] = [];
  for (const group of isbnGroups.values()) {
    const sorted = group.sort((a, b) => b.score - a.score);
    const primary = sorted[0]!;
    const result = sorted
      .slice(1)
      .reduce((acc, r) => mergeResults(acc, r), primary);
    merged.push(result);
  }

  // Deduplicate no-ISBN results by title+author similarity
  const deduped: BookResult[] = [];
  for (const result of noIsbn) {
    const isDuplicate = [...merged, ...deduped].some((existing) => {
      const titleSim = diceSimilarity(result.title, existing.title);
      const authorSim = diceSimilarity(
        result.authors.join(" "),
        existing.authors.join(" "),
      );
      // Combined similarity > 0.85 means duplicate
      return titleSim > 0.85 && authorSim > 0.85;
    });

    if (isDuplicate) {
      // Find the best match and merge
      const allExisting = [...merged, ...deduped];
      let bestIdx = -1;
      let bestSim = 0;
      for (let i = 0; i < allExisting.length; i++) {
        const existing = allExisting[i]!;
        const sim = diceSimilarity(result.title, existing.title);
        if (sim > bestSim) {
          bestSim = sim;
          bestIdx = i;
        }
      }
      if (bestIdx >= 0 && bestIdx < merged.length) {
        merged[bestIdx] = mergeResults(merged[bestIdx]!, result);
      } else if (bestIdx >= merged.length) {
        const dedupedIdx = bestIdx - merged.length;
        deduped[dedupedIdx] = mergeResults(deduped[dedupedIdx]!, result);
      }
    } else {
      deduped.push(result);
    }
  }

  return [...merged, ...deduped]
    .sort((a, b) => b.score - a.score)
    .slice(0, maxResults);
};
