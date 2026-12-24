// Fusion d'un import (coffre Obsidian, .zip, fichiers .md) avec les notes déjà dans l'appli.
// Logique pure, testée dans tests/merge.test.js.
//
// Règles :
//  • on retrouve une note par son chemin dans le coffre, sinon par son titre → jamais de doublon ;
//  • les notes de l'appli absentes de l'import ne sont JAMAIS touchées ;
//  • chaque note importée retient son origine : source = { path, mtime, hash } (hash = empreinte du texte importé) ;
//  • si la note n'a pas été modifiée dans l'appli depuis l'import → la version du fichier la remplace ;
//  • si elle a été modifiée dans l'appli ET que le fichier a aussi changé → la plus récente gagne.
import { titleKey, findByTitle } from '../core/notes.js';

/** Empreinte courte d'un texte (FNV-1a 32 bits) : sert seulement à savoir s'il a changé. */
export function hashText(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0') + ':' + text.length;
}

/**
 * @param existing  notes de l'appli [{ id, title, content, folder, updatedAt, source? }]
 * @param imported  notes lues [{ title, content, folder, path, mtime? }]
 * @returns {
 *   create:    [n]                                   nouvelles notes
 *   update:    [{ note, n, why }]                    notes de l'appli à remplacer par le fichier
 *   unchanged: [{ note, n }]                         identiques (seule l'origine est mise à jour)
 *   keep:      [{ note, n, why }]                    la version de l'appli est gardée
 * }
 */
export function planMerge(existing, imported) {
  const byPath = new Map();
  for (const note of existing) if (note.source?.path) byPath.set(titleKey(note.source.path), note);
  const used = new Set();
  const plan = { create: [], update: [], unchanged: [], keep: [] };

  for (const n of imported) {
    let note = byPath.get(titleKey(n.path || ''));
    if (!note || used.has(note.id)) note = findByTitle(existing, n.title);
    if (!note || used.has(note.id)) {
      plan.create.push(n);
      continue;
    }
    used.add(note.id);

    const fileHash = hashText(n.content);
    const sameText = note.content === n.content;
    const sameName = note.title === n.title && (note.folder || '') === (n.folder || '');
    if (sameText && sameName) {
      plan.unchanged.push({ note, n });
      continue;
    }
    if (sameText) {
      plan.update.push({ note, n, why: 'déplacée ou renommée dans le coffre' });
      continue;
    }
    // Modifiée dans l'appli ? = son texte ne correspond plus à ce qui avait été importé.
    const editedInApp = !note.source || note.source.hash !== hashText(note.content);
    // Modifiée dans le coffre ? = le fichier n'est plus celui importé la dernière fois.
    const changedInVault = !note.source || note.source.hash !== fileHash;

    if (!editedInApp) {
      plan.update.push({ note, n, why: 'modifiée dans le coffre' });
    } else if (!changedInVault) {
      plan.keep.push({ note, n, why: 'modifiée seulement dans l’appli' });
    } else if (n.mtime && n.mtime > (note.updatedAt || 0)) {
      plan.update.push({ note, n, why: 'modifiée des deux côtés, la version du coffre est plus récente' });
    } else {
      plan.keep.push({
        note,
        n,
        why: n.mtime
          ? 'modifiée des deux côtés, la version de l’appli est plus récente'
          : 'modifiée des deux côtés, date du fichier inconnue : la version de l’appli est gardée',
      });
    }
  }
  return plan;
}

/** L'origine à retenir pour une note importée. */
export function sourceOf(n) {
  return { path: n.path || `${n.title}.md`, mtime: n.mtime || null, hash: hashText(n.content) };
}
