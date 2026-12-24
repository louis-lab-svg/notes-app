import { describe, it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { buildZip, readFiles, zipModTimes, fixZipName } from '../src/io/zip.js';

const notes = [
  { id: '1', title: 'Accueil', content: '# Salut\n\nVoir [[Idées d’été]]', updatedAt: Date.now() },
  { id: '2', title: 'Idées d’été', content: 'Plage 🏖️', updatedAt: Date.now() },
];

describe('export / import', () => {
  it('aller-retour : export puis import redonne les mêmes notes', () => {
    const zip = buildZip(notes);
    const { notes: back, ignored } = readFiles([{ name: 'notes.zip', bytes: zip }]);
    expect(ignored).toEqual([]);
    expect(back).toMatchObject([
      { title: 'Accueil', content: notes[0].content, folder: '', path: 'Accueil.md' },
      { title: 'Idées d’été', content: notes[1].content, folder: '', path: 'Idées d’été.md' },
    ]);
  });

  it('importe un coffre Obsidian zippé (sous-dossiers, fichiers ignorés)', () => {
    const zip = zipSync({
      'Coffre/Projets/Plan.md': strToU8('plan'),
      'Coffre/Journal.markdown': strToU8('﻿journal'),
      'Coffre/.obsidian/app.json': strToU8('{}'),
      'Coffre/.obsidian/notes.md': strToU8('caché'),
      '__MACOSX/Coffre/._Plan.md': strToU8('x'),
      'Coffre/image.png': new Uint8Array([1, 2]),
      'Coffre/Autre/Plan.md': strToU8('doublon'),
    });
    const { notes: got, ignored } = readFiles([{ name: 'vault.zip', bytes: zip }]);
    // Le dossier « Coffre » (nom du coffre) est retiré ; les sous-dossiers sont gardés.
    expect(got).toMatchObject([
      { title: 'Plan', content: 'plan', folder: 'Projets', path: 'Projets/Plan.md' },
      { title: 'Journal', content: 'journal', folder: '', path: 'Journal.markdown' },
    ]);
    expect(ignored).toContainEqual({ path: 'Coffre/image.png', reason: 'pas une note (.png)' });
    expect(ignored).toContainEqual({ path: 'Coffre/.obsidian/app.json', reason: 'fichier caché (réglages Obsidian, fichiers système du Mac)' });
    expect(ignored).toContainEqual({ path: 'Autre/Plan.md', reason: 'en double (même titre que Projets/Plan.md)' });
  });

  it('garde les dossiers : import, puis export, puis réimport', () => {
    const vault = [
      { name: 'Mon coffre/Accueil.md', bytes: strToU8('accueil') },
      { name: 'Mon coffre/03 Ressources/Finances/Bourse.md', bytes: strToU8('bourse') },
      { name: 'Mon coffre/01 Projets/Plan.md', bytes: strToU8('plan') },
    ];
    const { notes: got } = readFiles(vault);
    expect(got.map((n) => [n.title, n.folder])).toEqual([
      ['Accueil', ''],
      ['Bourse', '03 Ressources/Finances'],
      ['Plan', '01 Projets'],
    ]);
    const again = readFiles([{ name: 'export.zip', bytes: buildZip(got) }]).notes;
    expect(again.map((n) => [n.title, n.folder])).toEqual(got.map((n) => [n.title, n.folder]));
  });

  it('un coffre sans note à la racine garde quand même son 1er niveau de dossiers', () => {
    // Choisir le dossier « Mon coffre » : tous les chemins commencent par « Mon coffre/ » → retiré.
    const { notes: got } = readFiles([
      { name: 'Mon coffre/01 Projets/A.md', bytes: strToU8('a') },
      { name: 'Mon coffre/02 Domaines/B.md', bytes: strToU8('b') },
    ]);
    expect(got.map((n) => n.folder)).toEqual(['01 Projets', '02 Domaines']);
  });

  it('n’ouvre pas un .zip rangé dans un dossier du coffre, et survit à un .zip illisible', () => {
    const inner = zipSync({ 'Cachée.md': strToU8('ne doit pas être importée') });
    const { notes: got, ignored } = readFiles([
      { name: 'Coffre/Note.md', bytes: strToU8('ok') },
      { name: 'Coffre/sauvegarde.zip', bytes: inner },
      { name: 'cassé.zip', bytes: strToU8('pas un zip') },
    ]);
    expect(got.map((n) => n.title)).toEqual(['Note']);
    expect(ignored).toContainEqual({ path: 'Coffre/sauvegarde.zip', reason: 'pas une note (.zip)' });
    expect(ignored).toContainEqual({ path: 'cassé.zip', reason: 'archive .zip illisible' });
  });

  it('importe des fichiers .md séparés et normalise les accents macOS (NFD → NFC)', () => {
    const nfd = 'Idée.md'; // « Idée » écrit avec un accent « combiné », comme dans les noms de fichiers macOS
    const { notes: got } = readFiles([
      { name: nfd, bytes: strToU8('a') },
      { name: 'Note.MD', bytes: strToU8('b') },
    ]);
    expect(got.map((n) => n.title)).toEqual(['Idée', 'Note']);
  });

  it('répare les accents d’un .zip fait par le Finder (UTF-8 non signalé)', () => {
    const zip = zipSync({ 'Coffre/Économie/Privé.md': strToU8('[[Été]]'), 'Coffre/Été.md': strToU8('x') });
    // On efface le drapeau « nom en UTF-8 » (bit 11), comme le fait macOS
    const dv = new DataView(zip.buffer);
    for (let i = 0; i + 4 <= zip.length; i++) {
      const sig = dv.getUint32(i, true);
      if (sig === 0x04034b50) dv.setUint16(i + 6, dv.getUint16(i + 6, true) & ~0x800, true);
      if (sig === 0x02014b50) dv.setUint16(i + 8, dv.getUint16(i + 8, true) & ~0x800, true);
    }
    const { notes: got } = readFiles([{ name: 'coffre.zip', bytes: zip }]);
    expect(got.map((n) => [n.title, n.folder])).toEqual([['Privé', 'Économie'], ['Été', '']]);
    expect(got.every((n) => n.mtime)).toBe(true);
  });

  it('garde un vrai nom latin-1 qui n’est pas de l’UTF-8', () => {
    expect(fixZipName('caf\u00e9.md')).toBe('caf\u00e9.md');
    expect(fixZipName('priv\u00c3\u00a9.md')).toBe('privé.md');
    expect(fixZipName('déjà ok ✓.md')).toBe('déjà ok ✓.md');
  });

  it('lit la date de chaque fichier d’un .zip (à 2 secondes près)', () => {
    const when = new Date(2026, 10, 3, 14, 25, 36);
    const zip = zipSync({ 'Coffre/A.md': [strToU8('a'), { mtime: when }], 'Coffre/B.md': [strToU8('b'), { mtime: new Date(2025, 0, 1) }] });
    expect(zipModTimes(zip).get('Coffre/A.md')).toBe(when.getTime());
    const { notes: got } = readFiles([{ name: 'c.zip', bytes: zip }]);
    expect(got.map((n) => n.mtime)).toEqual([when.getTime(), new Date(2025, 0, 1).getTime()]);
  });

  it('date d’un fichier choisi directement, et export rangé dans un dossier racine', () => {
    const { notes: got } = readFiles([{ name: 'A.md', bytes: strToU8('a'), mtime: 123 }]);
    expect(got[0].mtime).toBe(123);
    // Export de notes toutes dans le même dossier : le dossier est gardé au réimport
    const zip = buildZip([{ id: '1', title: 'X', content: 'x', folder: '01 Projets', updatedAt: Date.now() }]);
    expect(readFiles([{ name: 'e.zip', bytes: zip }]).notes[0].folder).toBe('01 Projets');
  });

  it('ne lit pas les fichiers qui ne sont pas des notes (images du coffre)', () => {
    const { notes: got, ignored } = readFiles([
      { name: 'Coffre/A.md', bytes: strToU8('a') },
      { name: 'Coffre/photo.jpg', bytes: null }, // non lu (bytes null) : ne doit pas planter
    ]);
    expect(got).toHaveLength(1);
    expect(ignored).toContainEqual({ path: 'Coffre/photo.jpg', reason: 'pas une note (.jpg)' });
  });
});
