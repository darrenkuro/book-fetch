import { describe, expect, it } from "vitest";
import { diceSimilarity, rankAndDeduplicate, scoreResult } from "../scoring.js";
import type { BookResult } from "../types.js";

const makeResult = (overrides: Partial<BookResult> = {}): BookResult => ({
  provider: "open-library",
  title: "Test Book",
  authors: ["Test Author"],
  publishers: [],
  subjects: [],
  covers: {},
  score: 0,
  providerKey: "/works/OL1234",
  ...overrides,
});

describe("diceSimilarity", () => {
  it("returns 1 for identical strings", () => {
    expect(diceSimilarity("hello", "hello")).toBe(1);
  });

  it("returns 1 for identical strings with different casing", () => {
    expect(diceSimilarity("Hello", "hello")).toBe(1);
  });

  it("returns 0 for empty strings", () => {
    expect(diceSimilarity("", "hello")).toBe(0);
    expect(diceSimilarity("hello", "")).toBe(0);
    expect(diceSimilarity("", "")).toBe(1); // both empty = identical
  });

  it("handles single character strings", () => {
    expect(diceSimilarity("a", "a")).toBe(1);
    expect(diceSimilarity("a", "b")).toBe(0);
    expect(diceSimilarity("a", "ab")).toBe(0);
  });

  it("returns value between 0 and 1 for similar strings", () => {
    const score = diceSimilarity("night", "nacht");
    expect(score).toBeGreaterThan(0);
    expect(score).toBeLessThan(1);
  });

  it("normalizes whitespace", () => {
    expect(diceSimilarity("the  book", "the book")).toBe(1);
  });

  it("trims whitespace", () => {
    expect(diceSimilarity("  hello  ", "hello")).toBe(1);
  });

  it("returns higher similarity for more similar strings", () => {
    const close = diceSimilarity("The Great Gatsby", "The Great Gatspy");
    const far = diceSimilarity("The Great Gatsby", "War and Peace");
    expect(close).toBeGreaterThan(far);
  });
});

describe("scoreResult", () => {
  it("scores high for exact title match", () => {
    const result = makeResult({ title: "The Great Gatsby" });
    const score = scoreResult(result, { title: "The Great Gatsby" });
    expect(score).toBeGreaterThan(0.9);
  });

  it("scores high for exact ISBN match", () => {
    const result = makeResult({ isbn13: "9780743273565" });
    const score = scoreResult(result, { isbn: "9780743273565" });
    expect(score).toBeGreaterThan(0.9);
  });

  it("handles ISBN with hyphens", () => {
    const result = makeResult({ isbn13: "9780743273565" });
    const score = scoreResult(result, { isbn: "978-0-7432-7356-5" });
    expect(score).toBeGreaterThan(0.9);
  });

  it("redistributes weight when fields are absent", () => {
    const result = makeResult({ title: "The Great Gatsby" });
    const titleOnly = scoreResult(result, { title: "The Great Gatsby" });
    // With only title provided, title weight gets redistributed proportionally
    // so a perfect title match should still be high
    expect(titleOnly).toBeGreaterThan(0.9);
  });

  it("scores low for mismatched title", () => {
    const result = makeResult({ title: "War and Peace" });
    const score = scoreResult(result, { title: "The Great Gatsby" });
    expect(score).toBeLessThan(0.5);
  });

  it("combines title and author scores", () => {
    const result = makeResult({
      title: "The Great Gatsby",
      authors: ["F. Scott Fitzgerald"],
    });
    const score = scoreResult(result, {
      title: "The Great Gatsby",
      author: "F. Scott Fitzgerald",
    });
    expect(score).toBeGreaterThan(0.9);
  });
});

describe("rankAndDeduplicate", () => {
  it("deduplicates by ISBN", () => {
    const results = [
      makeResult({
        title: "The Great Gatsby",
        isbn13: "9780743273565",
        provider: "open-library",
        providerKey: "ol-123",
      }),
      makeResult({
        title: "The Great Gatsby",
        isbn13: "9780743273565",
        provider: "google-books",
        providerKey: "gb-456",
      }),
    ];

    const ranked = rankAndDeduplicate(
      results,
      { title: "The Great Gatsby" },
      10,
    );
    expect(ranked).toHaveLength(1);
  });

  it("deduplicates by title+author similarity", () => {
    const results = [
      makeResult({
        title: "The Great Gatsby",
        authors: ["F. Scott Fitzgerald"],
        provider: "open-library",
        providerKey: "ol-123",
      }),
      makeResult({
        title: "The Great Gatsby",
        authors: ["F. Scott Fitzgerald"],
        provider: "google-books",
        providerKey: "gb-456",
      }),
    ];

    const ranked = rankAndDeduplicate(
      results,
      { title: "The Great Gatsby" },
      10,
    );
    expect(ranked).toHaveLength(1);
  });

  it("merges missing fields from duplicate", () => {
    const results = [
      makeResult({
        title: "The Great Gatsby",
        isbn13: "9780743273565",
        provider: "open-library",
        providerKey: "ol-123",
        description: "A classic novel",
      }),
      makeResult({
        title: "The Great Gatsby",
        isbn13: "9780743273565",
        provider: "google-books",
        providerKey: "gb-456",
        pageCount: 180,
      }),
    ];

    const ranked = rankAndDeduplicate(
      results,
      { title: "The Great Gatsby" },
      10,
    );
    expect(ranked).toHaveLength(1);
    expect(ranked[0]?.description).toBe("A classic novel");
    expect(ranked[0]?.pageCount).toBe(180);
  });

  it("respects maxResults", () => {
    const results = Array.from({ length: 20 }, (_, i) =>
      makeResult({
        title: `Book ${i}`,
        providerKey: `key-${i}`,
      }),
    );

    const ranked = rankAndDeduplicate(results, { title: "Book 0" }, 5);
    expect(ranked).toHaveLength(5);
  });

  it("sorts by score descending", () => {
    const results = [
      makeResult({
        title: "War and Peace",
        providerKey: "key-1",
      }),
      makeResult({
        title: "The Great Gatsby",
        providerKey: "key-2",
      }),
    ];

    const ranked = rankAndDeduplicate(
      results,
      { title: "The Great Gatsby" },
      10,
    );
    expect(ranked[0]?.title).toBe("The Great Gatsby");
  });
});
