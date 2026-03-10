// Open Library Search API response types
export type OLSearchDoc = {
  key?: string;
  title?: string;
  subtitle?: string;
  author_name?: string[];
  first_publish_year?: number;
  publisher?: string[];
  isbn?: string[];
  number_of_pages_median?: number;
  language?: string[];
  subject?: string[];
  cover_i?: number;
  edition_count?: number;
};

export type OLSearchResponse = {
  numFound?: number;
  start?: number;
  docs?: OLSearchDoc[];
};

// Open Library ISBN API response types
export type OLISBNAuthor = {
  key?: string;
  name?: string;
};

export type OLISBNSubject = {
  name?: string;
};

export type OLISBNResponse = {
  title?: string;
  subtitle?: string;
  authors?: OLISBNAuthor[];
  publish_date?: string;
  publishers?: string[];
  number_of_pages?: number;
  isbn_13?: string[];
  isbn_10?: string[];
  subjects?: OLISBNSubject[];
  covers?: number[];
  key?: string;
  description?: string | { value?: string };
};

// Google Books API response types
export type GBIndustryIdentifier = {
  type?: string;
  identifier?: string;
};

export type GBImageLinks = {
  smallThumbnail?: string;
  thumbnail?: string;
  small?: string;
  medium?: string;
  large?: string;
};

export type GBVolumeInfo = {
  title?: string;
  subtitle?: string;
  authors?: string[];
  publisher?: string;
  publishedDate?: string;
  description?: string;
  industryIdentifiers?: GBIndustryIdentifier[];
  pageCount?: number;
  categories?: string[];
  language?: string;
  imageLinks?: GBImageLinks;
};

export type GBVolume = {
  id?: string;
  volumeInfo?: GBVolumeInfo;
};

export type GBSearchResponse = {
  totalItems?: number;
  items?: GBVolume[];
};
