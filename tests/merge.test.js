import { describe, it, expect } from 'vitest';
import { planMerge, sourceOf, hashText } from '../src/io/merge.js';

// Fausses notes : « f » = fichier du coffre, « app » = note déjà dans l'appli.
const f = (title, content, folder = '', mtime = 1000) => ({ title, content, folder, path: (folder ? folder + '/' : '') + title + '.md', mtime });
const imported = (n, id, extra = {}) => ({ id, title: n.title, content: n.content, folder: n.folder, updatedAt: 500, source: sourceOf(n), ...extra });

describe('réimport du coffre : fusion sans doublon', () => {
  it('premier import : tout est nouveau, rien n’est touché dans l’appli', () => {
    const mine = { id: 'm', title: 'Ma note perso', content: 'à moi', folder: '', updatedAt: 1 };
    const plan = planMerge([mine], [f('A', 'a'), f('B', 'b', '01 Projets')]);
    expect(plan.create.map((n) => n.title)).toEqual(['A', 'B']);
    expect(plan.update).toEqual([]);
    expect(plan.keep).toEqual([]);
  });

  it('réimporter le même coffre : 0 ajout, 0 doublon, tout « déjà à jour »', () => {
    const files = [f('A', 'a'), f('B', 'b', '01 Projets')];
    const app = files.map((n, i) => imported(n, String(i)));
    const plan = planMerge(app, files);
    expect(plan.create).toEqual([]);
    expect(plan.update).toEqual([]);
    expect(plan.unchanged).toHaveLength(2);
  });

  it('note modifiée dans le coffre seulement → mise à jour', () => {
    const before = f('A', 'v1');
    const plan = planMerge([imported(before, '1')], [f('A', 'v2')]);
    expect(plan.update).toHaveLength(1);
    expect(plan.update[0].why).toBe('modifiée dans le coffre');
  });

  it('note modifiée dans l’appli seulement → la version de l’appli est gardée', () => {
    const n = f('A', 'v1');
    const app = imported(n, '1', { content: 'v1 + ajout dans l’appli', updatedAt: 9999 });
    const plan = planMerge([app], [n]);
    expect(plan.keep).toHaveLength(1);
    expect(plan.keep[0].why).toBe('modifiée seulement dans l’appli');
  });

  it('modifiée des deux côtés → la plus récente gagne', () => {
    const app = imported(f('A', 'v1'), '1', { content: 'appli', updatedAt: 5000 });
    const plusRecent = planMerge([app], [f('A', 'coffre', '', 6000)]);
    expect(plusRecent.update[0].why).toMatch(/coffre est plus récente/);
    const plusAncien = planMerge([app], [f('A', 'coffre', '', 4000)]);
    expect(plusAncien.keep[0].why).toMatch(/appli est plus récente/);
    const sansDate = planMerge([app], [{ ...f('A', 'coffre'), mtime: null }]);
    expect(sansDate.keep[0].why).toMatch(/date du fichier inconnue/);
  });

  it('note créée dans l’appli avec le même titre qu’un fichier → comparée par date, pas dupliquée', () => {
    const app = { id: '1', title: 'a', content: 'écrite dans l’appli', folder: '', updatedAt: 2000 };
    const plan = planMerge([app], [f('A', 'du coffre', '', 3000)]);
    expect(plan.create).toEqual([]);
    expect(plan.update).toHaveLength(1);
  });

  it('note déplacée dans un autre dossier du coffre → retrouvée par son titre, dossier mis à jour', () => {
    const app = imported(f('A', 'a', '00 Inbox'), '1');
    const plan = planMerge([app], [f('A', 'a', '01 Projets')]);
    expect(plan.create).toEqual([]);
    expect(plan.update[0].why).toBe('déplacée ou renommée dans le coffre');
  });

  it('note renommée dans le coffre (même chemin introuvable) : pas d’écrasement d’une autre note', () => {
    const a = imported(f('A', 'a'), '1');
    const b = imported(f('B', 'b'), '2');
    const plan = planMerge([a, b], [f('A', 'a'), f('B', 'b')]);
    expect(new Set([...plan.unchanged.map((u) => u.note.id)])).toEqual(new Set(['1', '2']));
  });

  it('empreinte : change quand le texte change', () => {
    expect(hashText('abc')).toBe(hashText('abc'));
    expect(hashText('abc')).not.toBe(hashText('abd'));
  });
});
