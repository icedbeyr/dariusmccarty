import { DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { blobPath, blobPrefix, readEntry } from "./vercel-store.mjs";

export function createR2Storage(client, bucket) {
  async function* listPaths(prefix = blobPrefix) {
    let cursor;
    do {
      const page = await client.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: cursor }));
      for (const object of page.Contents ?? []) yield object.Key;
      cursor = page.IsTruncated ? page.NextContinuationToken : undefined;
      if (page.IsTruncated && !cursor) throw new Error("R2 did not return the next page cursor.");
    } while (cursor);
  }

  function openStore(name) {
    const directory = blobPath(name, "");
    const address = (key) => ({ Bucket: bucket, Key: blobPath(name, key) });

    async function getWithMetadata(key, { type = "json" } = {}) {
      let object;
      try {
        const range = type === "metadata" ? { Range: "bytes=0-8192" } : {};
        object = await client.send(new GetObjectCommand({ ...address(key), ...range }));
      } catch (error) {
        if (error.name === "NoSuchKey") return null;
        throw error;
      }
      const entry = await readEntry(object.Body.transformToWebStream(), type === "metadata");
      if (type === "metadata") return entry;
      if (type === "stream") return { metadata: entry.metadata, data: entry.stream };
      const response = new Response(entry.stream);
      return {
        metadata: entry.metadata,
        data: type === "arrayBuffer" ? await response.arrayBuffer() : await response.json(),
      };
    }

    async function set(key, data, { metadata = {}, allowOverwrite = true } = {}) {
      const header = `${JSON.stringify(metadata ?? {})}\n`;
      const body = Buffer.from(await new Blob([header, data]).arrayBuffer());
      await client.send(new PutObjectCommand({
        ...address(key), Body: body, ContentType: "application/octet-stream",
        IfNoneMatch: allowOverwrite ? undefined : "*",
      }));
    }

    return {
      async list({ prefix = "" } = {}) {
        const blobs = [];
        for await (const path of listPaths(directory)) {
          const key = Buffer.from(path.slice(directory.length), "base64url").toString("utf8");
          if (key.startsWith(prefix)) blobs.push({ key });
        }
        return { blobs };
      },
      getWithMetadata,
      getMetadata: (key) => getWithMetadata(key, { type: "metadata" }),
      async get(key, options) {
        return (await getWithMetadata(key, options))?.data ?? null;
      },
      set,
      setJSON: (key, value) => set(key, JSON.stringify(value)),
      delete: (key) => client.send(new DeleteObjectCommand(address(key))),
    };
  }
  return { listPaths, openStore };
}

let storage;
export function getR2Storage() {
  if (storage) return storage;
  const { R2_BUCKET, R2_ENDPOINT, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = process.env;
  if (!R2_BUCKET || !R2_ENDPOINT || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
    throw new Error("Set R2_BUCKET, R2_ENDPOINT, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY.");
  }
  const endpoint = new URL(R2_ENDPOINT);
  if (endpoint.protocol !== "https:" || !endpoint.hostname.endsWith(".r2.cloudflarestorage.com")
    || endpoint.pathname !== "/" || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new Error("R2_ENDPOINT must be the Cloudflare R2 S3 API origin shown in the dashboard.");
  }
  const client = new S3Client({
    endpoint: endpoint.origin,
    region: "auto",
    forcePathStyle: true,
    credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  storage = createR2Storage(client, R2_BUCKET);
  return storage;
}
