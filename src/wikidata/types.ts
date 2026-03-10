// --- Output types ---

export type WikiSearchResult = {
  id: string;
  label: string;
  description: string;
  url: string;
};

export type WikiClaim = {
  property: string;
  datatype: string;
  value: string;
  itemId?: string;
  rank: "preferred" | "normal" | "deprecated";
};

export type WikiEntity = {
  id: string;
  label: string;
  description: string;
  aliases: string[];
  claims: Record<string, WikiClaim[]>;
  sitelinks: Record<string, string>;
};

export type WikiDescription = {
  id: string;
  label: string;
  description: string;
  aliases: string[];
  claims: Record<string, string[]>;
  sitelinks: Record<string, string>;
};

export type WikiError =
  | { type: "NETWORK_ERROR"; message: string }
  | { type: "NOT_FOUND"; id: string }
  | { type: "PARSE_ERROR"; message: string }
  | { type: "INVALID_INPUT"; message: string };

export type WikiOptions = {
  language?: string;
  timeout?: number;
  userAgent?: string;
};

// --- API response types (internal) ---

export type WdSearchResponse = {
  search: Array<{
    id: string;
    label?: string;
    description?: string;
    url?: string;
  }>;
  success: number;
};

export type WdRestStatement = {
  id: string;
  rank: "preferred" | "normal" | "deprecated";
  property: {
    id: string;
    data_type: string;
  };
  value: {
    type: "value" | "novalue" | "somevalue";
    content: unknown;
  };
  qualifiers: Array<{
    property: { id: string; data_type: string };
    value: { type: string; content: unknown };
  }>;
  references: unknown[];
};

export type WdRestEntity = {
  id: string;
  type: string;
  labels: Record<string, string>;
  descriptions: Record<string, string>;
  aliases: Record<string, string[]>;
  statements: Record<string, WdRestStatement[]>;
  sitelinks: Record<string, { title: string; url: string }>;
};

export type WdEntitiesResponse = {
  entities: Record<
    string,
    {
      id: string;
      type: string;
      labels?: Record<string, { language: string; value: string }>;
    }
  >;
  success: number;
};
