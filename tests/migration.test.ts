import { describe, expect, it } from "vitest";
import { validateMigrationData } from "@/lib/store/migration-validator";

describe("Migration pre-flight validation safeguards", () => {
  it("validates the existing stocksathi.json without corruption or duplicate keys", async () => {
    const result = await validateMigrationData();
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.productsCount).toBeGreaterThanOrEqual(10);
    expect(result.salesCount).toBeGreaterThanOrEqual(3);
  });
});
