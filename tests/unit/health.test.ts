import { describe, expect, it } from "vitest";
import { UnsafeUrlError } from "@/lib/safe-fetch";
import { classify, describeFailure } from "@/lib/health";

describe("health classification wording", () => {
  it("names a site that refuses automated checks", () => {
    const blocked = classify(403);
    expect(blocked.health).toBe("BLOCKED");
    expect(blocked.reason).toMatch(/blocks automated checks/i);
  });

  it("names rate limiting", () => {
    const limited = classify(429);
    expect(limited.health).toBe("RATE_LIMITED");
    expect(limited.reason).toMatch(/slow down/i);
  });

  it("explains a missing page without the status jargon", () => {
    const broken = classify(404);
    expect(broken.health).toBe("BROKEN");
    expect(broken.reason).toMatch(/no longer exists/i);
    expect(broken.reason).not.toMatch(/404/);
  });

  it("treats 2xx as healthy with nothing to explain", () => {
    expect(classify(200)).toEqual({ health: "HEALTHY", reason: null });
  });
});

describe("failure wording", () => {
  it("keeps a raw technical message out of the friendly reason", () => {
    const { reason, detail } = describeFailure(new Error("Invalid IP address: undefined"));
    expect(reason).toBe("We could not reach that site.");
    expect(detail).toBe("Invalid IP address: undefined");
  });

  it("recognises a timeout", () => {
    expect(describeFailure(new Error("Headers Timeout Error")).reason).toMatch(/took too long/i);
  });

  it("recognises a refused connection", () => {
    expect(describeFailure(new Error("connect ECONNREFUSED 93.184.216.34:443")).reason).toMatch(
      /refused the connection/i,
    );
  });

  it("passes a policy refusal through, since it is already plain language", () => {
    const error = new UnsafeUrlError(
      "private_address",
      "That address is inside a private network, so we cannot open it.",
    );
    const { reason, detail } = describeFailure(error);
    expect(reason).toMatch(/private network/i);
    expect(detail).toBe(reason);
  });
});
