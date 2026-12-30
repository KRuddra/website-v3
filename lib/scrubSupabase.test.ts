import { describe, expect, it } from "vitest";
import { scrubSupabaseKeys } from "@/lib/scrubSecret";

describe("scrubSupabaseKeys", () => {
  it("scrubs secret and publishable keys", () => {
    expect(scrubSupabaseKeys("a sb_secret_Ab-12_x b sb_publishable_Zz9 c")).toBe("a [key] b [key] c");
  });

  it("scrubs JWT-shaped keys", () => {
    const jwt = "eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig-nature_1";
    expect(scrubSupabaseKeys(`Bearer ${jwt} end`)).toBe("Bearer [key] end");
  });

  it("leaves ordinary text alone", () => {
    expect(scrubSupabaseKeys("[guestbook] 502 GuestbookStoreError insert failed")).toBe("[guestbook] 502 GuestbookStoreError insert failed");
  });
});
