/** Download with a SHA-256 check, so a truncated or changed file is never loaded. */
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

export async function sha256OfFile(filePath: string): Promise<string> {
  const hash = createHash("sha256");
  await pipeline(createReadStream(filePath), hash);
  return hash.digest("hex");
}

async function fileExists(filePath: string): Promise<boolean> {
  return stat(filePath).then(
    () => true,
    () => false,
  );
}

export interface DownloadResult {
  path: string;
  downloaded: boolean;
}

/**
 * Downloads `url` to `targetPath` unless a file with the expected checksum is already
 * there. Writes to a `.part` file first and only renames it once the checksum matches.
 */
export async function downloadVerified(
  url: string,
  targetPath: string,
  expectedSha256: string,
  log: (message: string) => void = console.log,
): Promise<DownloadResult> {
  if (await fileExists(targetPath)) {
    log(`Found ${targetPath}, checking its SHA-256 ...`);
    if ((await sha256OfFile(targetPath)) === expectedSha256) {
      log("Checksum matches; skipping the download.");
      return { path: targetPath, downloaded: false };
    }
    throw new Error(`${targetPath} exists but its checksum is wrong. Delete it and run again.`);
  }

  await mkdir(path.dirname(targetPath), { recursive: true });
  const partPath = `${targetPath}.part`;
  log(`Downloading ${url}`);
  const response = await fetch(url);
  if (!response.ok || !response.body) {
    throw new Error(`Download failed: HTTP ${response.status} ${response.statusText}`);
  }

  const hash = createHash("sha256");
  const hashAsItPasses = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      hash.update(chunk);
      callback(null, chunk);
    },
  });
  await pipeline(
    Readable.fromWeb(response.body as import("node:stream/web").ReadableStream),
    hashAsItPasses,
    createWriteStream(partPath),
  );

  const actual = hash.digest("hex");
  if (actual !== expectedSha256) {
    await rm(partPath, { force: true });
    throw new Error(`Checksum mismatch: expected ${expectedSha256}, got ${actual}`);
  }
  await rename(partPath, targetPath);
  log(`Saved ${targetPath}`);
  return { path: targetPath, downloaded: true };
}
