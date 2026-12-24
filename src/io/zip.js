// Export et import des notes en fichiers .md (compatibles Obsidian).
// Export : un .zip qui contient un fichier « Titre.md » par note.
// Import : des fichiers .md, ou un .zip (par exemple un coffre Obsidian zippé).
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { cleanTitle, titleKey, findByTitle } from '../core/notes.js';

/** Fabrique le contenu du .zip (Uint8Array) à partir des notes. */
export function buildZip(notes) {
  const files = {};
  for (const note of notes) {
    // Chaque note retourne dans son dossier, pour retrouver la même organisation dans Obsidian.
    const path = note.folder ? `${note.folder}/${note.title}.md` : `${note.title}.md`;
    files[path] = [strToU8(note.content), { mtime: new Date(note.updatedAt || Date.now()) }];
  }
  return zipSync(files);
}

/**
 * « dossier/Ma note.md » → { title: « Ma note » } ou { reason } si ce n'est pas une note à importer.
 */
export function classifyPath(path) {
  const parts = path.split('/');
  const name = parts.pop();
  // On ignore les fichiers cachés, les dossiers système (.obsidian, .trash) et ceux ajoutés par macOS.
  if (parts.some((p) => p.startsWith('.') || p === '__MACOSX') || name.startsWith('.')) {
    return { reason: 'fichier caché ou réglages Obsidian' };
  }
  const m = name.match(/^(.+)\.(md|markdown)$/i);
  if (!m) {
    const ext = name.includes('.') ? name.split('.').pop().toLowerCase() : '';
    return { reason: ext ? `pas une note (.${ext})` : 'pas une note (sans extension)' };
  }
  const title = cleanTitle(m[1].normalize('NFC'));
  return title ? { title } : { reason: 'nom de fichier vide' };
}

const decode = (bytes) => strFromU8(bytes).replace(/^﻿/, ''); // retire l'éventuel « BOM » invisible

/**
 * Lit des fichiers choisis par l'utilisateur.
 * @param files [{ name, bytes: Uint8Array }]
 * @returns { notes: [{ title, content }], ignored: [{ path, reason }] }
 */
export function readFiles(files) {
  const found = [];
  const ignored = [];
  const add = (path, bytes) => {
    if (path.endsWith('/')) return; // simple dossier dans le .zip
    const c = classifyPath(path);
    if (c.title) found.push({ title: c.title, content: decode(bytes), path: path.normalize('NFC') });
    else ignored.push({ path, reason: c.reason });
  };
  for (const { name, bytes } of files) {
    // On n'ouvre que les .zip choisis directement. Un .zip rangé DANS un coffre
    // (chemin avec « / ») est une pièce jointe : il est ignoré, pas importé.
    if (/\.zip$/i.test(name) && !name.includes('/')) {
      let entries;
      try {
        entries = unzipSync(bytes);
      } catch {
        ignored.push({ path: name, reason: 'archive .zip illisible' });
        continue;
      }
      for (const [path, data] of Object.entries(entries)) add(path, data);
    } else {
      add(name, bytes);
    }
  }
  // Le dossier de chaque note, sans le dossier « racine » du coffre lui-même
  // (« Mon coffre/01 Projets/Plan.md » → dossier « 01 Projets »).
  const root = commonRoot(found.map((n) => n.path));
  for (const n of found) {
    const parts = n.path.split('/').slice(root ? 1 : 0, -1);
    n.folder = parts.map((p) => p.trim()).filter(Boolean).join('/');
    n.path = (root ? n.path.slice(root.length + 1) : n.path);
  }
  // Deux fichiers avec le même titre (dans deux dossiers différents) : on garde le premier,
  // car les liens [[Titre]] ne sauraient pas lequel viser.
  const seen = new Map();
  const notes = [];
  for (const n of found) {
    const key = titleKey(n.title);
    if (seen.has(key)) {
      ignored.push({ path: n.path, reason: `en double (même titre que ${seen.get(key)})` });
    } else {
      seen.set(key, n.path);
      notes.push(n);
    }
  }
  return { notes, ignored };
}

/** Le premier dossier commun à TOUS les chemins (le nom du coffre), ou '' s'il n'y en a pas. */
function commonRoot(paths) {
  if (!paths.length) return '';
  const first = paths[0].split('/')[0];
  const shared = paths.every((p) => p.includes('/') && p.split('/')[0] === first);
  return shared ? first : '';
}

/** Sépare les notes importées en « nouvelles » et « déjà existantes » (même titre). */
export function planImport(existingNotes, imported) {
  const toCreate = [];
  const toReplace = [];
  for (const n of imported) {
    const existing = findByTitle(existingNotes, n.title);
    if (existing) toReplace.push({ existing, title: n.title, content: n.content, folder: n.folder || '' });
    else toCreate.push(n);
  }
  return { toCreate, toReplace };
}

// ---------- Partie navigateur ----------

/** Propose le .zip à l'utilisateur : menu « Partager » sur téléphone, téléchargement sur ordinateur. */
export async function saveZip(bytes) {
  const date = new Date().toISOString().slice(0, 10);
  const file = new File([bytes], `notes-${date}.zip`, { type: 'application/zip' });
  const touch = matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if (e.name === 'AbortError') return; // l'utilisateur a fermé le menu
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Lit les fichiers d'un <input type="file"> en mémoire. */
export async function loadFileList(fileList) {
  return Promise.all(
    [...fileList].map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })),
  );
}
