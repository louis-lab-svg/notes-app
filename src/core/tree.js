// Arborescence des notes par dossier, comme l'explorateur de fichiers d'Obsidian.
// Logique pure (sans affichage), testée dans tests/tree.test.js.
import { sortByTitle } from './notes.js';

const byName = (a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base', numeric: true });

/**
 * @param notes [{ id, title, folder? }]
 * @returns l'arbre { name: '', path: '', folders: [nœuds…], notes: [notes…] }
 *          Dans chaque dossier : sous-dossiers d'abord, puis notes, par ordre alphabétique.
 */
export function buildTree(notes) {
  const root = { name: '', path: '', folders: [], notes: [] };
  const index = new Map([['', root]]);
  const folderNode = (path) => {
    if (index.has(path)) return index.get(path);
    const cut = path.lastIndexOf('/');
    const parent = folderNode(cut < 0 ? '' : path.slice(0, cut));
    const node = { name: path.slice(cut + 1), path, folders: [], notes: [] };
    parent.folders.push(node);
    index.set(path, node);
    return node;
  };
  for (const note of notes) folderNode(note.folder || '').notes.push(note);
  (function sort(node) {
    node.folders.sort(byName);
    node.notes = sortByTitle(node.notes);
    node.folders.forEach(sort);
  })(root);
  return root;
}

/** Les dossiers qui contiennent une note : « a/b/c » → ['a', 'a/b', 'a/b/c']. */
export function ancestors(folder) {
  if (!folder) return [];
  const parts = folder.split('/');
  return parts.map((_, i) => parts.slice(0, i + 1).join('/'));
}

/** Nombre de notes dans un dossier, sous-dossiers compris. */
export function countNotes(node) {
  return node.notes.length + node.folders.reduce((s, f) => s + countNotes(f), 0);
}
