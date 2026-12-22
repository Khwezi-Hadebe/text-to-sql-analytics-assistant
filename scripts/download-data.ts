/** `make download`: fetch the Lending Club CSV into data/raw and verify its checksum. */
import path from "node:path";

import { DATASET } from "../src/warehouse/dataset";
import { downloadVerified } from "../src/warehouse/download";

const target = path.join("data", "raw", DATASET.fileName);

downloadVerified(DATASET.url, target, DATASET.sha256).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
