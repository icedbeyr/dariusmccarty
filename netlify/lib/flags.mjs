import { getStore } from "@netlify/blobs";

const flags = () => getStore({ name: "censorship-flags", consistency: "strong" });
export const showFlagged = (req) => new URL(req.url).searchParams.get("uncensored") === "1";

export async function flaggedIds(type) {
  const prefix = type + "/";
  const { blobs } = await flags().list({ prefix });
  return new Set(blobs.map(({ key }) => key.slice(prefix.length)));
}

export async function setFlag(type, id, flagged) {
  const key = type + "/" + id;
  if (flagged) await flags().set(key, "1");
  else await flags().delete(key);
}

export async function isFlagged(type, id) {
  return (await flags().getMetadata(type + "/" + id)) !== null;
}
