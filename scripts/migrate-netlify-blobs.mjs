import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { getStore, listStores } from "@netlify/blobs";
import { blobPath, listMigratedPaths, openVercelStore } from "../lib/vercel-store.mjs";

async function inventory(sourceAuth) {
  const { stores } = await listStores(sourceAuth);
  const snapshot = new Map();
  for (const name of stores.sort()) {
    const source = getStore({ ...sourceAuth, name });
    const { blobs } = await source.list();
    snapshot.set(name, new Map(blobs.map(({ key, etag }) => [key, etag])));
  }
  return snapshot;
}

async function sha256(stream) {
  const hash = createHash("sha256");
  for await (const chunk of stream) hash.update(chunk);
  return hash.digest("hex");
}

async function sourceEntry(store, key, etag, label) {
  // The Netlify SDK inserts the key into a URL. Escape each segment for that request.
  const encodedKey = key.split("/").map(encodeURIComponent).join("/");
  const entry = await store.getWithMetadata(encodedKey, { type: "stream" });
  if (!entry || entry.etag !== etag) {
    await entry?.data.cancel();
    throw new Error(`Netlify changed during the migration (${label}). Pause writes and restart.`);
  }
  return entry;
}

async function verifyPaths(snapshot, destinationAuth, complete) {
  const expected = new Set();
  for (const [name, entries] of snapshot) {
    for (const key of entries.keys()) expected.add(blobPath(name, key));
  }
  for await (const path of listMigratedPaths(destinationAuth)) {
    if (!expected.delete(path)) {
      throw new Error("The destination contains records absent from the source. Use a dedicated store or reconcile the difference first.");
    }
  }
  if (complete && expected.size) throw new Error(`Vercel is missing ${expected.size} records.`);
}

async function run() {
  const args = process.argv.slice(2);
  const mode = args[0] ?? "--plan";
  if (args.length > 1 || !["--plan", "--copy", "--verify"].includes(mode)) {
    throw new Error("Usage: npm run migrate:blobs -- [--plan | --copy | --verify]");
  }

  const { NETLIFY_SITE_ID, NETLIFY_AUTH_TOKEN, BLOB_READ_WRITE_TOKEN } = process.env;
  if (!NETLIFY_SITE_ID || !NETLIFY_AUTH_TOKEN) {
    throw new Error("Set NETLIFY_SITE_ID and NETLIFY_AUTH_TOKEN in your shell or .env.migration.");
  }
  if (mode !== "--plan" && !BLOB_READ_WRITE_TOKEN) {
    throw new Error("Set BLOB_READ_WRITE_TOKEN for the destination private Vercel Blob store.");
  }
  const sourceAuth = { siteID: NETLIFY_SITE_ID, token: NETLIFY_AUTH_TOKEN, consistency: "strong" };
  const destinationAuth = { token: BLOB_READ_WRITE_TOKEN };
  const snapshot = await inventory(sourceAuth);
  if (!snapshot.size) throw new Error("Netlify returned no site-wide stores. Check the project ID and token before continuing.");
  for (const [name, entries] of snapshot) console.log(`${name}: ${entries.size} records`);
  if (mode === "--plan") return;

  await verifyPaths(snapshot, destinationAuth, mode === "--verify");
  let copied = 0;
  let verified = 0;
  for (const [name, entries] of snapshot) {
    const source = getStore({ ...sourceAuth, name });
    const destination = openVercelStore(name, destinationAuth);
    let position = 0;
    for (const [key, etag] of entries) {
      const label = `${name}, record ${++position} of ${entries.size}`;
      let target = await destination.getWithMetadata(key, { type: "stream" });
      if (!target && mode === "--copy") {
        const entry = await sourceEntry(source, key, etag, label);
        await destination.set(key, entry.data, { metadata: entry.metadata, allowOverwrite: false });
        target = await destination.getWithMetadata(key, { type: "stream" });
        copied++;
      }
      if (!target) throw new Error(`Missing destination record (${label}).`);

      const entry = await sourceEntry(source, key, etag, label);
      const [sourceHash, targetHash] = await Promise.all([sha256(entry.data), sha256(target.data)]);
      if (sourceHash !== targetHash || !isDeepStrictEqual(entry.metadata ?? {}, target.metadata)) {
        throw new Error(`Data or metadata differ (${label}). The existing destination record was kept.`);
      }
      verified++;
    }
  }
  if (!isDeepStrictEqual(snapshot, await inventory(sourceAuth))) {
    throw new Error("The Netlify inventory changed during the migration. Pause writes and check again.");
  }
  await verifyPaths(snapshot, destinationAuth, true);
  console.log(`Copied ${copied}; verified ${verified} records by SHA-256 and metadata.`);
}

run().catch((error) => {
  console.error(`Migration stopped: ${error.message}`);
  process.exitCode = 1;
});
