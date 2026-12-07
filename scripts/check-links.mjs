import fs from "node:fs";
import path from "node:path";

const root = process.argv[2] || "tmp-build";
const links = new Map();

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p);
    else if (entry.name.endsWith(".html")) {
      const text = fs.readFileSync(p, "utf8");
      // Hugo's minifier strips attribute quotes; handle both quoted and unquoted.
      // href value ends at: ", space, >, #, or ?
      for (const m of text.matchAll(/href=["']?(\/[^"'\s>#?]*)/g)) {
        const link = m[1].replace(/\/$/, "");
        if (!links.has(link)) links.set(link, []);
        links.get(link).push(p);
      }
    }
  }
}
walk(root);

const missing = [];
let checked = 0;
for (const link of [...links.keys()].sort()) {
  if (!link) continue;
  checked++;
  const rel = link.replace(/^\//, "");
  const candidates = [
    path.join(root, rel),
    path.join(root, rel, "index.html"),
    path.join(root, rel + ".html"),
  ];
  if (candidates.some((c) => fs.existsSync(c))) continue;
  missing.push(link);
}

console.log(`Checked ${checked} unique internal hrefs`);
console.log(`Missing: ${missing.length}`);
for (const link of missing.slice(0, 100)) {
  const files = links.get(link).slice(0, 5);
  const pages = [
    ...new Set(
      files.map((p) => path.relative(root, p).split(path.sep).join("/")),
    ),
  ];
  console.log(`  ${link}  (on: ${pages.join(", ")})`);
}
