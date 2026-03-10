import { type Result, err, ok } from "neverthrow";
import type {
  WdEntitiesResponse,
  WdRestEntity,
  WdRestStatement,
  WdSearchResponse,
  WikiClaim,
  WikiDescription,
  WikiEntity,
  WikiError,
  WikiOptions,
  WikiSearchResult,
} from "./types.js";

const REST_BASE = "https://www.wikidata.org/w/rest.php/wikibase/v1";
const API_BASE = "https://www.wikidata.org/w/api.php";

const DEFAULT_OPTIONS: Required<WikiOptions> = {
  language: "en",
  timeout: 15000,
  userAgent: "meta-fetch/0.1.0",
};

const resolveOptions = (options?: WikiOptions): Required<WikiOptions> => ({
  ...DEFAULT_OPTIONS,
  ...options,
});

const fetchJson = async <T>(
  url: string,
  opts: Required<WikiOptions>,
): Promise<Result<T, WikiError>> => {
  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent": opts.userAgent,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(opts.timeout),
    });

    if (response.status === 404) {
      return err({ type: "NOT_FOUND", id: url });
    }

    if (!response.ok) {
      return err({
        type: "NETWORK_ERROR",
        message: `HTTP ${response.status}: ${response.statusText}`,
      });
    }

    const data = (await response.json()) as T;
    return ok(data);
  } catch (error) {
    if (error instanceof SyntaxError) {
      return err({ type: "PARSE_ERROR", message: "Invalid JSON response" });
    }
    return err({
      type: "NETWORK_ERROR",
      message: error instanceof Error ? error.message : "Unknown error",
    });
  }
};

// --- Value parsing ---

const parseTimeValue = (content: unknown): string => {
  if (typeof content !== "object" || content === null) return String(content);
  const time = content as {
    time?: string;
    precision?: number;
  };
  if (!time.time) return String(content);

  // Strip leading + and trailing T00:00:00Z
  const raw = time.time.replace(/^\+/, "").replace(/T.*$/, "");
  const precision = time.precision ?? 11;

  if (precision <= 9) return raw.slice(0, 4); // year
  if (precision === 10) return raw.slice(0, 7); // year-month
  return raw; // full date
};

const parseQuantityValue = (content: unknown): string => {
  if (typeof content !== "object" || content === null) return String(content);
  const qty = content as { amount?: string; unit?: string };
  const amount = qty.amount?.replace(/^\+/, "") ?? "?";
  if (qty.unit && qty.unit !== "1") {
    // Unit is a Wikidata URL like http://www.wikidata.org/entity/Q4917
    const unitId = qty.unit.split("/").pop();
    return `${amount} (${unitId})`;
  }
  return amount;
};

const parseCoordinateValue = (content: unknown): string => {
  if (typeof content !== "object" || content === null) return String(content);
  const coord = content as { latitude?: number; longitude?: number };
  return `${coord.latitude ?? "?"}, ${coord.longitude ?? "?"}`;
};

const parseMonolingualText = (content: unknown): string => {
  if (typeof content !== "object" || content === null) return String(content);
  const text = content as { text?: string; language?: string };
  return text.text ?? String(content);
};

const parseStatementValue = (
  datatype: string,
  value: { type: string; content: unknown },
): { display: string; itemId?: string } => {
  if (value.type === "novalue") return { display: "[no value]" };
  if (value.type === "somevalue") return { display: "[unknown]" };

  const content = value.content;

  switch (datatype) {
    case "wikibase-item":
    case "wikibase-property":
      return { display: String(content), itemId: String(content) };
    case "time":
      return { display: parseTimeValue(content) };
    case "quantity":
      return { display: parseQuantityValue(content) };
    case "globe-coordinate":
      return { display: parseCoordinateValue(content) };
    case "monolingualtext":
      return { display: parseMonolingualText(content) };
    case "string":
    case "url":
    case "external-id":
    case "commonsMedia":
      return { display: String(content) };
    default:
      return {
        display:
          typeof content === "string" ? content : JSON.stringify(content),
      };
  }
};

const parseStatements = (
  statements: Record<string, WdRestStatement[]>,
): Record<string, WikiClaim[]> => {
  const claims: Record<string, WikiClaim[]> = {};

  for (const [propId, stmts] of Object.entries(statements)) {
    claims[propId] = stmts.map((stmt) => {
      const datatype = stmt.property.data_type;
      const parsed = parseStatementValue(datatype, stmt.value);
      return {
        property: propId,
        datatype,
        value: parsed.display,
        itemId: parsed.itemId,
        rank: stmt.rank,
      };
    });
  }

  return claims;
};

// --- Public API ---

export const searchEntities = async (
  query: string,
  options?: WikiOptions,
): Promise<Result<WikiSearchResult[], WikiError>> => {
  if (!query.trim()) {
    return err({ type: "INVALID_INPUT", message: "Query cannot be empty" });
  }

  const opts = resolveOptions(options);
  const params = new URLSearchParams({
    action: "wbsearchentities",
    search: query,
    language: opts.language,
    format: "json",
    type: "item",
    limit: "10",
  });

  const result = await fetchJson<WdSearchResponse>(
    `${API_BASE}?${params}`,
    opts,
  );

  return result.map((data) =>
    data.search.map((item) => ({
      id: item.id,
      label: item.label ?? item.id,
      description: item.description ?? "",
      url: `https://www.wikidata.org/wiki/${item.id}`,
    })),
  );
};

export const getEntity = async (
  qid: string,
  options?: WikiOptions,
): Promise<Result<WikiEntity, WikiError>> => {
  if (!/^Q\d+$/.test(qid)) {
    return err({
      type: "INVALID_INPUT",
      message: `Invalid Q-ID: ${qid}`,
    });
  }

  const opts = resolveOptions(options);
  const result = await fetchJson<WdRestEntity>(
    `${REST_BASE}/entities/items/${qid}`,
    opts,
  );

  return result.map((data) => {
    const lang = opts.language;
    const sitelinks: Record<string, string> = {};
    for (const [wiki, link] of Object.entries(data.sitelinks)) {
      sitelinks[wiki] = link.title;
    }

    return {
      id: data.id,
      label: data.labels[lang] ?? data.labels.en ?? data.id,
      description: data.descriptions[lang] ?? data.descriptions.en ?? "",
      aliases: data.aliases[lang] ?? data.aliases.en ?? [],
      claims: parseStatements(data.statements),
      sitelinks,
    };
  });
};

export const resolveLabels = async (
  ids: string[],
  options?: WikiOptions,
): Promise<Result<Record<string, string>, WikiError>> => {
  if (ids.length === 0) return ok({});

  const opts = resolveOptions(options);
  const labels: Record<string, string> = {};

  // wbgetentities supports max 50 IDs per request
  const batches: string[][] = [];
  for (let i = 0; i < ids.length; i += 50) {
    batches.push(ids.slice(i, i + 50));
  }

  for (const batch of batches) {
    const params = new URLSearchParams({
      action: "wbgetentities",
      ids: batch.join("|"),
      props: "labels",
      languages: opts.language,
      format: "json",
    });

    const result = await fetchJson<WdEntitiesResponse>(
      `${API_BASE}?${params}`,
      opts,
    );

    if (result.isErr()) return err(result.error);

    for (const [id, entity] of Object.entries(result.value.entities)) {
      const label = entity.labels?.[opts.language]?.value;
      labels[id] = label ?? id;
    }
  }

  return ok(labels);
};

export const describe = async (
  qid: string,
  options?: WikiOptions,
): Promise<Result<WikiDescription, WikiError>> => {
  const entityResult = await getEntity(qid, options);
  if (entityResult.isErr()) return err(entityResult.error);

  const entity = entityResult.value;

  // Collect all Q-IDs and P-IDs that need label resolution
  const idsToResolve = new Set<string>();

  for (const [propId, claims] of Object.entries(entity.claims)) {
    idsToResolve.add(propId);
    for (const claim of claims) {
      if (claim.itemId) idsToResolve.add(claim.itemId);
    }
  }

  const labelsResult = await resolveLabels([...idsToResolve], options);
  if (labelsResult.isErr()) return err(labelsResult.error);

  const labels = labelsResult.value;

  // Build human-readable claims
  const resolvedClaims: Record<string, string[]> = {};

  for (const [propId, claims] of Object.entries(entity.claims)) {
    const propLabel = labels[propId] ?? propId;
    const values = claims.map((claim) =>
      claim.itemId ? (labels[claim.itemId] ?? claim.value) : claim.value,
    );
    resolvedClaims[propLabel] = values;
  }

  return ok({
    id: entity.id,
    label: entity.label,
    description: entity.description,
    aliases: entity.aliases,
    claims: resolvedClaims,
    sitelinks: entity.sitelinks,
  });
};
