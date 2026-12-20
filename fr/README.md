# Better Tag 0.2.0

[English](../README.md)

Extension pour la page principale Scènes. Testée avec Edge sur Stash v0.32.1 dans un environnement Windows isolé.

## Installation

Extraire le dossier BetterTag contenant BetterTag.yml, better-tag.js et better-tag.css dans le répertoire des plugins de Stash. Recharger les plugins dans Stash puis actualiser la page. Pour revenir à la liste habituelle, désactiver Better Tag et actualiser. Aucun service externe ni clé API à configurer.

## Utilisation

- Cliquer sur FR pour activer le français dans ce navigateur.
- Renseigner le minimum, le maximum ou les deux. Choisir Mo/Go (décimal) ou Mio/Gio (binaire) puis Appliquer. Les bornes sont inclusives. Effacer retire uniquement les limites de taille. Les deux flèches sélectionnent le tri natif par taille.
- Ajoutées récemment classe les scènes par date de création de la fiche dans Stash, de la plus récente à la plus ancienne. Modifier une fiche ne change pas sa date de création.
- Le menu Ajout permet de limiter la liste à aujourd’hui ou aux 7, 30 ou 90 derniers jours calendaires, aujourd’hui inclus. Il remplace le critère natif de création existant. Toute période le retire. Les périodes glissent au retour sur l’onglet ou dans les 30 secondes après minuit si la page reste visible. Choisir les dates fixe un intervalle inclusif. Le critère natif peut afficher le lendemain comme borne supérieure pour inclure toute la dernière journée.
- Chaque miniature de la grille indique la date de création de la scène et la taille cumulée. Une requête récupère les dates de la page visible.
- Utiliser les boutons rapides ou choisir une taille, une période et un tri. Saisir un nom unique et cliquer sur ☆ Enregistrer. Cliquer sur le raccourci pour le rappeler ou sur × pour le supprimer. Les autres critères natifs sont conservés. Réinitialiser efface les bornes et le critère de création en conservant la recherche et le tri.
- Cliquer sur Better Tag pour replier ou déplier le panneau. Le navigateur conserve cet état, la langue et les raccourcis.

## Limites

La taille additionne les fichiers vidéo distincts indexés pour chaque scène. Elle peut dater du dernier scan. Les scènes de taille inconnue sont comptées à part et exclues si une borne est active. Le badge est arrondi, la comparaison se fait en octets.

Les bornes s’appliquent uniquement à la liste ouverte. Elles sont conservées dans l’onglet pendant la navigation et après actualisation. Elles ne sont pas transmises aux filtres sauvegardés, URL, files de lecture, opérations globales ou clients externes. Le cumul de durée est masqué quand une borne est active. Le navigateur charge les tailles par lots de 500 avant pagination et les garde en mémoire jusqu’à 60 secondes. Utiliser Actualiser après une modification de la bibliothèque. Des changements simultanés peuvent nécessiter un nouvel essai. La variable facultative BT_TEST_UI désigne un dossier d’interfaces de plugins de confiance pour les essais de coexistence.

## Tests

Lancer `node --test tests/core.cjs`. Pour le test Windows isolé, prévoir Node 26, Edge, playwright-core, @ffmpeg-installer/win32-x64 et @ffprobe-installer/win32-x64. Définir STASH_EXE avec le chemin de l’exécutable Stash et lancer `node tests/lab.cjs` depuis un espace de travail temporaire où les dépendances sont accessibles. Chaque essai crée son propre dossier, une base de test, des vidéos synthétiques et des journaux. Seule la base de test est modifiée. Le serveur temporaire est arrêté à la fin.

## Installation depuis le catalogue

Ajouter [NewLouwa](https://newlouwa.github.io/Stash-Plugins/index.yml) dans Paramètres → Plugins → Plugins disponibles, installer Better Tag et actualiser la page. Pour une installation manuelle, extraire [le ZIP](https://github.com/NewLouwa/BetterTag/releases/tag/v0.2.0) dans un nouveau dossier BetterTag sous plugins. Utiliser une seule méthode.
