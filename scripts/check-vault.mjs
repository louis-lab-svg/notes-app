#!/usr/bin/env node
// Vérifie ce que l'appli importerait d'un coffre Obsidian, SANS RIEN ÉCRIRE.
//
//   npm run check-vault -- "/chemin/vers/mon coffre"          résumé
//   npm run check-vault -- "/chemin/vers/mon coffre" --tout   toutes les lignes
//
// Le script lit seulement les fichiers (fs.readdirSync / fs.readFileSync) :
// il ne crée, ne modifie et ne déplace rien, ni dans le coffre ni dans le projet.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { readFiles, isNoteFile } from '../src/io/zip.js';
import { unresolvedLinks, groupByReason } from '../src/io/report.js';
import { splitFrontmatter } from '../src/core/frontmatter.js';
import { planMerge, sourceOf } from '../src/io/merge.js';
import { runQuery } from '../src/core/query.js';
import { toHtml, parseCallout } from '../src/core/markdown.js';

const args = process.argv.slice(2);
const all = args.includes('--tout');
const raw = args.find((a) => !a.startsWith('--'));
if (!raw) {
  console.error('Usage : npm run check-vault -- "/chemin/vers/mon coffre" [--tout]');
  process.exit(1);
}
const vault = path.resolve(raw.replace(/^~(?=\/|$)/, os.homedir()));
if (!fs.statSync(vault, { throwIfNoEntry: false })?.isDirectory()) {
  console.error(`Dossier introuvable : ${vault}`);
  process.exit(1);
}

// Liste tous les fichiers, chemins relatifs au coffre (avec « / », comme dans un .zip).
const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) walk(abs);
    else if (e.isFile()) {
      // Même forme que dans l'appli : « Nom du coffre/dossier/note.md »
      const rel = [path.basename(vault), ...path.relative(vault, abs).split(path.sep)].join('/');
      // On ne lit le contenu que des notes ; les autres fichiers sont seulement nommés (comme dans l'appli).
      const bytes = isNoteFile(e.name) ? new Uint8Array(fs.readFileSync(abs)) : null;
      files.push({ name: rel, bytes, mtime: fs.statSync(abs).mtimeMs });
    }
  }
})(vault);

const { notes, ignored } = readFiles(files);
const broken = unresolvedLinks(notes, ignored);

const LIMIT = all ? Infinity : 8;
const show = (lines) => {
  for (const l of lines.slice(0, LIMIT)) console.log(`      ${l}`);
  if (lines.length > LIMIT) console.log(`      … et ${lines.length - LIMIT} autre(s) (ajoute --tout pour tout voir)`);
};

console.log(`\nCoffre : ${vault}`);
console.log(`Fichiers trouvés : ${files.length}`);
console.log(`\n✅ Notes importées : ${notes.length} (dans ${new Set(notes.map((n) => n.folder)).size} dossier(s))`);
// Réimport simulé : les notes déjà importées doivent toutes être « déjà à jour », sans doublon.
const once = notes.map((n, i) => ({ id: String(i), title: n.title, content: n.content, folder: n.folder, updatedAt: 0, source: sourceOf(n) }));
const again = planMerge(once, notes);
console.log(`🔁 Réimport simulé : ${again.create.length} ajout(s), ${again.update.length} mise(s) à jour, ${again.unchanged.length} déjà à jour, ${again.keep.length} gardée(s)`);

console.log(`\n⏭️  Fichiers ignorés : ${ignored.length}`);
for (const [reason, items] of groupByReason(ignored)) {
  console.log(`   • ${reason} : ${items.length}`);
  show(items.map((i) => i.path));
}

console.log(`\n🔗 Liens [[ ]] qui ne trouvent pas leur note : ${broken.length}`);
for (const [reason, items] of groupByReason(broken)) {
  console.log(`   • ${reason} : ${items.length}`);
  show(items.map((i) => `${i.from} → [[${i.target}]]`));
}
// ---------- Formats Obsidian : ce que l'appli sait afficher ----------
const fms = notes.map((n) => ({ n, fm: splitFrontmatter(n.content) }));
const withProps = fms.filter((x) => x.fm.raw !== null);
const badProps = withProps.filter((x) => x.fm.error);
console.log(`\n🏷️  Propriétés : ${withProps.length} note(s) en ont, ${badProps.length} illisible(s) (affichées telles quelles)`);
show(badProps.map((x) => x.n.title));

// Rendu complet de chaque note en mémoire, pour repérer ce qui resterait affiché en clair.
const rendered = notes.map((n) => ({ n, html: toHtml(n.content, () => true, notes) }));
const nCallouts = rendered.reduce((s, r) => s + (r.html.match(/class="callout"/g) || []).length, 0);
const withCallouts = rendered.filter((r) => r.html.includes('class="callout"'));
const unknown = new Set();
for (const n of notes) for (const m of n.content.matchAll(/^[>\s]*>\s*\[!([^\]\s]+)\]/gm)) {
  if (parseCallout(`[!${m[1]}]`).kind === 'note' && !/^note$/i.test(m[1])) unknown.add(m[1]);
}
// « [!x] » encore visible hors code = callout non reconnu
const leftover = rendered.filter((r) => /\[![^\]\s]+\]/.test(r.html.replace(/<pre>[\s\S]*?<\/pre>|<code>[\s\S]*?<\/code>/g, '')));
console.log(`\n🗂️  Callouts : ${nCallouts} dans ${withCallouts.length} note(s)` +
  (unknown.size ? ` — types inconnus d’Obsidian (affichés comme « note ») : ${[...unknown].join(', ')}` : ''));
console.log(`   • notes où un « [!…] » reste affiché en clair : ${leftover.length}`);
show(leftover.map((r) => r.n.title));

const withMath = rendered.filter((r) => r.html.includes('class="katex'));
const nMath = rendered.reduce((s, r) => s + (r.html.match(/<span class="katex">/g) || []).length, 0);
// KaTeX marque en rouge (katex-error) une formule qu'il ne sait pas dessiner
const mathErrors = rendered.flatMap((r) =>
  [...r.html.matchAll(/class="katex-error" title="([^"]*)"/g)].map((m) => `${r.n.title} : ${m[1].replace(/&#x27;/g, "'").slice(0, 90)}`),
);
console.log(`\n🧮 Formules : ${nMath} dans ${withMath.length} note(s) — ${mathErrors.length} que KaTeX ne sait pas dessiner`);
show(withMath.map((r) => r.n.title));
if (mathErrors.length) show(mathErrors);

// Recherches ```query, liens vers des fichiers (.canvas, .base…) et vers des dossiers du Mac (file://)
const queries = [];
for (const n of notes) for (const m of n.content.matchAll(/^```query[ \t]*\n([\s\S]*?)^```/gm)) {
  const r = runQuery(m[1], notes);
  queries.push(`${n.title} : ${m[1].trim()} → ${r.unsupported ? `non prise en charge (${r.unsupported})` : `${r.results.length} résultat(s)`}`);
}
console.log(`\n🔎 Recherches intégrées : ${queries.length}`);
show(queries);
const fileLinks = rendered.reduce((s, r) => s + (r.html.match(/class="file-link/g) || []).length, 0);
console.log(`📄 Liens vers des fichiers ou dossiers non importés (affichés en étiquette) : ${fileLinks}`);

console.log('\n(Lecture seule : aucun fichier n’a été écrit.)\n');
