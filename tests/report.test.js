import { describe, it, expect } from 'vitest';
import { unresolvedLinks, groupByReason } from '../src/io/report.js';

// Fausses notes qui imitent un coffre Obsidian
const notes = [
  { title: 'Accueil', path: 'Accueil.md', content: 'Voir [[Projets]], [[Carte.canvas|la carte]] et [[Absente]].' },
  { title: 'Projets', path: '01 Projets/Projets.md', content: '[[Tableau.base]] · [[01 Projets/Projets]] · `[[dans du code]]`' },
];
const ignored = [
  { path: 'Carte.canvas', reason: 'pas une note (.canvas)' },
  { path: '.obsidian/app.json', reason: 'fichier caché (réglages Obsidian, fichiers système du Mac)' },
];

describe('rapport des liens introuvables', () => {
  const broken = unresolvedLinks(notes, ignored);

  it('trouve chaque lien cassé avec sa raison', () => {
    expect(broken).toEqual([
      { from: 'Accueil.md', target: 'Carte.canvas', reason: 'vise un fichier non importé (Carte.canvas)' },
      { from: 'Accueil.md', target: 'Absente', reason: 'aucune note de ce nom dans le coffre' },
      { from: '01 Projets/Projets.md', target: 'Tableau.base', reason: 'vise un fichier .base absent du coffre' },
    ]);
  });

  it('accepte les liens avec un chemin de dossier et ignore le code', () => {
    expect(broken.some((b) => b.target.includes('Projets/Projets'))).toBe(false);
    expect(broken.some((b) => b.target === 'dans du code')).toBe(false);
  });

  it('regroupe par raison', () => {
    const g = groupByReason(broken);
    expect(g.get('aucune note de ce nom dans le coffre')).toHaveLength(1);
    expect(g.size).toBe(3);
  });
});
