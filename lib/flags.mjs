const flags = (openStore) => openStore("censorship-flags");
export const showFlagged = (req) => new URL(req.url).searchParams.get("uncensored") === "1";

export async function flaggedIds(openStore, type) {
  const prefix = type + "/";
  const { blobs } = await flags(openStore).list({ prefix });
  return new Set(blobs.map(({ key }) => key.slice(prefix.length)));
}

export async function setFlag(openStore, type, id, flagged) {
  const key = type + "/" + id;
  if (flagged) await flags(openStore).set(key, "1");
  else await flags(openStore).delete(key);
}

export async function isFlagged(openStore, type, id) {
  return (await flags(openStore).getMetadata(type + "/" + id)) !== null;
}
