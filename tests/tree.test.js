import { describe, it, expect } from 'vitest';
import { buildTree, ancestors, countNotes } from '../src/core/tree.js';

// Fausses notes rangées comme dans un coffre PARA
const notes = [
  { id: '1', title: 'Accueil', folder: '' },
  { id: '2', title: 'Plan', folder: '01 Projets' },
  { id: '3', title: 'Bourse', folder: '03 Ressources/Finances' },
  { id: '4', title: 'Action', folder: '03 Ressources/Finances' },
  { id: '5', title: 'Guide', folder: '99 Système' },
  { id: '6', title: 'Sans dossier (ancienne note)' }, // notes créées avant les dossiers
  { id: '7', title: 'Index', folder: '03 Ressources' },
  { id: '8', title: 'Note 10', folder: '10 Divers' },
  { id: '9', title: 'Note 2', folder: '2 Divers' },
];

describe('arborescence', () => {
  const tree = buildTree(notes);

  it('dossiers d’abord (ordre naturel : 2 avant 10), puis les notes de la racine', () => {
    expect(tree.folders.map((f) => f.name)).toEqual(['01 Projets', '2 Divers', '03 Ressources', '10 Divers', '99 Système']);
    expect(tree.notes.map((n) => n.title)).toEqual(['Accueil', 'Sans dossier (ancienne note)']);
  });

  it('sous-dossiers imbriqués, notes triées dans chaque dossier', () => {
    const res = tree.folders.find((f) => f.name === '03 Ressources');
    expect(res.notes.map((n) => n.title)).toEqual(['Index']);
    expect(res.folders.map((f) => f.path)).toEqual(['03 Ressources/Finances']);
    expect(res.folders[0].notes.map((n) => n.title)).toEqual(['Action', 'Bourse']);
  });

  it('compte les notes d’un dossier, sous-dossiers compris', () => {
    expect(countNotes(tree.folders.find((f) => f.name === '03 Ressources'))).toBe(3);
    expect(countNotes(tree)).toBe(notes.length);
  });

  it('dossiers parents à ouvrir pour montrer une note', () => {
    expect(ancestors('03 Ressources/Finances/Actions')).toEqual([
      '03 Ressources', '03 Ressources/Finances', '03 Ressources/Finances/Actions',
    ]);
    expect(ancestors('')).toEqual([]);
    expect(ancestors(undefined)).toEqual([]);
  });
});
