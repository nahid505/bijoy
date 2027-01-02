import { describe, expect, it } from "vitest";
import { requestOrigin } from "@/lib/request-origin";

const internal = { protocol: "https:", host: "localhost:3000" };

describe("requestOrigin", () => {
  it("uses the host the browser addressed, not the app's internal one", () => {
    expect(requestOrigin(new Headers({ host: "bijoylenden.com" }), internal, true)).toBe("https://bijoylenden.com");
    expect(requestOrigin(new Headers({ host: "127.0.0.1:3000", "x-forwarded-host": "bijoylenden.com, proxy" }), internal, true)).toBe("https://bijoylenden.com");
  });

  it("keeps http and the port on a local server", () => {
    expect(requestOrigin(new Headers({ host: "localhost:3201" }), { protocol: "http:", host: "localhost:3201" }, false)).toBe("http://localhost:3201");
  });

  it("ignores a missing or malformed host", () => {
    expect(requestOrigin(new Headers(), internal, true)).toBe("https://localhost:3000");
    expect(requestOrigin(new Headers({ host: "evil.test/path?x" }), internal, true)).toBe("https://localhost:3000");
  });
});
