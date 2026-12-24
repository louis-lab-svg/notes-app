// Démarrage de l'appli et navigation entre les écrans.
//
// Adresses (la partie après # dans la barre d'adresse) :
//   #/n/<id>   → ouvre une note
//   #/graphe   → la vue graphe
// Utiliser l'adresse permet au bouton « retour » du téléphone de fonctionner.
import 'katex/dist/katex.min.css'; // mise en forme des formules (polices incluses, marche hors connexion)
import './style.css';
import { store, requestPersistence } from './storage/store.js';
import { createNote, cleanTitle, findByTitle, uniqueTitle } from './core/notes.js';
import { renderMarkdown } from './core/markdown.js';
import { toggleTask } from './core/tasks.js';
import { getBacklinks, renameLinks, buildGraph } from './core/links.js';
import { renderNoteList } from './ui/sidebar.js';
import { renderBacklinks } from './ui/backlinks.js';
import { showGraph, fitGraph } from './ui/graph.js';
import { buildZip, saveZip, loadFileList, readFiles } from './io/zip.js';
import { planMerge, sourceOf } from './io/merge.js';

const $ = (id) => document.getElementById(id);
const el = {
  app: $('app'),
  list: $('note-list'),
  title: $('note-title'),
  editor: $('editor'),
  preview: $('preview'),
  backlinks: $('backlinks'),
  btnEdit: $('btn-edit'),
  btnRead: $('btn-read'),
  topbarTitle: $('topbar-title'),
  views: { note: $('view-note'), graph: $('view-graph'), empty: $('view-empty') },
};

const state = {
  notes: [], // toutes les notes, gardées en mémoire
  current: null, // la note ouverte
  dirty: false, // vrai si la note ouverte a des modifications pas encore enregistrées
  mode: readSetting('mode', 'edit'), // 'edit' ou 'read'
  openFolders: new Set(readJson('openFolders', [])), // dossiers ouverts dans la barre latérale
};

// ---------- Réglages mémorisés (petites préférences, pas les notes) ----------
function readSetting(key, fallback) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}
function readJson(key, fallback) {
  try {
    return JSON.parse(readSetting(key, 'null')) ?? fallback;
  } catch {
    return fallback;
  }
}
function writeSetting(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* navigation privée : tant pis */
  }
}

// ---------- Enregistrement automatique ----------
let saveTimer = null;

function scheduleSave() {
  state.dirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, 500);
}

async function flushSave() {
  clearTimeout(saveTimer);
  if (!state.current || !state.dirty) return;
  state.dirty = false;
  await store.put(state.current);
}

// ---------- Actions sur les notes ----------
async function newNote(title = uniqueTitle(state.notes), { open = true } = {}) {
  const note = createNote(title);
  state.notes.push(note);
  if (open) {
    // On affiche tout de suite la nouvelle note, pour que ce qu'on tape aille bien dedans.
    await flushSave();
    state.mode = 'edit';
    showNote(note);
    goTo(note.id);
  }
  await store.put(note);
  refreshSidebar();
  return note;
}

async function renameCurrent(rawTitle) {
  const note = state.current;
  const title = cleanTitle(rawTitle);
  if (!title || title === note.title) {
    el.title.value = note.title;
    return;
  }
  const existing = findByTitle(state.notes, title);
  if (existing && existing.id !== note.id) {
    alert(`Une note « ${existing.title} » existe déjà.`);
    el.title.value = note.title;
    return;
  }
  // Met à jour les [[liens]] de toutes les notes qui pointaient vers l'ancien titre.
  const oldTitle = note.title;
  note.title = title;
  const changed = [note];
  for (const other of state.notes) {
    const updated = renameLinks(other.content, oldTitle, title);
    if (updated !== other.content) {
      other.content = updated;
      if (other !== note) changed.push(other);
    }
  }
  await Promise.all(changed.map((n) => store.put(n)));
  state.dirty = false;
  showNote(note);
}

/** Ouvre la note qui a ce titre ; la crée si elle n'existe pas encore. */
async function openByTitle(rawTitle) {
  const existing = findByTitle(state.notes, rawTitle);
  if (existing) return goTo(existing.id);
  const title = cleanTitle(rawTitle);
  if (title) await newNote(title);
}

async function deleteCurrent() {
  const note = state.current;
  if (!note || !confirm(`Supprimer définitivement « ${note.title} » ?`)) return;
  clearTimeout(saveTimer);
  state.dirty = false;
  state.notes = state.notes.filter((n) => n.id !== note.id);
  state.current = null;
  await store.remove(note.id);
  refreshSidebar();
  location.hash = ''; // retourne à l'accueil (dernière note modifiée)
}

// ---------- Export / import ----------
async function exportNotes() {
  await flushSave();
  if (!state.notes.length) return alert('Aucune note à exporter.');
  await saveZip(buildZip(state.notes));
}

async function importFiles(fileList) {
  closeSidebar();
  showImportReport({ busy: true });
  let read;
  try {
    read = readFiles(await loadFileList(fileList));
  } catch (e) {
    showImportReport({ error: `Lecture impossible : ${e.message}` });
    return;
  }
  const { notes: imported, ignored } = read;
  if (!imported.length) {
    showImportReport({ error: 'Aucune note trouvée. Choisissez un dossier, des fichiers .md ou un fichier .zip.', ignored });
    return;
  }
  await flushSave();
  const plan = planMerge(state.notes, imported);
  const now = Date.now();
  const changed = [];
  for (const n of plan.create) {
    const note = createNote(n.title, n.content, n.folder);
    note.source = sourceOf(n);
    note.updatedAt = now;
    state.notes.push(note);
    changed.push(note);
  }
  for (const { note, n } of plan.update) {
    // Le titre suit le fichier ; les [[liens]] restent valables car on garde le même titre
    // sauf renommage dans le coffre (les autres notes du coffre arrivent déjà à jour).
    Object.assign(note, { title: n.title, content: n.content, folder: n.folder, source: sourceOf(n), updatedAt: now });
    changed.push(note);
  }
  for (const { note, n } of plan.unchanged) {
    // Même texte : on retient seulement l'origine (pour les prochains réimports), sans changer la date.
    note.source = sourceOf(n);
    changed.push(note);
  }
  await store.putMany(changed);
  showImportReport({ plan, ignored });
  if (state.current) showNote(state.current);
  else route();
  refreshSidebar();
}

/** Fenêtre de récapitulatif de l'import. */
function showImportReport({ busy, error, plan, ignored = [] }) {
  const dlg = $('import-report');
  const body = $('import-report-body');
  const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const section = (title, items, line, open = false) =>
    items.length
      ? `<details${open ? ' open' : ''}><summary>${title} : <strong>${items.length}</strong></summary><ul>${items
          .slice(0, 300)
          .map((x) => `<li>${line(x)}</li>`)
          .join('')}${items.length > 300 ? `<li>… et ${items.length - 300} autre(s)</li>` : ''}</ul></details>`
      : `<p class="muted">${title} : 0</p>`;
  if (busy) body.innerHTML = '<p>Lecture des fichiers…</p>';
  else if (error) body.innerHTML = `<p>${esc(error)}</p>` + section('Fichiers ignorés', ignored, (i) => `${esc(i.path)} — ${esc(i.reason)}`);
  else {
    body.innerHTML =
      section('Notes ajoutées', plan.create, (n) => esc(n.path || n.title)) +
      section('Notes mises à jour', plan.update, (u) => `${esc(u.n.path || u.n.title)} — ${esc(u.why)}`) +
      section('Notes déjà à jour', plan.unchanged, (u) => esc(u.n.path || u.n.title)) +
      section('Gardées telles quelles (version de l’appli)', plan.keep, (k) => `${esc(k.note.title)} — ${esc(k.why)}`, true) +
      section('Fichiers ignorés', ignored, (i) => `${esc(i.path)} — ${esc(i.reason)}`) +
      '<p class="muted">Les notes de l’appli absentes de l’import ne sont jamais supprimées.</p>';
  }
  $('import-report-close').hidden = Boolean(busy);
  if (!dlg.open) dlg.showModal();
}

// ---------- Affichage ----------
function showView(name) {
  for (const [key, view] of Object.entries(el.views)) view.hidden = key !== name;
}

function refreshSidebar() {
  renderNoteList(el.list, state.notes, state.current?.id, state.openFolders);
  writeSetting('openFolders', JSON.stringify([...state.openFolders]));
}

function setMode(mode) {
  state.mode = mode;
  writeSetting('mode', mode);
  el.btnEdit.classList.toggle('active', mode === 'edit');
  el.btnRead.classList.toggle('active', mode === 'read');
  el.editor.hidden = mode !== 'edit';
  el.preview.hidden = mode !== 'read';
  if (mode === 'read') renderPreview();
}

function renderPreview() {
  if (!state.current) return;
  const exists = (title) => Boolean(findByTitle(state.notes, title));
  el.preview.innerHTML = renderMarkdown(state.current.content, exists, state.notes);
  // Les cases à cocher sont désactivées par défaut : on les rend cliquables.
  el.preview.querySelectorAll('input[type="checkbox"]').forEach((box, i) => {
    box.disabled = false;
    box.dataset.index = i;
  });
}

function showNote(note) {
  state.current = note;
  el.title.value = note.title;
  el.editor.value = note.content;
  el.topbarTitle.textContent = note.title;
  showView('note');
  setMode(state.mode);
  renderBacklinks(el.backlinks, getBacklinks(state.notes, note));
  refreshSidebar();
}

function showGraphView() {
  el.topbarTitle.textContent = 'Graphe';
  showView('graph');
  const lastId = state.current?.id;
  showGraph($('graph'), buildGraph(state.notes), lastId, (node) => {
    if (node.missing) openByTitle(node.name);
    else goTo(node.id);
  });
  refreshSidebar();
}

function showEmpty() {
  state.current = null;
  el.topbarTitle.textContent = 'Notes';
  showView('empty');
  refreshSidebar();
}

// ---------- Navigation ----------
function goTo(id) {
  location.hash = `#/n/${id}`;
}

async function route() {
  await flushSave();
  closeSidebar();
  const hash = location.hash;
  if (hash === '#/graphe') return showGraphView();

  const match = hash.match(/^#\/n\/(.+)$/);
  if (match) {
    const note = state.notes.find((n) => n.id === decodeURIComponent(match[1]));
    // Si cette note est déjà affichée, on ne la réaffiche pas (ça effacerait une saisie en cours).
    if (note && note === state.current && !el.views.note.hidden) return refreshSidebar();
    if (note) return showNote(note);
  }

  // Par défaut : la dernière note modifiée, ou l'écran vide.
  const recent = [...state.notes].sort((a, b) => b.updatedAt - a.updatedAt)[0];
  if (recent) location.replace(`#/n/${recent.id}`);
  else showEmpty();
}

// ---------- Barre latérale sur téléphone ----------
function openSidebar() {
  el.app.classList.add('sidebar-open');
}
function closeSidebar() {
  el.app.classList.remove('sidebar-open');
}

// ---------- Branchements des boutons ----------
function bindEvents() {
  $('btn-new').addEventListener('click', () => newNote());
  $('btn-new-empty').addEventListener('click', () => newNote());
  $('btn-delete').addEventListener('click', deleteCurrent);
  $('btn-graph').addEventListener('click', () => {
    if (location.hash === '#/graphe') closeSidebar();
    else location.hash = '#/graphe';
  });
  $('btn-fit').addEventListener('click', fitGraph);
  $('btn-export').addEventListener('click', exportNotes);
  $('btn-import').addEventListener('click', () => $('import-input').click());
  $('import-input').addEventListener('change', async (e) => {
    await importFiles(e.target.files);
    e.target.value = ''; // permet de réimporter le même fichier
  });
  // « Importer un coffre » : choisir directement le dossier du coffre (ordinateur seulement ;
  // l'iPhone ne sait pas choisir un dossier → on y importe le coffre en .zip avec « Importer »).
  const canPickFolder = 'webkitdirectory' in document.createElement('input') && !matchMedia('(pointer: coarse)').matches;
  $('btn-import-vault').hidden = !canPickFolder;
  $('btn-import-vault').addEventListener('click', () => $('vault-input').click());
  $('vault-input').addEventListener('change', async (e) => {
    await importFiles(e.target.files);
    e.target.value = '';
  });
  $('import-report-close').addEventListener('click', () => $('import-report').close());
  $('btn-menu').addEventListener('click', openSidebar);
  $('backdrop').addEventListener('click', closeSidebar);
  // Toucher une note dans la liste referme le menu (même si c'est la note déjà ouverte).
  el.list.addEventListener('click', (e) => e.target.closest('a') && closeSidebar());
  // Ouvrir / fermer un dossier : on s'en souvient (l'événement « toggle » ne remonte pas, d'où `true`).
  el.list.addEventListener(
    'toggle',
    (e) => {
      const path = e.target.dataset?.path;
      if (path === undefined) return;
      if (e.target.open) state.openFolders.add(path);
      else state.openFolders.delete(path);
      writeSetting('openFolders', JSON.stringify([...state.openFolders]));
    },
    true,
  );
  el.btnEdit.addEventListener('click', () => setMode('edit'));
  el.btnRead.addEventListener('click', () => setMode('read'));

  el.editor.addEventListener('input', () => {
    state.current.content = el.editor.value;
    scheduleSave();
  });

  el.title.addEventListener('change', () => renameCurrent(el.title.value));
  el.title.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') el.title.blur();
    if (e.key === 'Escape') {
      el.title.value = state.current.title;
      el.title.blur();
    }
  });

  el.preview.addEventListener('click', (e) => {
    const box = e.target.closest('input[type="checkbox"]');
    if (box) {
      state.current.content = toggleTask(state.current.content, Number(box.dataset.index));
      el.editor.value = state.current.content;
      scheduleSave();
      renderPreview();
      return;
    }
    const wikilink = e.target.closest('a.wikilink');
    if (wikilink) {
      e.preventDefault();
      openByTitle(wikilink.dataset.target);
      return;
    }
    const link = e.target.closest('a[href^="http"]');
    if (link) {
      e.preventDefault();
      window.open(link.href, '_blank', 'noopener');
    }
  });

  window.addEventListener('hashchange', route);
  // Enregistre tout de suite si on quitte l'appli ou change d'onglet.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushSave();
  });
  window.addEventListener('pagehide', flushSave);
}

async function init() {
  state.notes = await store.list();
  requestPersistence();
  bindEvents();
  route();
}

init();
