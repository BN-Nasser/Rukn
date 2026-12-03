/* ============================================================
   Rukn download stats. Runs daily via GitHub Actions.
   Sums release-asset download counts of the public releases repo
   and the source repo, then writes website/assets/stats.json.
   ============================================================ */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(__dirname, "../../website/assets/stats.json");
export const REPOS = ["BN-Nasser/Rukn-releases", "BN-Nasser/Rukn"];
const TOKEN = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || "";

const headers = { Accept: "application/vnd.github+json", "User-Agent": "rukn-stats-bot" };
if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;

async function gh(url) {
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`${url} -> HTTP ${res.status}`);
  return res.json();
}

/* Checksums and updater manifests are not downloads people chose. */
export function isCounted(name) {
  return !/\.(yml|yaml|blockmap|sha256|sha512|sig|asc|txt)$/i.test(name);
}

export function platformOf(name) {
  const n = name.toLowerCase();
  if (/\.apk$/.test(n)) return "android";
  if (/\.(exe|msi)$|setup|portable|windows/.test(n)) return "windows";
  if (/\.dmg$|\.pkg$|mac/.test(n)) return "macos";
  return "linux";
}

/* Pure: turn raw release lists into the stats object (testable offline). */
export function buildStats(perRepo, now = new Date()) {
  const platforms = {};
  const releases = [];
  const repos = [];
  let total = 0;
  for (const { repo, rels, error } of perRepo) {
    if (error) { repos.push({ repo, ok: false, downloads: 0, error }); continue; }
    let repoTotal = 0;
    for (const r of rels) {
      let rTotal = 0, rAssets = 0;
      for (const a of r.assets || []) {
        if (!isCounted(a.name)) continue;
        const p = platformOf(a.name);
        platforms[p] = platforms[p] || { downloads: 0, assets: 0 };
        platforms[p].downloads += a.download_count;
        platforms[p].assets += 1;
        rTotal += a.download_count; rAssets += 1;
      }
      repoTotal += rTotal;
      releases.push({ repo, tag: r.tag_name, name: r.name, published: r.published_at, downloads: rTotal, assets: rAssets });
    }
    total += repoTotal;
    repos.push({ repo, ok: true, downloads: repoTotal, releases: rels.length });
  }
  releases.sort((a, b) => (b.downloads - a.downloads));
  return {
    updated_at: now.toISOString(),
    total_downloads: total,
    platforms,
    repos,
    top_releases: releases.slice(0, 10),
  };
}

async function main() {
  const perRepo = [];
  for (const repo of REPOS) {
    try { perRepo.push({ repo, rels: await gh(`https://api.github.com/repos/${repo}/releases?per_page=100`) }); }
    catch (e) { perRepo.push({ repo, error: e.message }); }
  }
  if (perRepo.every((x) => x.error)) throw new Error("no repository could be read");
  const stats = buildStats(perRepo);
  fs.writeFileSync(OUT, JSON.stringify(stats, null, 2) + "\n", "utf8");
  console.log(`stats.json: ${stats.total_downloads} downloads from ${stats.repos.filter((r) => r.ok).length}/${REPOS.length} repos`);
  for (const r of stats.repos.filter((x) => !x.ok)) console.warn(`warning: ${r.repo} not counted (${r.error})`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  main().catch((err) => { console.error("stats update failed:", err.message); process.exit(1); });
}
