// Shared by the API and storefront. Exact names take precedence over spelling aliases.
export function noteKey(name) {
  return typeof name === "string" ? name.trim().toLowerCase() : "";
}

export function getGeneratedNote(batch, name) {
  const key = noteKey(name);
  const canonical = Object.hasOwn(batch.notes, key) ? key : batch.aliases?.[key];
  if (!canonical || !Object.hasOwn(batch.notes, canonical)) return null;
  const note = batch.notes[canonical];
  return { ...note, key: canonical, generatedAt: note.generatedAt || batch.generatedAt };
}

export function shouldUseSavedNote(batch, row) {
  if (!row || !(row.imageUrl || row.image_url)) return false;
  if (row.source === "bundled") return false;
  const key = noteKey(row.key || row.name);
  const generated = getGeneratedNote(batch, key);
  if (!generated) return true;
  // Synced aliases are not independent overrides: follow the canonical image.
  if (generated.key !== key && row.source === "generated") return false;
  // Older database thumbnails must not replace new bundled images; later manual edits win.
  const updated = Date.parse(row.updatedAt || row.updated_at);
  return Number.isFinite(updated) && updated >= Date.parse(generated.generatedAt);
}

export function mergeGeneratedNotes(batch, databaseRows = []) {
  const notes = new Map(Object.entries(batch.notes).map(([key, note]) => [key, {
    name: note.name, key, imageUrl: note.url, source: "bundled",
    updatedAt: note.generatedAt || batch.generatedAt,
  }]));
  for (const row of databaseRows) {
    const key = noteKey(row.key || row.name);
    if (key && shouldUseSavedNote(batch, row)) notes.set(key, row);
  }
  return [...notes.values()].sort((a, b) => a.name.localeCompare(b.name));
}
