# Better Tag 0.5.0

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

## Collections intelligentes

Ouvrir **Collections** dans Scènes. Choisir un modèle ou régler la recherche, les critères Stash, la taille, la date, les poids et le stockage. Cocher les conditions supplémentaires souhaitées, donner un nom puis cliquer sur **Créer**. Le navigateur conserve les règles sans enregistrer une liste d’identifiants ni créer de groupe Stash. Les sélections temporaires des autres plugins restent indépendantes.

- **Ajouts des 7 derniers jours** inclut aujourd’hui. **4K et plus ce mois-ci** commence au premier jour du mois en cours. Un fichier vidéo au moins doit atteindre 3840 × 2160 dans un sens ou dans l’autre.
- **Jamais regardées > 10 Go** et **Sans tags > 2 Go** utilisent un minimum strict. Modifier le minimum ou l’unité rétablit les bornes inclusives. Seuls les tags directs des scènes sont comptés.
- **Plusieurs pistes audio** utilise le résumé du MKV principal fourni par BetterPlayer. **Sous-titres français** associe les pistes intégrées de cet index aux codes de langue des sous-titres référencés par Stash. Si l’index est absent ou incomplet, seules les correspondances connues s’affichent. Better Tag ne déclenche aucun scan.
- **Gain potentiel à 5 Mb/s** utilise le simulateur de stockage décrit plus bas. Les médias restent intacts.

L’ouverture d’une collection remplace les critères de la liste. **Quitter la collection** rétablit les filtres précédents. **Mettre à jour la collection** enregistre les changements et permet de renommer une collection personnelle. Le bouton × supprime uniquement sa définition locale après confirmation. Pour personnaliser un modèle, créer une copie nommée. Les noms, termes de recherche et règles restent dans le profil de ce navigateur.

Les résultats sont recalculés à l’ouverture puis toutes les 5 minutes par défaut pendant que la liste est visible. Choisir 1, 5, 15 ou 30 minutes dans Actualisation. Le délai est vérifié toutes les 10 secondes et au retour sur l’onglet. Une sélection de fiches suspend l’actualisation périodique. **Actualiser** force une vérification immédiate. Les changements apportés à la vue active doivent être enregistrés pour être conservés à la prochaine ouverture. Les collections fermées sont recalculées à leur réouverture, selon les derniers index Stash et BetterPlayer.

## Tags pondérés

Dans Scènes, ouvrir **Tags pondérés** et choisir jusqu’à trois tags par nom ou alias, au clic ou avec les flèches et Entrée. Le nom officiel du tag apparaît après sélection. Un même identifiant ne peut être choisi qu’une fois. Régler les poids, le score minimum inclusif puis cliquer sur **Appliquer le classement**.

- Les poids initiaux sont 60, 30 et 10. Les poids et le seuil acceptent des entiers de 0 à 100. Au moins un poids sélectionné doit être positif. Score = 100 × somme des poids trouvés / somme des poids sélectionnés. Avec trois tags, le premier et le troisième donnent 70 %. Si seuls les deux premiers tags sont sélectionnés, le premier donne 66,67 %. Le seuil est appliqué avant arrondi. À zéro, les scènes sans correspondance restent visibles.
- **Exiger tous les tags** inclut ceux de poids nul. **Inclure les sous-tags** parcourt tous les niveaux. Un tag choisi rapporte son poids une seule fois même si plusieurs descendants sont présents. Si un parent et son enfant sont choisis séparément, cet enfant peut satisfaire les deux critères.
- Le tri par pertinence classe par score décroissant, puis par taille dans le sens choisi et enfin par identifiant croissant. Les tailles inconnues arrivent en dernier à score égal. Le menu natif indique la taille pendant ce classement. **Garder le tri Stash** conserve le seuil et les scores sans trier par score. Les flèches Taille permettent de classer par taille seule. **Retirer la pondération** supprime aussi le seuil.
- Seuls les tags de la scène sont évalués. Les filtres natifs, les bornes de taille et Stockage se combinent avant pagination. Les raccourcis nommés conservent les noms, identifiants et réglages dans le navigateur. Après une modification des tags, actualiser la liste. Retirer ou remplacer les tags supprimés dans les raccourcis concernés.

## Stockage

Ouvrir **Stockage** dans Scènes pour analyser tous les résultats filtrés. Fermer ce panneau retire les critères supplémentaires et rétablit la requête légère. Le plugin lit les métadonnées Stash. Il ne lance aucun scan et ne convertit, ne déplace ni ne supprime de fichier. Le chargement peut prendre quelques secondes. Cliquer sur Calculer après avoir modifié les seuils. Un raccourci nommé permet de retrouver ces réglages.

- Les filtres portent sur le poids en Mo par minute et le débit total du fichier en Mb/s. Pour une scène multifichier, les tailles et les durées sont additionnées. Le débit est pondéré par la durée. Une mesure manquante exclut une scène seulement si le filtre en a besoin.
- Jamais regardées demande un compteur de lectures à zéro et aucune durée de lecture ou position de reprise positive dans Stash. Les lecteurs externes peuvent ne pas signaler les lectures. Le raccourci des vidéos lourdes fixe un minimum modifiable de 5 Go.
- Le total compte une fois chaque identifiant de fichier de taille connue. La moyenne porte sur les scènes de taille entièrement connue. Le cumul des scènes jamais regardées déduplique leurs fichiers. Un même fichier peut appartenir à plusieurs groupes. Leurs totaux peuvent donc se recouper. Cliquer sur un studio ou un interprète limite la liste à ce groupe. Le bouton × retire cette restriction.
- Indiquer un débit cible total, audio compris (5 Mb/s par défaut). Pour chaque fichier, la taille projetée vaut la durée en secondes multipliée par le débit cible en bits/s et divisée par huit. Seules les économies positives sont additionnées, avec une taille connue et une durée positive. Gain positif uniquement retient les scènes dont un fichier au moins pourrait réduire son poids. Le résultat reste une simulation, sans garantie sur la qualité ni le gain réel.
- Les détails de la grille présentent les mesures par scène. Les tailles indexées peuvent différer de l’espace alloué sur disque, notamment en présence de liens physiques. Les raccourcis enregistrés dans ce navigateur peuvent contenir le nom du groupe choisi.

## Tests

Lancer `node --test tests/core.cjs`. Pour le test Windows isolé, prévoir Node 26, Edge, playwright-core, @ffmpeg-installer/win32-x64 et @ffprobe-installer/win32-x64. Définir STASH_EXE avec le chemin de l’exécutable Stash et lancer `node tests/lab.cjs` depuis un espace de travail temporaire où les dépendances sont accessibles. Chaque essai crée son propre dossier, une base de test, des vidéos synthétiques et des journaux. Seule la base de test est modifiée. Le serveur temporaire est arrêté à la fin.

## Installation depuis le catalogue

Ajouter [NewLouwa](https://newlouwa.github.io/Stash-Plugins/index.yml) dans Paramètres → Plugins → Plugins disponibles, installer Better Tag et actualiser la page. Pour une installation manuelle, extraire [le ZIP](https://github.com/NewLouwa/BetterTag/releases/tag/v0.5.0) dans un nouveau dossier BetterTag sous plugins. Utiliser une seule méthode.
