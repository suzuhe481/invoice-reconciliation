import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Guards the hard rules on configuration: the key is MODEL_API_KEY,
// the default mode is replay, and ANTHROPIC_API_KEY is never used.
describe("ai-workflow/.env.example", () => {
  const envExample = readFileSync("ai-workflow/.env.example", "utf8");

  it("declares MODEL_API_KEY with no value", () => {
    expect(envExample).toMatch(/^MODEL_API_KEY=$/m);
  });

  it("defaults MODEL_MODE to replay", () => {
    expect(envExample).toMatch(/^MODEL_MODE=replay$/m);
  });

  it("does not use ANTHROPIC_API_KEY", () => {
    expect(envExample).not.toContain("ANTHROPIC_API_KEY");
  });
});
