import { afterEach, describe, expect, it, vi } from "vitest";
import { getSupabaseSecretKey, getSupabaseUrl } from "@/lib/env";

afterEach(() => vi.unstubAllEnvs());

describe("getSupabaseUrl", () => {
  it("returns the origin of an https URL", () => {
    vi.stubEnv("SUPABASE_URL", " https://abc.supabase.co/rest/v1/ ");
    expect(getSupabaseUrl()).toBe("https://abc.supabase.co");
  });

  it.each(["", "   ", "http://abc.supabase.co", "not a url", "ftp://x.co"])("is undefined for %j", (value) => {
    vi.stubEnv("SUPABASE_URL", value);
    expect(getSupabaseUrl()).toBeUndefined();
  });

  it("is undefined when unset", () => {
    vi.stubEnv("SUPABASE_URL", undefined);
    expect(getSupabaseUrl()).toBeUndefined();
  });
});

describe("getSupabaseSecretKey", () => {
  it("trims the key", () => {
    vi.stubEnv("SUPABASE_SECRET_KEY", "  sb_secret_abc  ");
    expect(getSupabaseSecretKey()).toBe("sb_secret_abc");
  });

  it.each(["", "sb secret", "sb_secret_​abc", "key\nline"])("is undefined for %j", (value) => {
    vi.stubEnv("SUPABASE_SECRET_KEY", value);
    expect(getSupabaseSecretKey()).toBeUndefined();
  });
});
