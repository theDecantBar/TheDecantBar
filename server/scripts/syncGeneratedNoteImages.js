// Run from the repository with working PostgreSQL and Supabase credentials.
// Upload every named asset before changing any database rows; preserve later admin edits.
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pool from "../config/db.js";
import { getSupabase, ensurePerfumesBucket } from "../services/supabaseStorage.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
const batch = JSON.parse(await fs.readFile(path.join(root, "src/data/generatedNoteBatch.json"), "utf8"));
let client;
try {
  client = await pool.connect();
  const supabase = getSupabase();
  if (!supabase || !(await ensurePerfumesBucket())) throw new Error("Supabase Storage is unavailable");
  const urls = [];
  for (const [key, note] of Object.entries(batch.notes)) {
    const buffer = await fs.readFile(path.join(root, "public", note.url.slice(1)));
    const objectPath = `notes/generated-20261228/${path.basename(note.url)}`;
    const { error } = await supabase.storage.from("perfumes").upload(objectPath, buffer, {
      contentType: "image/jpeg", upsert: true,
    });
    if (error) throw new Error(`${key}: ${error.message}`);
    const { data } = supabase.storage.from("perfumes").getPublicUrl(objectPath);
    urls.push([note.name, key, data.publicUrl, note.generatedAt || batch.generatedAt]);
  }
  await client.query("BEGIN");
  await client.query(`CREATE TABLE IF NOT EXISTS fragrance_notes (
    id SERIAL PRIMARY KEY, name VARCHAR(100) NOT NULL, key VARCHAR(100) UNIQUE NOT NULL,
    image_url TEXT NOT NULL, source VARCHAR(50) DEFAULT 'auto',
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
  )`);
  let changed = 0;
  for (const row of urls) {
    const result = await client.query(`INSERT INTO fragrance_notes (name,key,image_url,source,updated_at)
      VALUES ($1,$2,$3,'generated',CURRENT_TIMESTAMP)
      ON CONFLICT (key) DO UPDATE SET name=EXCLUDED.name,image_url=EXCLUDED.image_url,
        source=EXCLUDED.source,updated_at=CURRENT_TIMESTAMP
      WHERE fragrance_notes.updated_at <= $4::timestamptz`, row);
    changed += result.rowCount;
  }
  // Update existing spelling-variant records to the new canonical image as well.
  // Do not insert duplicate alias records or overwrite later admin edits.
  const canonicalUrls = new Map(urls.map((row) => [row[1], row]));
  let aliasesChanged = 0;
  for (const [alias, canonical] of Object.entries(batch.aliases || {})) {
    const row = canonicalUrls.get(canonical);
    if (!row) continue;
    const result = await client.query(`UPDATE fragrance_notes SET image_url=$2,source='generated',updated_at=CURRENT_TIMESTAMP
      WHERE key=$1 AND updated_at <= $3::timestamptz`, [alias, row[2], row[3]]);
    aliasesChanged += result.rowCount;
  }
  await client.query("COMMIT");
  console.log(`Uploaded ${urls.length} named images; inserted/updated ${changed} database notes; updated ${aliasesChanged} existing aliases; preserved ${urls.length - changed} newer edits.`);
} catch (error) {
  if (client) await client.query("ROLLBACK").catch(() => {});
  console.error(`Note sync failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  client?.release();
  await pool.end();
}
