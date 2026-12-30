const STORAGE_KEY = "fra_saved_clients_v1";
const MAX_SAVED_CLIENTS = 500;

export function normalizeClientName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ").slice(0, 150);
}

/**
 * Adds a client name to the front of the list (most recently used first),
 * de-duplicating case-insensitively while preserving the latest casing.
 */
export function upsertClientName(existing: string[], rawName: string): string[] {
  const name = normalizeClientName(rawName);
  if (name.length < 2) return existing;

  const lower = name.toLowerCase();
  const rest = existing.filter((entry) => entry.toLowerCase() !== lower);
  return [name, ...rest].slice(0, MAX_SAVED_CLIENTS);
}

export function removeClientName(existing: string[], rawName: string): string[] {
  const lower = normalizeClientName(rawName).toLowerCase();
  if (!lower) return existing;
  return existing.filter((entry) => entry.toLowerCase() !== lower);
}

/**
 * Merges local and cloud client lists preserving recency and case-insensitive uniqueness.
 */
export function mergeClientLists(primary: string[], secondary: string[]): string[] {
  const seen = new Set<string>();
  const merged: string[] = [];

  for (const raw of [...primary, ...secondary]) {
    const clean = normalizeClientName(raw);
    if (clean.length < 2) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(clean);
    if (merged.length >= MAX_SAVED_CLIENTS) break;
  }

  return merged;
}

/**
 * Filters saved client names for autocomplete:
 * - Empty query returns the most recent contacts.
 * - Non-empty query ranks prefix matches before substring matches.
 */
export function filterClientSuggestions(
  clients: string[],
  query: string,
  maxResults = 8,
): string[] {
  const q = normalizeClientName(query).toLowerCase();
  if (!q) return clients.slice(0, maxResults);

  const prefixMatches: string[] = [];
  const substringMatches: string[] = [];

  for (const client of clients) {
    const lower = client.toLowerCase();
    if (lower.startsWith(q)) {
      prefixMatches.push(client);
    } else if (lower.includes(q)) {
      substringMatches.push(client);
    }
  }

  return [...prefixMatches, ...substringMatches].slice(0, maxResults);
}

export function readLocalClients(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return mergeClientLists(
      parsed.filter((item): item is string => typeof item === "string"),
      [],
    );
  } catch {
    return [];
  }
}

export function writeLocalClients(clients: string[]): void {
  if (typeof window === "undefined") return;
  try {
    const cleaned = mergeClientLists(clients, []);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(cleaned));
  } catch {
    // Ignore storage quota or privacy-mode errors gracefully
  }
}
