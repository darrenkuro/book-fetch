import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchGoogleBooks } from "../providers/google-books.js";
import type { GBSearchResponse } from "../providers/types.js";

const mockFetch = vi.fn();
global.fetch = mockFetch;

const makeGBResponse = (
  overrides: Partial<GBSearchResponse> = {},
): GBSearchResponse => ({
  totalItems: 1,
  items: [
    {
      id: "gb-123",
      volumeInfo: {
        title: "The Great Gatsby",
        subtitle: "A Novel",
        authors: ["F. Scott Fitzgerald"],
        publisher: "Scribner",
        publishedDate: "2004-09-30",
        description: "The story of the mysteriously wealthy Jay Gatsby.",
        industryIdentifiers: [
          { type: "ISBN_13", identifier: "9780743273565" },
          { type: "ISBN_10", identifier: "0743273567" },
        ],
        pageCount: 180,
        categories: ["Fiction"],
        language: "en",
        imageLinks: {
          smallThumbnail: "http://books.google.com/small.jpg",
          thumbnail: "http://books.google.com/thumb.jpg&edge=curl",
        },
      },
    },
  ],
  ...overrides,
});

beforeEach(() => {
  mockFetch.mockReset();
});

describe("fetchGoogleBooks", () => {
  it("fetches and normalizes search results", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGBResponse(),
    });

    const result = await fetchGoogleBooks({ title: "The Great Gatsby" });

    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      expect(result.value).toHaveLength(1);
      const book = result.value[0]!;
      expect(book.title).toBe("The Great Gatsby");
      expect(book.subtitle).toBe("A Novel");
      expect(book.authors).toEqual(["F. Scott Fitzgerald"]);
      expect(book.isbn13).toBe("9780743273565");
      expect(book.isbn10).toBe("0743273567");
      expect(book.provider).toBe("google-books");
      expect(book.providerKey).toBe("gb-123");
      expect(book.publishers).toEqual(["Scribner"]);
    }
  });

  it("converts image URLs to HTTPS and strips edge=curl", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGBResponse(),
    });

    const result = await fetchGoogleBooks({ title: "Test" });

    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      const book = result.value[0]!;
      expect(book.covers.small).toBe("https://books.google.com/small.jpg");
      expect(book.covers.medium).toBe("https://books.google.com/thumb.jpg");
      expect(book.covers.medium).not.toContain("edge=curl");
    }
  });

  it("builds query with intitle, inauthor, isbn modifiers", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGBResponse({ items: [] }),
    });

    await fetchGoogleBooks({
      title: "Gatsby",
      author: "Fitzgerald",
      isbn: "9780743273565",
    });

    const calledUrl = mockFetch.mock.calls[0]?.[0] as string;
    expect(calledUrl).toContain("intitle%3AGatsby");
    expect(calledUrl).toContain("inauthor%3AFitzgerald");
    expect(calledUrl).toContain("isbn%3A9780743273565");
  });

  it("includes API key when provided", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGBResponse({ items: [] }),
    });

    await fetchGoogleBooks({ title: "Test" }, { googleApiKey: "my-key" });

    const calledUrl = mockFetch.mock.calls[0]?.[0] as string;
    expect(calledUrl).toContain("key=my-key");
  });

  it("returns NETWORK_ERROR on fetch failure", async () => {
    mockFetch.mockRejectedValueOnce(new Error("Connection refused"));

    const result = await fetchGoogleBooks({ title: "Test" });

    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.type).toBe("NETWORK_ERROR");
      expect(result.error).toHaveProperty("provider", "google-books");
    }
  });

  it("returns NETWORK_ERROR on non-ok response", async () => {
    mockFetch.mockResolvedValueOnce({ ok: false, status: 429 });

    const result = await fetchGoogleBooks({ title: "Test" });

    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.type).toBe("NETWORK_ERROR");
    }
  });

  it("returns PARSE_ERROR on invalid JSON", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => {
        throw new SyntaxError("Unexpected token");
      },
    });

    const result = await fetchGoogleBooks({ title: "Test" });

    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.type).toBe("PARSE_ERROR");
    }
  });

  it("returns empty array when no items found", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ totalItems: 0 }),
    });

    const result = await fetchGoogleBooks({ title: "nonexistent" });

    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      expect(result.value).toHaveLength(0);
    }
  });

  it("handles volumes with missing volumeInfo gracefully", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        totalItems: 1,
        items: [{ id: "gb-empty" }],
      }),
    });

    const result = await fetchGoogleBooks({ title: "Test" });

    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      expect(result.value).toHaveLength(1);
      expect(result.value[0]?.title).toBe("Unknown Title");
      expect(result.value[0]?.authors).toEqual([]);
    }
  });
});
