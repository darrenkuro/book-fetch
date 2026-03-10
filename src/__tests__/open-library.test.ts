import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchOpenLibrary } from "../providers/open-library.js";
import type { OLISBNResponse, OLSearchResponse } from "../providers/types.js";

const mockFetch = vi.fn();
global.fetch = mockFetch;

const makeSearchResponse = (
  overrides: Partial<OLSearchResponse> = {},
): OLSearchResponse => ({
  numFound: 1,
  start: 0,
  docs: [
    {
      key: "/works/OL123",
      title: "The Great Gatsby",
      author_name: ["F. Scott Fitzgerald"],
      first_publish_year: 1925,
      publisher: ["Scribner"],
      isbn: ["9780743273565", "0743273567"],
      number_of_pages_median: 180,
      language: ["eng"],
      subject: ["Fiction", "Classic"],
      cover_i: 8091016,
    },
  ],
  ...overrides,
});

const makeIsbnResponse = (
  overrides: Partial<OLISBNResponse> = {},
): OLISBNResponse => ({
  title: "The Great Gatsby",
  authors: [{ key: "/authors/OL123", name: "F. Scott Fitzgerald" }],
  publish_date: "2004",
  publishers: ["Scribner"],
  number_of_pages: 180,
  isbn_13: ["9780743273565"],
  isbn_10: ["0743273567"],
  subjects: [{ name: "Fiction" }],
  covers: [8091016],
  key: "/books/OL456",
  ...overrides,
});

beforeEach(() => {
  mockFetch.mockReset();
});

describe("fetchOpenLibrary", () => {
  it("fetches search results and normalizes them", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeSearchResponse(),
    });

    const result = await fetchOpenLibrary({ title: "The Great Gatsby" });

    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      expect(result.value).toHaveLength(1);
      expect(result.value[0]?.title).toBe("The Great Gatsby");
      expect(result.value[0]?.authors).toEqual(["F. Scott Fitzgerald"]);
      expect(result.value[0]?.isbn13).toBe("9780743273565");
      expect(result.value[0]?.isbn10).toBe("0743273567");
      expect(result.value[0]?.provider).toBe("open-library");
      expect(result.value[0]?.covers.medium).toContain("8091016-M.jpg");
    }
  });

  it("uses ISBN endpoint when isbn is provided", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeIsbnResponse(),
    });

    const result = await fetchOpenLibrary({ isbn: "9780743273565" });

    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      expect(result.value).toHaveLength(1);
      expect(result.value[0]?.title).toBe("The Great Gatsby");
    }

    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining("/isbn/9780743273565.json"),
      expect.any(Object),
    );
  });

  it("falls back to search when ISBN lookup fails", async () => {
    mockFetch
      .mockResolvedValueOnce({ ok: false, status: 404 })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => makeSearchResponse(),
      });

    const result = await fetchOpenLibrary({
      isbn: "9780743273565",
      title: "Gatsby",
    });

    expect(result.isOk()).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("returns NETWORK_ERROR on fetch failure", async () => {
    mockFetch.mockRejectedValueOnce(new Error("Network timeout"));

    const result = await fetchOpenLibrary({ title: "Test" });

    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.type).toBe("NETWORK_ERROR");
      expect(result.error).toHaveProperty("provider", "open-library");
    }
  });

  it("returns PARSE_ERROR on invalid JSON", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => {
        throw new SyntaxError("Unexpected token");
      },
    });

    const result = await fetchOpenLibrary({ title: "Test" });

    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.type).toBe("PARSE_ERROR");
    }
  });

  it("returns empty array when no docs found", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ numFound: 0, docs: [] }),
    });

    const result = await fetchOpenLibrary({ title: "nonexistent" });

    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      expect(result.value).toHaveLength(0);
    }
  });

  it("handles description as string or object", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () =>
        makeIsbnResponse({ description: { value: "A classic novel." } }),
    });

    const result = await fetchOpenLibrary({ isbn: "9780743273565" });

    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      expect(result.value[0]?.description).toBe("A classic novel.");
    }
  });
});
