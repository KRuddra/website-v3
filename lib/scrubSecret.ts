/** Every spelling of the secret that could appear in text: raw, percent-encoded, and form-encoded. */
function spellings(secret: string): string[] {
  const forms = [secret, encodeURIComponent(secret), new URLSearchParams({ k: secret }).toString().slice(2)];
  // Longest first, so a form that contains another is replaced whole.
  return [...new Set(forms)].filter((form) => form !== "").sort((a, b) => b.length - a.length);
}

/** Replaces every occurrence of `secret` in `text` with "[key]". An empty secret changes nothing. */
export function scrubSecret(text: string, secret: string): string {
  let result = text;
  for (const form of spellings(secret)) result = result.split(form).join("[key]");
  return result;
}

/** Google API keys: "AIza" then 35 URL-safe characters. A backstop for keys that were never passed in as `secret`. */
const GOOGLE_KEY = /AIza[0-9A-Za-z_-]{35}/g;

export function scrubGoogleKeys(text: string): string {
  return text.replace(GOOGLE_KEY, "[key]");
}

/** Supabase keys: the new `sb_secret_` / `sb_publishable_` format and the older JWT-shaped keys (`eyJ...` with two or three dot-separated parts). */
const SUPABASE_KEYS = /sb_(?:secret|publishable)_[0-9A-Za-z_-]+|eyJ[0-9A-Za-z_-]+(?:\.[0-9A-Za-z_-]+){1,2}/g;

export function scrubSupabaseKeys(text: string): string {
  return text.replace(SUPABASE_KEYS, "[key]");
}
