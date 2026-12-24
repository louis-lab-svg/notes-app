// Affiche les notes dans la barre latérale, rangées en dossiers repliables.
import { buildTree, ancestors, countNotes } from '../core/tree.js';

/**
 * @param listEl     l'élément <ul> de la barre latérale
 * @param notes      toutes les notes
 * @param currentId  la note ouverte (mise en avant, et ses dossiers ouverts)
 * @param openFolders Set des chemins de dossiers ouverts (modifié quand on ouvre/ferme)
 */
export function renderNoteList(listEl, notes, currentId, openFolders) {
  const current = notes.find((n) => n.id === currentId);
  for (const path of ancestors(current?.folder)) openFolders.add(path);

  const noteItem = (note) => {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = `#/n/${note.id}`;
    a.textContent = note.title;
    a.title = note.folder ? `${note.folder}/${note.title}` : note.title;
    if (note.id === currentId) {
      a.classList.add('active');
      a.setAttribute('aria-current', 'page');
    }
    li.append(a);
    return li;
  };

  const folderItem = (node) => {
    const li = document.createElement('li');
    li.className = 'folder';
    const details = document.createElement('details');
    details.dataset.path = node.path;
    details.open = openFolders.has(node.path);
    const summary = document.createElement('summary');
    const name = document.createElement('span');
    name.className = 'folder-name';
    name.textContent = node.name;
    const count = document.createElement('span');
    count.className = 'folder-count';
    count.textContent = countNotes(node);
    summary.append(name, count);
    details.append(summary, children(node));
    li.append(details);
    return li;
  };

  const children = (node) => {
    const ul = document.createElement('ul');
    ul.append(...node.folders.map(folderItem), ...node.notes.map(noteItem));
    return ul;
  };

  const tree = buildTree(notes);
  listEl.replaceChildren(...tree.folders.map(folderItem), ...tree.notes.map(noteItem));
  // Garde la note ouverte visible dans la liste
  listEl.querySelector('a.active')?.scrollIntoView({ block: 'nearest' });
}
