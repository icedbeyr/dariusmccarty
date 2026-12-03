import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { getStore, listStores } from "@netlify/blobs";
import { getR2Storage } from "../lib/r2-store.mjs";
import { blobPath, blobPrefix, listMigratedObjects, openVercelStore } from "../lib/vercel-store.mjs";

async function* vercelRecords(auth) {
  for await (const { pathname, etag } of listMigratedObjects(auth)) {
    const [store, object] = pathname.slice(blobPrefix.length).split("/");
    const name = Buffer.from(store ?? "", "base64url").toString("utf8");
    const key = Buffer.from(object ?? "", "base64url").toString("utf8");
    if (!name || !key || blobPath(name, key) !== pathname) throw new Error("Unexpected object path in the source.");
    yield { pathname, name, key, etag };
  }
}

async function* netlifyRecords(auth) {
  const { stores } = await listStores(auth);
  for (const name of stores) {
    const { blobs } = await getStore({ ...auth, name }).list();
    for (const { key, etag } of blobs) yield { pathname: blobPath(name, key), name, key, etag };
  }
}

function getSource(origin) {
  const options = { type: "arrayBuffer" };
  if (origin === "--source=vercel") {
    const token = process.env.BLOB_READ_WRITE_TOKEN;
    if (!token) throw new Error("Set BLOB_READ_WRITE_TOKEN for the source private Vercel Blob store.");
    const auth = { token };
    return {
      records: () => vercelRecords(auth),
      read: (name, key) => openVercelStore(name, auth).getWithMetadata(key, options),
    };
  }
  const { NETLIFY_SITE_ID: siteID, NETLIFY_AUTH_TOKEN: token } = process.env;
  if (!siteID || !token) throw new Error("Set NETLIFY_SITE_ID and NETLIFY_AUTH_TOKEN for the Netlify source.");
  const auth = { siteID, token, consistency: "strong" };
  return {
    records: () => netlifyRecords(auth),
    read: (name, key) => getStore({ ...auth, name }).getWithMetadata(
      key.split("/").map(encodeURIComponent).join("/"), options,
    ),
  };
}

async function inventory(source) {
  const records = new Map();
  for await (const record of source.records()) records.set(record.pathname, record);
  if (!records.size) throw new Error("The source returned no records. Check its credentials and availability.");
  return records;
}

async function verifyPaths(records, storage, requireAll) {
  const missing = new Set(records.keys());
  for await (const pathname of storage.listPaths()) {
    if (!missing.delete(pathname)) throw new Error("R2 has records absent from this source. Reconcile the sources first.");
  }
  if (requireAll && missing.size) throw new Error(`R2 is missing ${missing.size} records.`);
}

const hash = (data) => createHash("sha256").update(Buffer.from(data)).digest("hex");

async function run() {
  const [origin, mode = "--plan", ...extra] = process.argv.slice(2);
  if (extra.length || !["--source=vercel", "--source=netlify"].includes(origin)
    || !["--plan", "--copy", "--verify"].includes(mode)) {
    throw new Error("Usage: npm run migrate:r2 -- --source=vercel|netlify [--plan|--copy|--verify]");
  }
  const source = getSource(origin);
  const records = await inventory(source);
  const counts = new Map();
  for (const { name } of records.values()) counts.set(name, (counts.get(name) ?? 0) + 1);
  for (const [name, count] of counts) console.log(`${name}: ${count} records`);
  if (mode === "--plan") return;

  const destination = getR2Storage();
  await verifyPaths(records, destination, mode === "--verify");
  let copied = 0;
  let verified = 0;
  for (const { name, key, etag } of records.values()) {
    const label = `${name}, record ${verified + 1} of ${records.size}`;
    const entry = await source.read(name, key);
    if (!entry || entry.etag !== etag) throw new Error(`Source changed (${label}). Pause writes and check again.`);
    const store = destination.openStore(name);
    let target = await store.getWithMetadata(key, { type: "arrayBuffer" });
    if (!target && mode === "--copy") {
      await store.set(key, entry.data, { metadata: entry.metadata, allowOverwrite: false });
      target = await store.getWithMetadata(key, { type: "arrayBuffer" });
      copied++;
    }
    if (!target || hash(entry.data) !== hash(target.data) || !isDeepStrictEqual(entry.metadata ?? {}, target.metadata)) {
      throw new Error(`R2 data or metadata do not match (${label}). Existing records were kept.`);
    }
    verified++;
  }
  await verifyPaths(records, destination, true);
  if (!isDeepStrictEqual(records, await inventory(source))) {
    throw new Error("The source inventory changed. Keep writes paused and verify again.");
  }
  console.log(`Copied ${copied}; verified ${verified} records by SHA-256 and metadata.`);
}

run().catch((error) => {
  console.error(`R2 migration stopped: ${error.message}`);
  process.exitCode = 1;
});
