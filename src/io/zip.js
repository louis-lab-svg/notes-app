// Export et import des notes en fichiers .md (compatibles Obsidian).
// Export : un .zip qui contient un fichier « Titre.md » par note.
// Import : des fichiers .md, ou un .zip (par exemple un coffre Obsidian zippé).
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { cleanTitle, titleKey } from '../core/notes.js';

/**
 * Fabrique le contenu du .zip (Uint8Array) à partir des notes.
 * Tout est rangé dans un dossier racine (« Notes/… ») : une fois dézippé, c'est un coffre
 * prêt à ouvrir dans Obsidian, et le réimport retrouve les dossiers sans ambiguïté.
 */
export function buildZip(notes, rootName = 'Notes') {
  const files = {};
  for (const note of notes) {
    // Chaque note retourne dans son dossier, pour retrouver la même organisation dans Obsidian.
    const rel = note.folder ? `${note.folder}/${note.title}.md` : `${note.title}.md`;
    const path = `${rootName}/${rel}`;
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
    return { reason: 'fichier caché (réglages Obsidian, fichiers système du Mac)' };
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
 * Répare un nom de fichier venant d'un .zip créé sur Mac (Finder « Compresser », ditto) :
 * ces outils écrivent les noms en UTF-8 SANS le signaler, et fflate les lit alors en latin-1
 * (« privé » devient « privÃ© »). Si le nom, relu en UTF-8, est valide, c'est le bon.
 */
export function fixZipName(name) {
  if (!/[\u0080-\u00ff]/.test(name) || /[^\u0000-\u00ff]/.test(name)) return name;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(name, (c) => c.charCodeAt(0)));
  } catch {
    return name; // vrai nom latin-1 (ancien zip Windows) : on le garde tel quel
  }
}

/** Les fichiers qu'il faut vraiment lire (les autres sont seulement nommés dans le rapport). */
export const isNoteFile = (path) => /\.(md|markdown)$/i.test(path);

/**
 * Dates de modification des fichiers d'un .zip : Map(nom → millisecondes).
 * fflate ne les donne pas : on lit le « répertoire central » à la fin de l'archive.
 * On préfère l'horodatage « UT » (heure exacte, ajouté par macOS) ; sinon la date
 * au format DOS (heure locale, à 2 secondes près).
 */
export function zipModTimes(bytes) {
  const times = new Map();
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return times;
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const utf8 = new TextDecoder('utf-8');
  // Vrai latin-1, octet par octet, comme fflate (le décodeur « latin1 » du navigateur est en fait du Windows-1252).
  const latin1 = { decode: (b) => Array.from(b, (c) => String.fromCharCode(c)).join('') };
  for (let k = 0; k < count && p + 46 <= bytes.length; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const flags = dv.getUint16(p + 8, true);
    const time = dv.getUint16(p + 12, true);
    const date = dv.getUint16(p + 14, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const nameBytes = bytes.subarray(p + 46, p + 46 + nameLen);
    const name = (flags & 0x800 ? utf8 : latin1).decode(nameBytes);
    let ms = new Date(
      (date >> 9) + 1980, ((date >> 5) & 15) - 1, date & 31,
      time >> 11, (time >> 5) & 63, (time & 31) * 2,
    ).getTime();
    // Champ supplémentaire « UT » (0x5455) : date exacte en secondes depuis 1970
    let e = p + 46 + nameLen;
    const end = e + extraLen;
    while (e + 4 <= end) {
      const id = dv.getUint16(e, true);
      const size = dv.getUint16(e + 2, true);
      if (id === 0x5455 && size >= 5 && dv.getUint8(e + 4) & 1) ms = dv.getUint32(e + 5, true) * 1000;
      e += 4 + size;
    }
    times.set(name, ms);
    p += 46 + nameLen + extraLen + commentLen;
  }
  return times;
}

/**
 * Lit des fichiers choisis par l'utilisateur (fichiers .md, .zip, ou tout un dossier).
 * @param files [{ name, bytes: Uint8Array, mtime? }]  name peut contenir des dossiers (« Coffre/01 Projets/Plan.md »)
 * @returns { notes: [{ title, content, folder, path, mtime }], ignored: [{ path, reason }] }
 */
export function readFiles(files) {
  const found = [];
  const ignored = [];
  const add = (path, bytes, mtime) => {
    if (path.endsWith('/')) return; // simple dossier dans le .zip
    const c = classifyPath(path);
    if (c.title) found.push({ title: c.title, content: decode(bytes), path: path.normalize('NFC'), mtime: mtime || null });
    else ignored.push({ path, reason: c.reason });
  };
  for (const { name, bytes, mtime } of files) {
    // On n'ouvre que les .zip choisis directement. Un .zip rangé DANS un coffre
    // (chemin avec « / ») est une pièce jointe : il est ignoré, pas importé.
    if (/\.zip$/i.test(name) && !name.includes('/')) {
      let entries;
      const skipped = [];
      try {
        // On ne décompresse que les notes : images, PDF… sont seulement listés.
        entries = unzipSync(bytes, {
          filter: (f) => (isNoteFile(f.name) && !classifyPath(fixZipName(f.name)).reason) || (skipped.push(f.name), false),
        });
      } catch {
        ignored.push({ path: name, reason: 'archive .zip illisible' });
        continue;
      }
      const times = zipModTimes(bytes);
      for (const path of skipped) add(fixZipName(path), null);
      for (const [path, data] of Object.entries(entries)) add(fixZipName(path), data, times.get(path));
    } else {
      add(name, bytes, mtime);
    }
  }
  // Le dossier de chaque note, sans le dossier « racine » du coffre lui-même
  // (« Mon coffre/01 Projets/Plan.md » → dossier « 01 Projets »).
  const root = commonRoot(found.map((n) => n.path));
  for (const n of found) {
    const parts = n.path.split('/').slice(root ? 1 : 0, -1);
    n.folder = parts.map((p) => p.trim()).filter(Boolean).join('/');
    n.path = root ? n.path.slice(root.length + 1) : n.path;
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
    [...fileList].map(async (f) => {
      // Dossier choisi : « Mon coffre/01 Projets/Plan.md » ; fichier seul : « Plan.md »
      const name = f.webkitRelativePath || f.name;
      // On ne lit que les notes et les .zip choisis directement (pas les images ni les PDF du coffre).
      const needed = isNoteFile(name) || (/\.zip$/i.test(name) && !name.includes('/'));
      return { name, mtime: f.lastModified, bytes: needed ? new Uint8Array(await f.arrayBuffer()) : null };
    }),
  );
}
