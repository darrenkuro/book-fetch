// Book providers
export { searchBooks, searchOpenLibrary, searchGoogleBooks } from "./search.js";

export type {
  SearchQuery,
  SearchOptions,
  Provider,
  CoverImage,
  BookResult,
  BookFetchError,
} from "./types.js";

// Wikidata
export {
  searchEntities,
  getEntity,
  resolveLabels,
  describe,
} from "./wikidata/index.js";

export type {
  WikiSearchResult,
  WikiClaim,
  WikiEntity,
  WikiDescription,
  WikiError,
  WikiOptions,
} from "./wikidata/index.js";
