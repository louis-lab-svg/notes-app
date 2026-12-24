# Notes — comment lancer l'appli

Une appli de prise de notes inspirée d'Obsidian : notes en Markdown, liens `[[entre notes]]`, mentions liées, vue graphe. Elle marche sur Mac et sur iPhone, même sans connexion.

**Adresse en ligne :** https://louis-lab-svg.github.io/notes-app/

---

## 1. Sur le Mac (le plus simple)

Ouvrez l'adresse en ligne dans Safari ou Chrome. C'est tout.

Pour l'avoir comme une vraie appli dans le Dock :
- **Safari** : menu *Fichier* → *Ajouter au Dock…*
- **Chrome** : icône d'installation (écran avec une flèche) à droite de la barre d'adresse.

## 2. Sur l'iPhone

1. Ouvrez l'adresse en ligne dans **Safari** (pas Chrome, l'installation ne marche qu'avec Safari sur iPhone).
2. Touchez le bouton **Partager** (carré avec une flèche vers le haut).
3. Faites défiler et touchez **« Sur l'écran d'accueil »**, puis **Ajouter**.
4. Ouvrez ensuite toujours l'appli depuis **son icône** sur l'écran d'accueil.

> ⚠️ **Important sur iPhone** : si vous utilisez l'appli dans Safari *sans* l'installer, iOS peut effacer vos notes après 7 jours sans visite. Installée sur l'écran d'accueil, ce n'est pas le cas. Dans tous les cas, **exportez vos notes de temps en temps** (voir plus bas).

## 3. Utiliser l'appli

| Je veux… | Je fais… |
|---|---|
| Créer une note | **+ Nouvelle note** (sur iPhone : bouton ☰ en haut à gauche pour ouvrir le menu) |
| Renommer | Je touche le titre en haut de la note et je le modifie. Les liens des autres notes suivent automatiquement. |
| Écrire / voir le résultat | Boutons **Édition** et **Lecture** |
| Lier deux notes | J'écris `[[Nom de la note]]` ou `[[Nom de la note\|texte affiché]]`. En mode **Lecture**, je touche le lien pour ouvrir la note (elle est créée si elle n'existe pas). |
| Voir qui pointe vers ma note | Section **Mentions liées** en bas de la note |
| Voir le graphe | Bouton **Graphe**. Pincer/molette pour zoomer, glisser pour se déplacer, toucher un point pour ouvrir la note. |
| Cocher une tâche | J'écris `- [ ] ma tâche`, puis en mode **Lecture** je touche la case. |
| Supprimer | Bouton **Supprimer** (une confirmation est demandée) |

**Sauvegarde :** automatique, sur l'appareil, à chaque frappe. Pas besoin de bouton « Enregistrer ».

**Chaque appareil a ses propres notes** (pas de synchronisation en v1). Pour passer des notes du Mac à l'iPhone : *Exporter* sur l'un, *Importer* sur l'autre.

## 4. Exporter / importer (sauvegarde, compatible Obsidian)

- **Exporter** (en bas du menu) : crée un fichier `notes-AAAA-MM-JJ.zip` qui contient un fichier `.md` par note.
  - Sur Mac : il arrive dans *Téléchargements*.
  - Sur iPhone : le menu Partager s'ouvre → *Enregistrer dans Fichiers* (ou AirDrop vers le Mac).
- **Importer** : choisissez un `.zip` (par ex. un coffre Obsidian zippé) ou plusieurs fichiers `.md`. Une note qui existe déjà est mise à jour, jamais dupliquée (voir la section 5).
- Pour ouvrir vos notes dans le vrai Obsidian : dézippez l'export et ouvrez le dossier comme « coffre » (vault).

---

## 5. Importer mon coffre Obsidian

L'appli lit tout le coffre d'un coup : les notes gardent leurs dossiers, leurs propriétés, leurs callouts (repliables), leurs formules et leurs liens `[[ ]]`. **Le coffre lui-même n'est jamais modifié** : l'appli en fait une copie chez elle.

### Sur le Mac (Safari ou Chrome)

1. Ouvrez l'appli et, si besoin, la liste des notes.
2. En bas de la liste, cliquez **Importer un coffre (dossier)**.
3. Choisissez le **dossier de votre coffre** (celui qui contient `.obsidian`), puis **Importer** / **Envoyer**. Le navigateur peut demander de confirmer l'envoi des fichiers : ils restent sur votre Mac, rien ne part sur Internet.
4. Un récapitulatif s'affiche : notes ajoutées, mises à jour, déjà à jour, gardées, fichiers ignorés (et pourquoi). Cliquez **OK**.

### Sur l'iPhone

L'iPhone ne sait pas choisir un dossier entier : on passe par un fichier `.zip`.

1. **Sur le Mac**, dans le Finder : clic droit sur le dossier du coffre → **Compresser « … »**. Un fichier `….zip` apparaît à côté.
2. Envoyez ce `.zip` sur l'iPhone : **AirDrop** (il arrive dans *Fichiers → Téléchargements*) ou glissez-le dans **iCloud Drive**.
3. **Sur l'iPhone**, ouvrez l'appli depuis son icône, touchez ☰, puis **Importer**, et choisissez le `.zip` dans *Fichiers*.
4. Lisez le récapitulatif, touchez **OK**.

### Réimporter après des changements dans Obsidian

Refaites exactement la même chose. L'appli retrouve chaque note (par son chemin, sinon par son titre) :

| Situation | Ce que fait l'appli |
|---|---|
| Note nouvelle dans le coffre | Ajoutée |
| Note modifiée dans Obsidian seulement | Mise à jour |
| Note modifiée dans l'appli seulement | **Gardée** (votre version de l'appli) |
| Modifiée des deux côtés | **La plus récente gagne** (date du fichier contre date de la modification dans l'appli) |
| Note de l'appli absente du coffre | **Jamais supprimée** |
| Note déplacée dans un autre dossier | Dossier mis à jour |

Il n'y a jamais de doublon. Le détail de chaque décision est dans le récapitulatif.

### Ce qui s'affiche, et ce qui reste à ouvrir dans Obsidian

- ✅ Propriétés (en haut, dans un bloc « Propriétés » repliable, tags en pastilles), callouts `> [!type]` (repliables avec `-` ou `+`), dossiers (barre latérale), formules `$…$` et `$$…$$`, tableaux, cases à cocher, liens `[[ ]]`.
- ✅ Recherches intégrées ```` ```query ```` : `path:"…"`, `tag:#…`, `[propriété:valeur]`, mots et "expressions". Les autres (OR, `-`, `line:`…) affichent « non prise en charge ».
- ⏸️ Fichiers `.canvas`, `.base`, images et PDF : pas importés. Les liens vers eux s'affichent comme une étiquette « à ouvrir dans Obsidian » (aucune note vide n'est créée).
- ⏸️ Liens `file://` vers un dossier du Mac : affichés, mais pas cliquables (un navigateur, et encore moins un iPhone, ne peut pas ouvrir le Finder).

### Vérifier un coffre avant de l'importer (Mac, Terminal)

```bash
cd ~/Documents/notes-app
npm run check-vault -- "/chemin/vers/mon coffre"          # résumé
npm run check-vault -- "/chemin/vers/mon coffre" --tout   # toutes les lignes
```

Le script **ne modifie rien**. Il affiche le nombre de notes importées, les fichiers ignorés et pourquoi, les liens `[[ ]]` qui ne trouvent pas leur note et pourquoi, et ce que l'appli sait afficher (propriétés, callouts, formules, recherches).

---

## 6. Pour modifier l'appli (développeur débutant)

Il faut **Node.js** (déjà installé sur ce Mac). Dans le Terminal :

```bash
cd ~/Documents/notes-app
npm install        # télécharge les bibliothèques (une seule fois)
npm run dev        # lance l'appli sur http://localhost:5173 (Ctrl+C pour arrêter)
npm test           # lance les tests automatiques
npm run check-vault -- "/chemin/vers/mon coffre"   # vérifie un coffre Obsidian sans rien modifier
npm run build      # prépare la version en ligne dans le dossier dist/
```

**Mettre en ligne une nouvelle version :**

```bash
git add -A
git commit -m "Ce que j'ai changé"
git push
```

GitHub lance alors les tests, construit l'appli et la publie (environ 1 minute ; suivi dans l'onglet **Actions** du dépôt). Sur l'iPhone, la nouvelle version s'installe toute seule à l'ouverture suivante (parfois il faut fermer et rouvrir l'appli deux fois).

**Où est quoi :**

```
src/main.js          démarrage, navigation, boutons
src/core/            logique pure (liens, notes, Markdown) — testée
src/storage/         le SEUL endroit qui sait où sont rangées les notes (pour la future synchro)
src/io/zip.js        export / import (.md, .zip, dossier)
src/io/merge.js      réimport sans doublon (qui gagne : coffre ou appli)
scripts/check-vault.mjs  vérification d'un coffre, en lecture seule
src/ui/              liste des notes, mentions liées, graphe
tests/               tests automatiques
PLAN.md              le plan et l'avancement
```

## 7. Ce que l'appli ne fait pas encore

Synchronisation entre appareils (on réimporte le coffre à la main), barre de recherche, modifier les propriétés depuis l'appli (on les modifie dans le texte, en mode Édition), images/pièces jointes, `.canvas` et `.base`, liens vers une section précise (`[[Note#Section]]` ouvre la note, pas la section). Les options pour la synchro sont décrites dans `PLAN.md`.
