import { del, get, list, put } from "@vercel/blob";

export const blobPrefix = "netlify-blobs/v1/";
const encode = (value) => Buffer.from(value).toString("base64url");
const storePrefix = (name) => `${blobPrefix}${encode(name)}/`;
export const blobPath = (name, key) => storePrefix(name) + encode(key);

async function* listObjects(prefix, auth) {
  let cursor;
  do {
    const page = await list({ ...auth, prefix, cursor });
    yield* page.blobs;
    cursor = page.hasMore ? page.cursor : undefined;
    if (page.hasMore && !cursor) throw new Error("Vercel Blob returned a list without its next cursor.");
  } while (cursor);
}

export const listMigratedObjects = (auth) => listObjects(blobPrefix, auth);

export async function* listMigratedPaths(auth) {
  for await (const { pathname } of listMigratedObjects(auth)) yield pathname;
}

// Store metadata and bytes together so a reader never sees half of a write.
function streamWithPrefix(prefix, source) {
  const reader = source.getReader();
  return new ReadableStream({
    start(controller) {
      if (prefix.length) controller.enqueue(prefix);
    },
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) {
        reader.releaseLock();
        controller.close();
      } else {
        controller.enqueue(value);
      }
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  }, { highWaterMark: 0 });
}

export async function readEntry(stream, metadataOnly) {
  const reader = stream.getReader();
  let header = Buffer.alloc(0);
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) throw new Error("Missing blob metadata header.");
      const newline = value.indexOf(10);
      const part = newline === -1 ? value : value.subarray(0, newline);
      if (header.length + part.length > 8192) throw new Error("Blob metadata header is too large.");
      header = Buffer.concat([header, part]);
      if (newline === -1) continue;

      const metadata = JSON.parse(header.toString("utf8"));
      reader.releaseLock();
      if (metadataOnly) {
        await stream.cancel();
        return { metadata };
      }
      return { metadata, stream: streamWithPrefix(value.subarray(newline + 1), stream) };
    }
  } catch (error) {
    if (stream.locked) await reader.cancel().catch(() => {});
    throw error;
  }
}

export function openVercelStore(name, auth = {}) {
  const access = "private";
  const directory = storePrefix(name);

  async function read(key, type, useCache = false) {
    const result = await get(blobPath(name, key), { ...auth, access, useCache });
    if (!result) return null;
    const entry = await readEntry(result.stream, type === "metadata");
    if (type === "metadata") return entry;
    if (type === "stream") return { metadata: entry.metadata, data: entry.stream };
    const response = new Response(entry.stream);
    return {
      etag: result.blob.etag,
      metadata: entry.metadata,
      data: type === "arrayBuffer" ? await response.arrayBuffer() : await response.json(),
    };
  }

  async function set(key, data, { metadata = {}, allowOverwrite = true } = {}) {
    const header = Buffer.from(`${JSON.stringify(metadata ?? {})}\n`);
    const multipart = data instanceof ReadableStream;
    const body = multipart ? streamWithPrefix(header, data) : new Blob([header, data]);
    await put(blobPath(name, key), body, {
      ...auth, access, multipart, addRandomSuffix: false, allowOverwrite,
      contentType: "application/octet-stream",
    });
  }

  return {
    async list({ prefix = "" } = {}) {
      const blobs = [];
      for await (const { pathname } of listObjects(directory, auth)) {
        const key = Buffer.from(pathname.slice(directory.length), "base64url").toString("utf8");
        if (key.startsWith(prefix)) blobs.push({ key });
      }
      return { blobs };
    },
    getMetadata: (key, { useCache } = {}) => read(key, "metadata", useCache),
    getWithMetadata: (key, { type = "json" } = {}) => read(key, type),
    async get(key, { type = "json", useCache } = {}) {
      return (await read(key, type, useCache))?.data ?? null;
    },
    set,
    setJSON: (key, value) => set(key, JSON.stringify(value)),
    delete: (key) => del(blobPath(name, key), auth),
  };
}
