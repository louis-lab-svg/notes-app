import { describe, it, expect } from 'vitest';
import { splitFrontmatter, parseYaml, tagsOf } from '../src/core/frontmatter.js';
import { toHtml } from '../src/core/markdown.js';

// Fausse note qui imite le format des notes du coffre (aucune vraie note ici).
const NOTE = `---
type: cours
domaine: études
auteur: claude
confiance: haute
revoir_le: 2027-02-01
moodle: https://exemple.org/cours?id=1
hub: "[[Études]]"
tags: [cours, maths/analyse]
date: {{date}}
vide:
---
# Titre de la note

Du texte.`;

describe('propriétés : lecture', () => {
  const fm = splitFrontmatter(NOTE);

  it('sépare les propriétés du corps de la note', () => {
    expect(fm.error).toBe(false);
    expect(fm.body).toBe('# Titre de la note\n\nDu texte.');
    expect(fm.props.map((p) => p.key)).toEqual([
      'type', 'domaine', 'auteur', 'confiance', 'revoir_le', 'moodle', 'hub', 'tags', 'date', 'vide',
    ]);
  });

  it('lit textes, guillemets, listes, valeurs vides et modèles {{date}}', () => {
    const get = (k) => fm.props.find((p) => p.key === k).value;
    expect(get('revoir_le')).toBe('2027-02-01');
    expect(get('hub')).toBe('[[Études]]');
    expect(get('tags')).toEqual(['cours', 'maths/analyse']);
    expect(get('date')).toBe('{{date}}');
    expect(get('vide')).toBe('');
  });

  it('lit les listes à tirets, les guillemets avec virgule et les commentaires', () => {
    const { props, error } = parseYaml('aliases:\n  - Analyse\n  - "Maths, partie 1"\ntags: [a, "b, c"] # commentaire\ntitre: \'L\'\'été\'');
    expect(error).toBe(false);
    expect(props).toEqual([
      { key: 'aliases', value: ['Analyse', 'Maths, partie 1'] },
      { key: 'tags', value: ['a', 'b, c'] },
      { key: 'titre', value: "L'été" },
    ]);
  });

  it('note sans propriétés : rien ne change', () => {
    expect(splitFrontmatter('# Juste un titre\n---\nfin')).toEqual({
      raw: null, body: '# Juste un titre\n---\nfin', props: null, error: false,
    });
    // « --- » ouvert mais jamais fermé : ce n'est pas un bloc de propriétés
    expect(splitFrontmatter('---\nune ligne').props).toBeNull();
  });

  it('accepte les fins de ligne Windows et un bloc vide', () => {
    expect(splitFrontmatter('---\r\ntype: x\r\n---\r\nCorps').props).toEqual([{ key: 'type', value: 'x' }]);
    expect(splitFrontmatter('---\n---\nCorps').body).toBe('Corps');
  });

  it('signale un YAML qu’il ne comprend pas au lieu d’inventer', () => {
    expect(parseYaml('type: ok\n  ligne bizarre en retrait\n: sans clé').error).toBe(true);
  });

  it('trouve les tags (liste, texte, avec ou sans #)', () => {
    expect(tagsOf([{ key: 'tags', value: ['#a', 'b'] }, { key: 'tag', value: 'c d' }])).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('propriétés : affichage', () => {
  const html = toHtml(NOTE, (t) => t === 'Études');

  it('affiche un bloc Propriétés repliable, pas de grand titre parasite', () => {
    expect(html.startsWith('<details class="props" open><summary>Propriétés <small>(10)</small>')).toBe(true);
    expect(html).not.toMatch(/<h2>type:/);
    expect(html).not.toMatch(/<hr>/);
    expect(html).toContain('<h1>Titre de la note</h1>');
  });

  it('tags en pastilles, liens [[ ]] et adresses web cliquables, valeur vide signalée', () => {
    expect(html).toContain('<span class="tag">#cours</span> <span class="tag">#maths/analyse</span>');
    expect(html).toContain('class="wikilink" data-target="Études"');
    expect(html).toContain('<a href="https://exemple.org/cours?id=1">');
    expect(html).toContain('<th scope="row">vide</th><td><span class="empty-value">vide</span>');
  });

  it('montre le YAML tel quel s’il est illisible', () => {
    const out = toHtml('---\ntype: ok\n  ligne bizarre\n---\nCorps');
    expect(out).toContain('format non reconnu');
    expect(out).toContain('<pre><code>type: ok\n  ligne bizarre</code></pre>');
  });

  it('une note sans propriétés s’affiche comme avant', () => {
    expect(toHtml('# A\n\nB')).toBe('<h1>A</h1>\n<p>B</p>\n');
  });
});
