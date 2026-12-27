# Guide de Better Filter 0.14.0

[Prise en main](README.md) · [English](../docs/guide.md)

[Navigation](#navigation) · [Gestion des étiquettes](#gestion-des-étiquettes) · [Bibliothèque de collections](#bibliothèque-de-collections) · [Synchronisation et onglets](#synchronisation-et-onglets) · [Utilisation](#utilisation) · [Limites](#limites) · [Collections intelligentes](#collections-intelligentes) · [Logique des tags](#logique-des-tags) · [Tags pondérés](#tags-pondérés) · [Tests](#tests)

## Navigation

Better Filter remplace Étiquettes dans le menu de Stash. **Gestion** ouvre le tableau de bord, **Collections** les filtres enregistrés, **Gérer les étiquettes** les outils natifs et **Classer par étiquettes** le classement. Les liens `/tags` et le raccourci **G T** restent disponibles. Actualise les onglets ouverts après la mise à jour.

## Gestion des étiquettes

- Clique sur une étiquette sous le lecteur ou sur une carte de la page Scènes pour ouvrir les scènes portant directement ce tag. Les cinq premières étiquettes sont visibles. **+N** déplie les autres. Un clic simple ouvre une nouvelle vue et efface les anciens filtres Better Filter de cet onglet. Le panneau natif des détails reste disponible.
- La vue d’ensemble charge les étiquettes par lots. Les compteurs couvrent scènes, marqueurs, images, galeries, performers, studios et groupes. Consulte les favoris, les ajouts récents, les tags les plus utilisés et la couverture. Clique sur **Actualiser** après des modifications externes. Le nettoyage signale les métadonnées manquantes, les tags rares ou inutilisés, les conflits, les noms atypiques et les problèmes de hiérarchie. Aucune correction automatique.
- Sélectionne des tags pour modifier les favoris, le nom, la description, les alias ou les parents. Utilise `{name}` pour reprendre le nom dans un renommage ou un alias groupé. Les exports CSV et JSON portent sur la sélection ou les résultats et peuvent contenir des données privées.
- Les suggestions de doublons tiennent compte de la casse, des accents, de la ponctuation, de pluriels simples en anglais, des alias et de quelques variantes et traductions. Le score est indicatif. Compare les scènes communes, les alias et les relations avant de fusionner. Tu peux ignorer une suggestion pour la session ou la masquer dans ce navigateur. Tu peux aussi comparer deux tags ou fusionner la sélection vers une cible explicite. Stash transforme les noms sources en alias.
- Dans Hiérarchie, dépose une étiquette sur un parent pour ajouter un lien ou utilise les commandes de sélection pour ajouter ou retirer des parents. Les autres liens sont conservés. Une étiquette à plusieurs parents apparaît une fois avec tous leurs noms. Σ compte les scènes de la branche à la demande. Le lien Scènes donne les correspondances directes.
- Les statistiques analysent les correspondances directes à la demande. Taille, durée et résolution portent sur les fichiers indexés distincts. Les graphiques indiquent les tags associés et les ajouts mensuels. Le pourcentage de lecture utilise le compteur partagé de Stash.
- Dans Scènes, sélectionne des cartes puis **Modifier les étiquettes** pour ajouter, retirer ou remplacer un tag en conservant les autres. Pour en ajouter ou en retirer plusieurs à la fois, choisis-en un sous **+ Autre étiquette** et clique sur **+** pour le suivant. Les modifications s’effectuent une par une avec une pause tous les dix éléments. Arrêter empêche les modifications suivantes. Les précédentes restent appliquées.

### Avant de modifier les données

Chaque opération exige un aperçu et une confirmation. Stash ne garantit pas une transaction unique pour tout le lot. Évite les modifications simultanées. Un changement détecté arrête le traitement. **Historique** conserve les 20 dernières opérations dans le navigateur, y compris des métadonnées privées. La restauration vérifie les valeurs et dates de modification des étiquettes ou associations concernées. Après une erreur réseau, recharge Stash et vérifie son état avant de recommencer. La capacité du navigateur limite le stockage.

**Fusions et suppressions sont définitives. Sauvegarde Stash avant de continuer.** Un téléchargement JSON est déclenché avant la première écriture. Il ne restitue pas les identifiants, les images ou toutes les relations. La cible conserve son image et ses champs personnalisés. Les sources liées à des parents ou enfants sont bloquées. Seuls les tags sans association ni hiérarchie peuvent être supprimés ici. Les autres tags de la sélection sont ignorés et nommés dans l’aperçu. Better Filter vérifie les collections et raccourcis locaux. Vérifie séparément les autres navigateurs, les recherches natives et les outils externes. Aucun traitement automatique ne modifie les étiquettes ou les médias.

## Bibliothèque de collections

Ouvre **Better Filter → Collections** dans les catégories ou **Gérer les collections** dans Scènes. Ajoute des favoris, filtre par dossier et change l’ordre par glisser-déposer ou avec les flèches. Les flèches déplacent une carte parmi celles affichées. **Modifier** change le nom, le dossier, la description et la couverture. La couverture est l’identifiant d’une scène du dernier résultat, toute autre scène est refusée. Le bouton aléatoire ouvre une scène de ce résultat. **Supprimer** retire la collection après confirmation, jamais ses scènes. Les pastilles retirent les filtres individuellement.

La grille conserve dans ce navigateur la dernière vue ouverte, modifications temporaires comprises, les identifiants de toutes les pages, la somme des tailles connues des scènes et l’heure du calcul. Le premier résultat sert de référence. Marque les nouveautés comme vues pour actualiser cette référence sans modifier l’historique de lecture. Les collections fermées ne lancent aucune requête en arrière-plan. La capacité du navigateur limite le cache.

Le fichier JSON transfère les règles et la présentation entre navigateurs utilisant la même base Stash. Il peut contenir des recherches privées. Importe uniquement des fichiers de confiance. Un fichier qui contient une collection mal formée est refusé en entier. L’import ajoute des copies et renomme les doublons. La restauration annule la dernière modification de la bibliothèque. La synchronisation entre appareils est facultative.

## Synchronisation et onglets

1. Ouvre **Better Filter → Collections** dans Stash en HTTPS ou sur localhost. Clique sur **Activer la synchro**, puis **Afficher le code**. Garde ce code privé.
2. Sur le second appareil connecté au même Stash, colle le code et clique sur **Associer**. Exporte d’abord les collections de ce navigateur si tu veux les conserver. L’association les remplace après confirmation.
3. Ouvre Scènes ou Collections. Quand la page est visible, Better Filter synchronise les modifications après édition, au retour sur la page et toutes les minutes. **Synchroniser** lance une vérification immédiate. Si les deux copies ont changé, choisis laquelle conserver. Évite les modifications simultanées, car Stash ne garantit pas une écriture atomique des réglages.

Les règles et la présentation des collections sont synchronisées. Les raccourcis, les identifiants vus, les résultats, la langue et les onglets restent locaux. Le navigateur chiffre la bibliothèque (512 000 octets maximum) avec AES-GCM avant de l’enregistrer dans les paramètres du plugin sur Stash. Le code aléatoire reste dans le profil du navigateur. Toute personne qui possède le code et un accès au serveur peut s’associer. Utilise des navigateurs et plugins de confiance. Déconnecter conserve la bibliothèque locale. La copie chiffrée du serveur reste disponible pour les autres appareils, sauf si tu acceptes la seconde question, qui la supprime pour tous. Une copie dont le code est perdu ne se retire qu’à la main, sous `plugins` dans le fichier `config.yml` de Stash. Réactiver la synchro crée un nouveau code et une nouvelle copie. Pour retrouver une copie existante, associe-toi plutôt avec son code. Aucun compte n’est créé. Sans HTTPS ou localhost, utilise le transfert JSON.

Le panneau de la page Scènes a trois onglets. **Filtres** regroupe le filtre rapide, les filtres Stash, la taille, la date d’ajout, l’âge du performer, le tri et les raccourcis. **Classer par étiquettes** trie selon le poids des tags. **Collections** enregistre et rouvre tes recherches.

Les boutons de filtres enregistrés et de filtre de la barre Stash sont aussi dans ce panneau. La ligne **Filtres enregistrés** liste tes filtres natifs sous forme de boutons : clique sur l’un d’eux pour l’appliquer. **Gérer** permet de les enregistrer, de les renommer et de les supprimer. La ligne **Critères** ouvre l’éditeur de Stash pour les tags, les performers, le studio, la note, la durée, la résolution ou le chemin, et met en évidence ceux qui sont utilisés. Le bouton en entonnoir, **Filtres Stash avancés**, ouvre la fenêtre de filtres complète de Stash. Ils contiennent uniquement les critères Stash, pas ceux de Better Filter. Le champ de recherche reste dans la barre.

La version 0.11.0 retire les éditeurs de règles vidéo, de groupes ET / OU et d’analyse du stockage. Les raccourcis et collections qui les utilisent déjà fonctionnent toujours, et leurs pastilles peuvent être retirées. Passe par **Filtres Stash avancés** pour le codec, la résolution, la durée ou le nombre de lectures.

Les critères restent actifs quand tu changes d’onglet, et un point signale les onglets utilisés. Les critères actifs, y compris ceux de Stash, s’affichent en pastilles en haut. Clique sur × pour en retirer un, sur le nom d’un critère Stash pour le modifier, ou sur **Réinitialiser** pour tout effacer. Clique sur **Better Filter** pour replier le panneau.

## Utilisation

- **FR**, dans le panneau et en haut des pages Better Filter, active le français dans ce navigateur. **EN** revient à l’anglais.
- Renseigne le minimum, le maximum ou les deux. Choisis Mo/Go (décimal) ou Mio/Gio (binaire) puis Appliquer. Les bornes sont inclusives. Effacer retire uniquement les limites de taille. Les deux flèches sélectionnent le tri natif par taille.
- **Nouveautés non organisées** affiche les scènes qui ne sont pas marquées comme organisées, les plus récentes d’abord. Il se combine avec les autres critères, par exemple une période. Clique à nouveau pour le retirer.
- Ajoutées récemment classe les scènes par date de création de la fiche dans Stash, de la plus récente à la plus ancienne. Modifier une fiche ne change pas sa date de création.
- Le menu Ajout permet de limiter la liste à aujourd’hui ou au mois en cours ou aux 7, 30 ou 90 derniers jours calendaires, aujourd’hui inclus. Il remplace le critère natif de création existant. Toute période le retire. Les périodes glissent au retour sur l’onglet ou dans les 30 secondes après minuit si la page reste visible. **Choisir les dates…** fixe un intervalle inclusif. Le critère natif peut afficher le lendemain comme borne supérieure pour inclure toute la dernière journée.
- Chaque miniature de la grille indique la date de création de la scène et la taille cumulée. Une requête récupère les dates de la page visible.
- Utilise les boutons rapides ou choisis une taille, une période, un âge, des poids et un tri. Saisis un nom unique et clique sur ☆ Enregistrer. Clique sur le raccourci pour le rappeler ou sur × pour le supprimer après confirmation. Un raccourci n’enregistre ni la recherche ni les autres critères Stash, et laisse ceux de la liste en place. Une note à côté du champ de nom le rappelle quand il y en a. Crée une collection pour les garder aussi. Réinitialiser efface tous les critères actifs en conservant la recherche et le tri.
- Clique sur Better Filter pour replier ou déplier le panneau. Le navigateur conserve cet état, la langue et les raccourcis.

## Âge du performer

Dans **Filtres**, saisis un minimum, un maximum ou les deux sous **Âge du performer**, puis clique sur **Appliquer l’âge**. Les bornes sont des années entières, incluses, à partir de 18. L’âge est calculé à la date de production de la scène, sinon à sa date de sortie. Une scène est retenue si au moins un performer est dans la tranche.

Les scènes sans aucune de ces dates, sans performer ou sans date de naissance connue sont ignorées quand le filtre est actif. La ligne d’état les compte : *sans âge connu exclues*. Une date limitée à l’année ou au mois compte à partir de son premier jour, comme dans Stash. Les raccourcis et les collections enregistrent la tranche d’âge. Ce filtre nécessite Stash 0.32 ou plus récent.

## Limites

La taille additionne les fichiers vidéo distincts indexés pour chaque scène. Elle peut dater du dernier scan. Les scènes de taille inconnue sont comptées à part et exclues si une borne est active. Le badge est arrondi, la comparaison se fait en octets.

Les filtres de taille, d’âge et de poids sont conservés dans l’onglet pendant la navigation et après actualisation. Efface-les avant une recherche sans rapport. Ils ne sont pas transmis aux filtres sauvegardés, URL, files de lecture, opérations globales ou clients externes. Le cumul de durée est masqué quand une borne est active. Le navigateur charge les tailles par lots de 2 000 avant pagination et les garde en mémoire jusqu’à 60 secondes. Utilise Actualiser après une modification de la bibliothèque. Des changements simultanés peuvent nécessiter un nouvel essai.

## Collections intelligentes

Ouvre **Collections** dans Scènes. Choisis un modèle ou règle la recherche, les critères Stash, la taille, la date, l’âge et les poids, puis donne un nom et clique sur **Créer**. Les cases ajoutent des conditions à la collection enregistrée : **4K+**, **Sans étiquette**, **Audio multiple** et **Sous-titres FR**. Le navigateur conserve les règles sans créer de groupe Stash. Les sélections temporaires des autres plugins restent indépendantes.

- **Ajouts des 7 derniers jours** inclut aujourd’hui. **4K et plus ce mois-ci** commence au premier jour du mois en cours. Un fichier vidéo au moins doit atteindre 3840 × 2160 dans un sens ou dans l’autre.
- **Jamais regardées > 10 Go** et **Sans étiquette > 2 Go** utilisent un minimum strict. Modifier le minimum ou l’unité rétablit les bornes inclusives. Seuls les tags directs des scènes sont comptés.
- **Plusieurs pistes audio** utilise le résumé du MKV principal fourni par BetterPlayer. **Sous-titres français** associe les pistes intégrées de cet index aux codes de langue des sous-titres référencés par Stash. Si l’index est absent ou incomplet, seules les correspondances connues s’affichent. Better Filter ne déclenche aucun scan.
- **Gain potentiel à 5 Mb/s** estime l’espace gagné par fichier à un débit cible de 5 Mb/s, audio compris. Les médias restent intacts.

L’ouverture d’une collection remplace les critères de la liste. **Quitter la collection** rétablit les filtres précédents. **Mettre à jour la collection** enregistre les changements et permet de renommer une collection personnelle. Le bouton × supprime uniquement sa définition locale après confirmation. Pour personnaliser un modèle, crée une copie nommée. Les noms, termes de recherche et règles restent dans le profil de ce navigateur.

Les résultats sont recalculés à l’ouverture puis toutes les 5 minutes par défaut pendant que la liste est visible. Choisis 1, 5, 15 ou 30 minutes dans Actualisation. Le délai est vérifié toutes les 10 secondes et au retour sur l’onglet. Une sélection de fiches suspend l’actualisation périodique. **Actualiser** force une vérification immédiate. Les changements apportés à la vue active doivent être enregistrés pour être conservés à la prochaine ouverture. Les collections fermées sont recalculées à leur réouverture, selon les derniers index Stash et BetterPlayer.

## Logique des tags

**Ajouter un tag** permet de passer à dix lignes. **Préférer** ajoute des points. **ET** impose le tag. Les groupes **OU A** et **OU B** exigent chacun au moins une correspondance lorsqu’ils sont remplis. **SAUF** exclut toujours la scène. **Pénalité** soustrait son poids. Par exemple, mets A en ET, B et C en OU A, D en SAUF. Tu obtiens A ET (B OU C) SAUF D.

## Tags pondérés

Dans Scènes, ouvre **Classer par étiquettes** et choisis jusqu’à dix tags par nom ou alias, au clic ou avec les flèches et Entrée. Le nom officiel du tag apparaît après sélection. Un même identifiant ne peut être choisi qu’une fois. Règle les poids et le score minimum inclusif, puis clique sur **Appliquer le classement**.

- Les poids initiaux sont 60, 30 et 10. Les poids et le seuil acceptent des entiers de 0 à 100. Si des rôles positifs existent, la somme de leurs poids doit dépasser zéro. Score = 100 × max(0, poids positifs trouvés − pénalités) / somme des poids positifs. Avec seulement des exclusions et pénalités, le score de départ vaut 100. Avec trois tags, le premier et le troisième donnent 70 %. Si seuls les deux premiers tags sont sélectionnés, le premier donne 66,67 %. Le seuil est appliqué avant arrondi. À zéro, les conditions obligatoires et exclusions restent actives.
- **Exiger toutes les étiquettes** impose chaque étiquette de rôle positif, même de poids nul. **Inclure les sous-étiquettes** parcourt tous les niveaux. Un tag choisi rapporte son poids une seule fois même si plusieurs descendants sont présents. Si un parent et son enfant sont choisis séparément, cet enfant peut satisfaire les deux critères.
- Le tri par pertinence classe par score décroissant, puis par taille dans le sens choisi et enfin par identifiant croissant. Les tailles inconnues arrivent en dernier à score égal. Le menu natif indique la taille pendant ce classement. **Garder le tri Stash** conserve le seuil et les scores sans trier par score. Les flèches Taille permettent de classer par taille seule. **Retirer la pondération** supprime aussi le seuil.
- Seuls les tags de la scène sont évalués. Les filtres natifs, les bornes de taille et l’âge se combinent avant pagination. Les raccourcis conservent les noms, identifiants et réglages dans le navigateur. Après une modification des tags, actualise la liste. Retire ou remplace les tags supprimés dans les raccourcis concernés.

## Tests

Les tests s’adressent aux contributeurs et demandent Node 22.13 ou plus récent. Les tests unitaires n’ont aucune dépendance à installer : lance `npm test`.

Les tests navigateur démarrent leur propre Stash avec des vidéos, des étiquettes et des collections synthétiques. Définis `STASH_EXE` avec le chemin d’un exécutable Stash, puis lance `npm run test:browser`, ou une seule suite avec `npm run test:lab` (panneau Scènes, collections et synchro) ou `npm run test:manager` (gestion des étiquettes).

- **Linux** : place `ffmpeg` et `ffprobe` dans le PATH, ou définis `FFMPEG_EXE` et `FFPROBE_EXE`. Installe Playwright hors de ce dépôt et indique son dossier `node_modules` dans `NODE_PATH`. Lance une fois `npx playwright install chromium`.
- **Windows** : les tests utilisent Edge, avec playwright-core, @ffmpeg-installer/win32-x64 et @ffprobe-installer/win32-x64 dans `NODE_PATH`.

```bash
STASH_EXE=~/bin/stash NODE_PATH=~/bt-tests/node_modules npm run test:browser
```

Chaque essai crée son propre dossier avec une base, des vidéos et des journaux, dans un répertoire temporaire s’il est lancé depuis le dépôt, sinon dans le répertoire courant. Les tests ne modifient que cette base et arrêtent leur serveur. Le dossier est supprimé après un essai réussi et conservé après un échec. Les captures restent à côté. Définis `BT_KEEP=1` pour toujours le garder, `BT_CHANNEL` pour utiliser un autre navigateur installé comme `chrome`, et `BT_TEST_UI` avec un dossier d’interfaces de plugins de confiance pour tester la coexistence.

Le parcours d’installation de la 0.7.1 puis de mise à jour vers la 0.8.0 a été vérifié sur Stash 0.32.1 dans Docker avec une copie isolée du catalogue et les archives publiées.

La mise à jour de la 0.8.0 vers la 0.9.0 a été testée sur Stash 0.32.1 sous Windows avec un catalogue local et neuf autres plugins chargés.

Le panneau de la 0.14.0 a été testé sur Stash 0.32.1 sous Linux avec des scènes synthétiques.
