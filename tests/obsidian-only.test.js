import { describe, it, expect } from 'vitest';
import { toHtml } from '../src/core/markdown.js';
import { parseQuery, runQuery, noteTags } from '../src/core/query.js';
import { linkTargets, buildGraph, fileExtension } from '../src/core/links.js';

// Fausses notes au format du coffre
const notes = [
  { id: '1', title: 'Capture', folder: '00 Inbox', content: '---\ntags: [inbox]\n---\nIdée rapide' },
  { id: '2', title: 'À revoir', folder: '03 Ressources', content: '---\ntags: [concept]\n---\nTexte #a-revoir et `#pas-un-tag`' },
  { id: '3', title: 'Trade BTC', folder: '04 Journal/Trades', content: '---\ntags: [trade, crypto/btc]\nactif: BTC\n---\n# #titre-pas-tag' },
  { id: '4', title: 'Trade SOL', folder: '04 Journal/Trades', content: '---\ntags: [trade]\nactif: "SOL"\n---\n' },
];

describe('liens vers des fichiers que l’appli n’importe pas', () => {
  it('[[Carte.canvas|texte]] → étiquette, pas de lien qui créerait une note vide', () => {
    const h = toHtml('Carte : [[Carte du réseau.canvas|Carte du réseau]]');
    expect(h).not.toContain('class="wikilink');
    expect(h).toContain('class="file-link"');
    expect(h).toContain('Carte du réseau <small>(.canvas, à ouvrir dans Obsidian)</small>');
  });

  it('![[Tableau.base]] → encadré « contenu intégré »', () => {
    const h = toHtml('![[Tableau du cerveau.base]]');
    expect(h).toContain('class="file-link embed"');
    expect(h).toContain('Contenu intégré « Tableau du cerveau.base »');
  });

  it('ni dans le graphe ni dans les mentions liées ; [[Note.md]] vise « Note »', () => {
    expect(linkTargets('[[A.canvas]] [[B.base]] [[photo.png]] [[Note.md]] [[v1.2 notes]]')).toEqual(['Note', 'v1.2 notes']);
    expect(buildGraph([{ id: 'x', title: 'X', content: '[[Carte.canvas]]' }]).nodes).toHaveLength(1);
    expect(fileExtension('Rapport.PDF')).toBe('pdf');
    expect(fileExtension('Version 1.2')).toBeNull();
  });
});

describe('liens file:// (dossiers du Mac)', () => {
  it('affichés comme chemin, non cliquables, avec une explication', () => {
    const h = toHtml('Dossier : [📁 1 - Cours](file:///Users/test/Downloads/Cours/1%20-%20Cours)');
    expect(h).not.toContain('<a ');
    expect(h).toContain('title="/Users/test/Downloads/Cours/1 - Cours"');
    expect(h).toContain('dossier du Mac, à ouvrir dans le Finder');
  });

  it('les liens web restent des liens', () => {
    expect(toHtml('[site](https://exemple.org)')).toContain('<a href="https://exemple.org">site</a>');
  });
});

describe('recherches intégrées ```query', () => {
  it('lit path:, tag:, [propriété:valeur], expressions et mots', () => {
    expect(parseQuery('path:"00 Inbox"').terms).toEqual([{ op: 'path', value: '00 Inbox' }]);
    expect(parseQuery('tag:#trade [actif:SOL]').terms).toEqual([
      { op: 'tag', value: 'trade' },
      { op: 'prop', key: 'actif', value: 'SOL' },
    ]);
    expect(parseQuery('"idée rapide" bourse').terms).toEqual([
      { op: 'text', value: 'idée rapide' },
      { op: 'text', value: 'bourse' },
    ]);
  });

  it('signale ce qu’elle ne comprend pas au lieu de donner de faux résultats', () => {
    expect(parseQuery('tag:#a OR tag:#b').unsupported).toBe('OR');
    expect(parseQuery('-path:Archives').unsupported).toBe('-path:Archives');
    expect(parseQuery('line:(x y)').unsupported).toBeTruthy();
  });

  it('tags : propriété + #tags du texte, sous-tags compris ; pas dans le code ni les titres', () => {
    expect(noteTags(notes[1].content)).toEqual(['concept', 'a-revoir']);
    expect(noteTags(notes[2].content)).toEqual(['trade', 'crypto/btc']);
    expect(runQuery('tag:#crypto', notes).results.map((n) => n.title)).toEqual(['Trade BTC']);
  });

  it('résultats des requêtes du coffre', () => {
    const titles = (q) => runQuery(q, notes).results.map((n) => n.title);
    expect(titles('path:"00 Inbox"')).toEqual(['Capture']);
    expect(titles('tag:#a-revoir')).toEqual(['À revoir']);
    expect(titles('tag:#trade')).toEqual(['Trade BTC', 'Trade SOL']);
    expect(titles('tag:#trade [actif:SOL]')).toEqual(['Trade SOL']);
    expect(titles('tag:#inexistant')).toEqual([]);
  });

  it('affichage : liste de liens cliquables, ou message clair', () => {
    const h = toHtml('```query\npath:"04 Journal"\n```', () => true, notes);
    expect(h).toContain('2 résultat(s)');
    expect(h).toContain('data-target="Trade BTC"');
    expect(toHtml('```query\ntag:#rien\n```', () => true, notes)).toContain('Aucune note trouvée.');
    expect(toHtml('```query\na OR b\n```', () => true, notes)).toContain('Recherche non prise en charge');
    // Les autres blocs de code restent des blocs de code
    expect(toHtml('```bash\nls\n```')).toContain('<pre><code class="language-bash">ls');
  });
});
