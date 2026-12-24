import { describe, it, expect } from 'vitest';
import { toHtml } from '../src/core/markdown.js';

// Nombre de formules dans le HTML (une formule centrée = un bloc .math-block)
const inlineCount = (h) => (h.match(/<span class="katex">/g) || []).length;
const blockCount = (h) => (h.match(/class="math-block"/g) || []).length;
// Le texte visible, sans la copie LaTeX cachée que KaTeX garde pour l'accessibilité
const visible = (h) => h.replace(/<annotation[\s\S]*?<\/annotation>/g, '').replace(/<[^>]+>/g, '');

describe('formules (règles d’Obsidian)', () => {
  it('formules dans le texte : $…$', () => {
    const h = toHtml('Prix $p_e,\\ p_t$ et $x_1 + x_2$.');
    expect(inlineCount(h)).toBe(2);
    expect(visible(h)).not.toContain('$');
  });

  it('les montants en dollars restent du texte', () => {
    for (const src of ['5 $ et 10 $', 'coût 10$ et 20$', '$a$1 n’est pas une formule', 'un \\$ seul']) {
      expect(inlineCount(toHtml(src))).toBe(0);
    }
  });

  it('formule centrée : $$…$$ sur plusieurs lignes ou dans une ligne', () => {
    expect(blockCount(toHtml('Avant\n\n$$\nS = Y - C - G\n$$\n\nAprès'))).toBe(1);
    expect(toHtml('texte $$a^2$$ fin')).toContain('class="katex-display"');
  });

  it('pas de Markdown à l’intérieur d’une formule (les _ ne deviennent pas de l’italique)', () => {
    const h = toHtml('$a_b + c_d$ et $\\%\\Delta$');
    expect(h).not.toContain('<em>');
    expect(inlineCount(h)).toBe(2);
  });

  it('dans un tableau et dans un titre de callout', () => {
    expect(inlineCount(toHtml('| $Q_d$ | quantité |\n|---|---|\n| $\\varepsilon_p$ | x |'))).toBe(2);
    const callout = toHtml('> [!question]- Que vaut $S$ ?\n> $S = I$');
    expect(callout).toMatch(/<summary class="callout-title">.*class="katex"/s);
    expect(inlineCount(callout)).toBe(2);
  });

  it('pas dans le code', () => {
    expect(inlineCount(toHtml('`$x$` et\n\n```\n$y$\n```'))).toBe(0);
  });

  it('une formule fausse ne casse pas la note', () => {
    const h = toHtml('Avant $\\frac{1}{$ après');
    expect(h).toContain('Avant');
    expect(h).toContain('après');
  });
});
