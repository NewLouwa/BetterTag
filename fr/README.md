# Better Tag pour Stash

[English](../README.md) · [Installation](#installation) · [Première collection](#première-collection) · [Guide complet](guide.md) · [Dépannage](#dépannage)

Retrouve tes scènes par étiquette, taille de fichier et date d’ajout. Enregistre la recherche dans une collection qui s’actualise, puis repère les scènes à étiqueter depuis le tableau de bord.

![Tableau de bord Better Tag avec six scènes sans étiquette et quatre paires de doublons possibles](../docs/images/overview-fr.png)

*Dans cet exemple, 42 scènes sur 48 sont étiquetées. Toutes les captures proviennent d’un Stash Docker isolé avec des données fictives et des miniatures masquées.*

## Installation

**Testé avec Stash 0.32.1 et Better Tag 0.11.0.** Tu dois pouvoir accéder aux paramètres des plugins de Stash. Aucun service supplémentaire, outil de compilation ou clé API à configurer.

1. Ouvre **Paramètres → Plugins → Plugins disponibles**. Si **NewLouwa** figure déjà dans la liste, passe à l’étape 3.
2. Clique sur **Ajouter une source**, nomme-la **NewLouwa**, colle l’adresse ci-dessous et enregistre.

   ```text
   https://newlouwa.github.io/Stash-Plugins/index.yml
   ```

3. Sélectionne **Better Tag** dans cette source, installe-le et actualise le navigateur. **Better Tag** prend la place d’**Étiquettes** dans le menu.

**Mise à jour** · Dans **Plugins installés**, clique sur **Vérifier les mises à jour**, sélectionne **Better Tag** et applique la mise à jour. Actualise les onglets ouverts sur chaque appareil. La source s’ajoute une seule fois.

<details>
<summary>Installation manuelle de secours</summary>

Si le catalogue est indisponible, télécharge [BetterTag-0.11.0.zip](https://github.com/NewLouwa/BetterTag/releases/download/v0.11.0/BetterTag-0.11.0.zip). Extrais les quatre fichiers directement dans un dossier `BetterTag` du répertoire des plugins de Stash. Recharge les plugins puis actualise le navigateur. Utilise une seule méthode d’installation pour éviter les doublons.

</details>

## Thème

Compatible avec l’apparence par défaut de Stash et avec [Stash Ember](https://github.com/NewLouwa/StashEmber), le thème noir et orange disponible dans la même source **NewLouwa**. Testé avec Ember 0.8.1 en largeurs bureau et mobile.

## Combiner plusieurs filtres

Dans **Scènes → Better Tag → Filtres → Groupes ET / OU**, garde **ET** à la racine. Ajoute une règle **Taille ≥ 5 Go**, un groupe **OU** pour **HEVC** ou **AV1**, puis un groupe **SAUF** pour les scènes déjà lues. Clique sur **Prévisualiser** pour vérifier le total avant d’appliquer. [Voir les étapes](guide.md#groupes-imbriqués).

## Première collection

Retrouve les scènes portant le tag **Forest** ajoutées ces 30 derniers jours. Choisis une étiquette de ta bibliothèque pour essayer.

1. Dans **Scènes**, clique sur une étiquette sous une carte. Stash ouvre la liste des scènes correspondantes.
2. Dans **Filtres**, clique sur **30 jours** à côté de **Ajout**. Stash utilise la date d’ajout à la bibliothèque. Si la liste est vide, essaie **90 derniers jours** dans le menu des dates.
3. Ouvre **Collections**, saisis un nom comme *Balades récentes en forêt* et clique sur **Créer**.
4. Retrouve la collection dans **Better Tag → Collections**. La période se recalcule à chaque ouverture. **Quitter la collection** rétablit les filtres précédents.

![Cartes avec les tags Forest sous les miniatures masquées et le raccourci 30 jours au-dessus de la liste](../docs/images/scenes-fr.png)

*Clique sur une étiquette pour lancer une nouvelle recherche. Le bouton **+N** affiche les étiquettes supplémentaires.*

## Examiner les doublons

Ouvre **Better Tag → Doublons → Comparer**. Vérifie la source, la cible et les scènes communes. Même un score élevé ne garantit pas que les deux étiquettes désignent la même chose.

![Comparaison entre Time lapse avec six scènes et Time-lapse avec dix scènes](../docs/images/compare-fr.png)

*Deux scènes portent les deux variantes. La fusion donnerait donc 14 scènes distinctes.*

**Sauvegarde Stash avant toute fusion ou suppression d’étiquettes.** Ces opérations sont définitives. L’historique permet de restaurer certaines modifications et associations de scènes. Un export JSON ne restitue pas tous les liens, images et identifiants.

## Dépannage

| Problème | Vérification |
| --- | --- |
| Le menu Étiquettes a disparu | Ouvre **Better Tag → Gérer les étiquettes** ou appuie sur **G T**. |
| La recherche semble incomplète | Retire les pastilles de filtres, vérifie la recherche native de Stash et clique sur **Actualiser**. Les tailles proviennent de l’index de Stash. |
| Les résultats d’une collection semblent anciens | Rouvre-la. L’actualisation périodique se met en pause si l’onglet est masqué ou si des cartes sont sélectionnées. |
| L’association des appareils est indisponible | Utilise HTTPS ou localhost. La synchronisation facultative concerne les collections. Le transfert JSON reste disponible. |

L’interface démarre en anglais. Clique sur **FR** dans Scènes pour passer ce navigateur en français. Le [guide complet](guide.md) détaille la pondération, la hiérarchie, les estimations de stockage, la synchronisation et les tests.

## Licence

Le dépôt Better Tag ne déclare actuellement aucune licence.
