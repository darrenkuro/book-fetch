import { describe, it, expect, vi, beforeEach } from 'vitest';
import { searchBooks, searchOpenLibrary, searchGoogleBooks } from '../search.js';

const mockFetch = vi.fn();
global.fetch = mockFetch;

beforeEach(() => {
  mockFetch.mockReset();
});

const makeOLResponse = () => ({
  numFound: 1,
  docs: [
    {
      key: '/works/OL123',
      title: 'The Great Gatsby',
      author_name: ['F. Scott Fitzgerald'],
      first_publish_year: 1925,
      publisher: ['Scribner'],
      isbn: ['9780743273565'],
      number_of_pages_median: 180,
      language: ['eng'],
      subject: ['Fiction'],
      cover_i: 8091016,
    },
  ],
});

const makeGBResponse = () => ({
  totalItems: 1,
  items: [
    {
      id: 'gb-123',
      volumeInfo: {
        title: 'The Great Gatsby',
        authors: ['F. Scott Fitzgerald'],
        publisher: 'Scribner',
        publishedDate: '2004',
        industryIdentifiers: [
          { type: 'ISBN_13', identifier: '9780743273565' },
        ],
        pageCount: 180,
        categories: ['Fiction'],
        language: 'en',
      },
    },
  ],
});

describe('searchBooks', () => {
  it('returns INVALID_QUERY when no fields provided', async () => {
    const result = await searchBooks({});

    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.type).toBe('INVALID_QUERY');
    }
  });

  it('combines results from both providers', async () => {
    // First call: OL search (no ISBN, so it goes to search)
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeOLResponse(),
    });
    // Second call: Google Books
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGBResponse(),
    });

    const result = await searchBooks({ title: 'The Great Gatsby' });

    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      // Both return same ISBN, so should be deduplicated to 1
      expect(result.value.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('returns ALL_PROVIDERS_FAILED when both fail', async () => {
    mockFetch.mockRejectedValue(new Error('Network down'));

    const result = await searchBooks({ title: 'Test' });

    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.type).toBe('ALL_PROVIDERS_FAILED');
      if (result.error.type === 'ALL_PROVIDERS_FAILED') {
        expect(result.error.errors).toHaveLength(2);
      }
    }
  });

  it('succeeds if at least one provider returns results', async () => {
    // OL fails
    mockFetch.mockRejectedValueOnce(new Error('OL down'));
    // GB succeeds
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGBResponse(),
    });

    const result = await searchBooks({ title: 'The Great Gatsby' });

    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      expect(result.value.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('respects maxResults option', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeOLResponse(),
    });
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGBResponse(),
    });

    const result = await searchBooks(
      { title: 'The Great Gatsby' },
      { maxResults: 1 },
    );

    expect(result.isOk()).toBe(true);
    if (result.isOk()) {
      expect(result.value.length).toBeLessThanOrEqual(1);
    }
  });
});

describe('searchOpenLibrary', () => {
  it('returns INVALID_QUERY when no fields provided', async () => {
    const result = await searchOpenLibrary({});
    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.type).toBe('INVALID_QUERY');
    }
  });

  it('calls Open Library and returns results', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeOLResponse(),
    });

    const result = await searchOpenLibrary({ title: 'The Great Gatsby' });
    expect(result.isOk()).toBe(true);
  });
});

describe('searchGoogleBooks', () => {
  it('returns INVALID_QUERY when no fields provided', async () => {
    const result = await searchGoogleBooks({});
    expect(result.isErr()).toBe(true);
    if (result.isErr()) {
      expect(result.error.type).toBe('INVALID_QUERY');
    }
  });

  it('calls Google Books and returns results', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => makeGBResponse(),
    });

    const result = await searchGoogleBooks({ title: 'The Great Gatsby' });
    expect(result.isOk()).toBe(true);
  });
});
