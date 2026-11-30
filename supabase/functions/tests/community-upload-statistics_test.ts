import { assertEquals } from "jsr:@std/assert@1";
import { statisticalWarnings } from "../_shared/community-upload-statistics.ts";
import { statisticalFixtures } from "./fixtures/community-upload-statistics.ts";

for (const fixture of statisticalFixtures) {
  Deno.test(`community statistics — ${fixture.name}`, () => {
    const total = fixture.counts.reduce((sum, count) => sum + count, 0);
    assertEquals(statisticalWarnings(fixture.counts, total), fixture.warnings);
  });
}
Deno.test("community statistics — app uploads retain the effective merged-total gate", () => {
  assertEquals(statisticalWarnings(Array(10).fill(10), 500), [
    "excessive_round_numbers",
  ]);
});
