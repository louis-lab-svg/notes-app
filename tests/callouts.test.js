import { describe, it, expect } from 'vitest';
import { toHtml, parseCallout } from '../src/core/markdown.js';
import { toggleTask } from '../src/core/tasks.js';

// Fausse note au format des notes du coffre (questions de rappel repliables, etc.)
const NOTE = `---
type: concept
tags: [test]
---
# Notion factice

> [!info] Définition
> Une **notion** inventée pour le test, liée à [[Autre notion]].

> [!question]- Quelle est la réponse ?
> La réponse cachée.

> [!example]+ Exemple déplié
> Visible tout de suite.

> [!warning]
> Sans titre.

> Une citation normale.
`;

describe('callouts : lecture de la première ligne', () => {
  it('type, repli et titre', () => {
    expect(parseCallout('[!question]- Quoi ?\nRéponse')).toEqual({
      type: 'question', kind: 'question', fold: '-', title: 'Quoi ?', body: 'Réponse',
    });
    expect(parseCallout('[!TIP]+').fold).toBe('+');
    expect(parseCallout('[!tip]').fold).toBeNull();
  });

  it('synonymes Obsidian et type inconnu', () => {
    expect(parseCallout('[!faq] x').kind).toBe('question');
    expect(parseCallout('[!caution] x').kind).toBe('warning');
    expect(parseCallout('[!important] x').kind).toBe('tip');
    expect(parseCallout('[!mon-type] x').kind).toBe('note');
  });

  it('une citation normale n’est pas un callout', () => {
    expect(parseCallout('Juste une citation')).toBeNull();
    expect(parseCallout('Texte [!note] au milieu')).toBeNull();
  });
});

describe('callouts : affichage', () => {
  const html = toHtml(NOTE);

  it('repliable « - » : fermé par défaut, réponse dans le contenu', () => {
    expect(html).toMatch(/<details class="callout" data-callout="question"><summary class="callout-title">.*Quelle est la réponse \?<\/span><\/summary><div class="callout-content"><p>La réponse cachée\.<\/p>/s);
  });

  it('repliable « + » : ouvert par défaut', () => {
    expect(html).toContain('<details class="callout" data-callout="example" open>');
  });

  it('non repliable : encadré simple, Markdown et [[liens]] dans le contenu', () => {
    expect(html).toMatch(/<div class="callout" data-callout="info"><div class="callout-title">.*Définition/s);
    expect(html).toContain('<strong>notion</strong>');
    expect(html).toContain('data-target="Autre notion"');
  });

  it('sans titre : titre par défaut = le type, comme Obsidian', () => {
    expect(html).toMatch(/data-callout="warning">.*<span class="callout-title-inner">Warning<\/span>/s);
  });

  it('plus aucun « [!type] » affiché en clair, et les citations normales restent des citations', () => {
    expect(html).not.toContain('[!');
    expect(html).toContain('<blockquote>\n<p>Une citation normale.</p>');
  });

  it('callouts imbriqués', () => {
    const out = toHtml('> [!note]+ Dehors\n> > [!question]- Dedans\n> > Réponse');
    expect(out).toMatch(/data-callout="note" open>.*<details class="callout" data-callout="question">.*Réponse/s);
  });

  it('les cases à cocher dans un callout gardent leur numéro (coche au bon endroit)', () => {
    const src = '- [ ] avant\n\n> [!todo]- Liste\n> - [ ] dedans\n\n- [ ] après';
    const boxes = toHtml(src).match(/type="checkbox"/g);
    expect(boxes).toHaveLength(3);
    // La 2e case affichée (index 1) est celle du callout
    expect(toggleTask(src, 1)).toContain('> - [x] dedans');
  });
});
