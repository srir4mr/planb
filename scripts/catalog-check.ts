/**
 * Validates lib/garage/catalog/models.json against the zod schema and the site's bike list.
 * Usage: npm run catalog:check   (exit 1 on any error; runs in CI and before build)
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { catalogSchema } from "../lib/garage/catalog/schema";

const file = resolve(process.cwd(), "lib/garage/catalog/models.json");
const result = catalogSchema.safeParse(JSON.parse(readFileSync(file, "utf8")));

if (!result.success) {
  console.error("✗ Catalogue invalid:");
  for (const issue of result.error.issues) console.error(`  - ${issue.path.join(".") || "(root)"}: ${issue.message}`);
  process.exit(1);
}

const sample = result.data.models.filter((m) => /SAMPLE/i.test(m.source_ref));
console.log(`✓ Catalogue v${result.data.catalog_version}: ${result.data.models.length} model(s) valid.`);
if (sample.length) {
  console.warn(`⚠ ${sample.length} model(s) still carry a SAMPLE source_ref: ${sample.map((m) => m.id).join(", ")}`);
  if (process.env.CATALOG_STRICT === "1") process.exit(1);
}
