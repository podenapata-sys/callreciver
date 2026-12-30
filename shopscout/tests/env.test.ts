import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import nextEnv from "@next/env";

describe(".env.example", () => {
  it("parses to empty secrets (inline comments are not read as values)", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "envtest-"));
    fs.copyFileSync(path.join(__dirname, "../.env.example"), path.join(dir, ".env"));
    const { combinedEnv } = nextEnv.loadEnvConfig(dir, false, { info: () => {}, error: () => {} }, true);
    for (const key of [
      "GOOGLE_PLACES_KEY",
      "NEXT_PUBLIC_GOOGLE_MAPS_KEY",
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "SUPABASE_SERVICE_ROLE_KEY",
      "ANTHROPIC_API_KEY",
    ]) {
      expect(combinedEnv[key] ?? "", key).toBe("");
    }
    expect(combinedEnv.MONTHLY_SEARCH_LIMIT).toBe("900");
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("is not ignored by git, while .env.local is", () => {
    const gitignore = fs.readFileSync(path.join(__dirname, "../.gitignore"), "utf8");
    expect(gitignore).toMatch(/^\.env\*$/m);
    expect(gitignore).toMatch(/^!\.env\.example$/m);
  });
});
