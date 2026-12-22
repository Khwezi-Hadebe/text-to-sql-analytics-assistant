/**
 * `make load`: build the mart schema from the downloaded CSV.
 * Usage: tsx scripts/load-warehouse.ts [path/to/file.csv]
 */
import "dotenv/config";

import path from "node:path";

import { Client } from "pg";

import { loadAdminDbConfig } from "../src/lib/config";
import { DATASET } from "../src/warehouse/dataset";
import { loadWarehouse } from "../src/warehouse/loader";

async function main(): Promise<void> {
  const csvPath = process.argv[2] ?? path.join("data", "raw", DATASET.fileName);
  const readOnlyPassword = process.env.READONLY_DB_PASSWORD;
  if (!readOnlyPassword) throw new Error("READONLY_DB_PASSWORD is not set. Add it to .env.");

  const client = new Client(loadAdminDbConfig());
  await client.connect();
  try {
    const summary = await loadWarehouse(client, {
      csvPath,
      readOnlyPassword,
      log: (message) => console.log(message),
    });
    console.log(
      `Loaded ${summary.loans.toLocaleString("en-ZA")} loans (data to ${summary.asOfMonth}) in ${summary.seconds}s.`,
    );
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
