// Rapport d'import : quels liens [[ ]] ne trouvent pas leur note, et pourquoi.
// Logique pure (sans navigateur ni fichiers) : utilisée par l'appli et par scripts/check-vault.mjs.
import { parseLinks } from '../core/links.js';
import { titleKey } from '../core/notes.js';

const baseName = (path) => path.split('/').pop();
const withoutExt = (name) => name.replace(/\.[^.]+$/, '');

/**
 * @param notes   [{ title, content, path? }] notes importées
 * @param ignored [{ path, reason }] fichiers non importés (pour expliquer les liens vers eux)
 * @returns [{ from, target, reason }]
 */
export function unresolvedLinks(notes, ignored = []) {
  const titles = new Set(notes.map((n) => titleKey(n.title)));
  // Fichiers non importés, retrouvables par « nom.ext » ou par « nom »
  const files = new Map();
  for (const { path } of ignored) {
    const name = baseName(path);
    files.set(titleKey(name), name);
    if (!files.has(titleKey(withoutExt(name)))) files.set(titleKey(withoutExt(name)), name);
  }
  const out = [];
  for (const note of notes) {
    for (const { target } of parseLinks(note.content)) {
      const key = titleKey(target);
      if (titles.has(key)) continue;
      // [[dossier/Note]] : Obsidian accepte un chemin ; on retrouve la note par son nom.
      if (target.includes('/') && titles.has(titleKey(baseName(target)))) continue;
      const file = files.get(key) || files.get(titleKey(baseName(target)));
      const ext = (file || target).match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
      let reason;
      if (file) reason = `vise un fichier non importé (${file})`;
      else if (ext && ext !== 'md') reason = `vise un fichier .${ext} absent du coffre`;
      else reason = 'aucune note de ce nom dans le coffre';
      out.push({ from: note.path || note.title, target, reason });
    }
  }
  return out;
}

/** Regroupe une liste d'objets { reason } par raison : Map(raison → éléments). */
export function groupByReason(items) {
  const groups = new Map();
  for (const item of items) {
    if (!groups.has(item.reason)) groups.set(item.reason, []);
    groups.get(item.reason).push(item);
  }
  return groups;
}
