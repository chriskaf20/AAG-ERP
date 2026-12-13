# Recette finale de l’ERP Atlas

## Responsables de dossier du 13 décembre 2026

Les migrations `20261213082803` et `20261213082929` conservent le responsable principal et les affectations d’agents existantes.

- Dans le F-01, choisir le principal du département pilote ou un administrateur, puis cocher les coresponsables. Ils peuvent venir de plusieurs départements de la même organisation. Un dossier peut toujours être ouvert sans équipe.
- Pour une fiche existante, ouvrir **Résumé → Pilotage → Modifier les responsables**. Après modification, enregistrer. La liste, le filtre « Mes dossiers » et les tâches du tableau de bord tiennent compte de la nouvelle équipe.
- Les responsables ont les mêmes droits de suivi sur le dossier confié, dans la limite de leurs permissions. Ils peuvent rédiger le F-03, consigner l’accord client et valider les rapports internes. La désignation ne transfère ni la validation départementale du F-03 ni la signature client. Retirer une personne ne supprime pas les droits issus de ses autres rôles.

Vérifications isolées réussies avec 36 suites SQL, dont 32 contrôles de coresponsabilité, et 43 tests unitaires. L’interface simulée a permis d’ajouter SUP et DIG à un dossier AFF puis de retirer SUP. L’analyse Supabase après correction ne signale aucune nouvelle alerte de sécurité.

## Cahiers des charges F-03 du 13 décembre 2026

La migration `20261213080402` s’applique à tous les dossiers ouverts depuis sa mise en service. Le responsable du dossier prépare le F-03 et consigne la date et la référence de l’accord client. Un responsable du département concerné ou le super-administrateur valide la fiche. Le passage à « En cours » exige les deux confirmations sur la version courante. Un changement de modèle impose une nouvelle version et conserve les précédentes.

| Département | Rubriques spécifiques |
|---|---|
| AFF | Contexte, parties prenantes, livrables, jalons et contraintes |
| SUP | Articles, quantités, qualité, livraison et transport |
| PEF | Missions, effectifs, horaires, équipements et niveau de service |
| DIG | Usages, fonctionnalités, intégrations, sécurité et déploiement. Le formulaire spécialisé reste disponible pour les créations et refontes de sites web. |

Les dossiers déjà ouverts conservent leurs règles. Le F-03 reste facultatif pour les anciens dossiers hors création et refonte de sites web. Les anciens dossiers web gardent la validation Digital.

Les 35 suites SQL ont réussi en local, dont 53 contrôles dans `35_f03_departements.test.sql`. Les tests couvrent les droits par département, la rédaction multi-département, les blocages avant démarrage et la conservation des versions lors d’un transfert. Le choix des quatre départements dans le F-01 a été vérifié en simulation. Aucun essai métier sur la base principale.

L’onglet de connexion utilise le favicon Atlas. Vérifier l’icône dans un nouvel onglet si le navigateur conserve l’ancienne en cache.

## Sécurisation du 13 décembre 2026 après le diagnostic

Les deux migrations `20261213064443` et `20261213064501` ont été appliquées. L’état initial figure dans [le diagnostic](./DIAGNOSTIC-SECURITE-2026-12-13.md). Les observations antérieures sur les 102 avertissements et l’absence de copie locale sont historiques.

| Point | Vérification |
|---|---|
| Comptes | Secret aléatoire distinct pour une création ou une réinitialisation depuis Utilisateurs, affiché à l’administrateur après confirmation. L’ancien secret commun ne sert plus à créer de compte. Aucun remplacement automatique sur les comptes existants. |
| Droits | Retrait de 12 droits directs. Les 34 règles internes sont dans `atlas_regles`. Les 56 traitements privilégiés sont dans `atlas_prive` et les écrans les appellent via des fonctions publiques avec les droits de la session. Aucun de ces deux schémas privés ne doit être exposé dans les paramètres de l’API. |
| Supabase | Les métadonnées confirment les 56 signatures et 34 règles. Aucune fonction Atlas privilégiée du schéma public n’est exécutable par les rôles web anonyme ou connecté. Il reste un avertissement pour les mots de passe compromis et huit informations sur les tables privées sans politique directe. |
| Tests | 35 tests unitaires et 34 suites SQL isolées réussis. Les essais incluent les 31 combinaisons de rôles, les droits inter-départements, les anciens accès bloqués, les interfaces SQL, les erreurs de déchiffrement et des pièces fictives. Compilation et ESLint réussis. |
| Restauration | Export hebdomadaire du 13 décembre relu localement, puis import en mémoire dans 58 tables de transit typées. Les 1 115 lignes ont été comptées et 151 relations simples entre tables publiques vérifiées. L’inventaire réel ne contenait aucune pièce. Aucun essai sur la base principale. |

Les tests SQL utilisent PGlite et des identités simulées. La remise en service complète d’Auth et Storage, les connexions réelles des cinq rôles, la 2FA sur appareil, la remise des courriels et le parcours complet d’un dossier dans une copie Supabase isolée restent à valider.

### Export local chiffré sous Windows

L’outil reprend l’archive hebdomadaire sélectionnée et télécharge les objets qu’elle inventorie. La date est celle de l’archive. Les pièces sont lues dans leur version disponible au moment de l’export. Une pièce manquante ou de taille différente empêche la validation. Le fichier final n’est publié localement qu’après relecture. Un fichier `.partiel` est incomplet.

Depuis la racine du projet sous le même profil Windows, utiliser les commandes suivantes en adaptant la date et le chemin. Seul l’export contacte Supabase.

```powershell
& .\node_modules\.bin\tsx.cmd outils/sauvegarde-atlas.ts exporter 2026-12-13
$dossierAtlas = Join-Path $env:LOCALAPPDATA 'AtlasAfricaGroup\Sauvegardes'
$archiveAtlas = Get-ChildItem -LiteralPath $dossierAtlas -Filter '*.atlas' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
& .\node_modules\.bin\tsx.cmd outils/sauvegarde-atlas.ts verifier $archiveAtlas.FullName
```

Le mode `extraire` accepte ensuite le fichier et un nouveau dossier de destination. Il écrit en clair `donnees.json.gz` et les pièces numérotées selon leur position dans `storage.inventaire`, à partir de zéro. L’utiliser uniquement dans un environnement de restauration protégé.

La clé AES-256-GCM est protégée avec DPAPI pour le profil Windows courant. La perte de ce profil peut rendre l’export illisible. Il s’agit d’une copie locale à la demande. Aucun transfert externe ni automatisation sur ce poste. L’export n’inclut pas les secrets Auth, les tables privées ou le schéma SQL. Garder les migrations avec le code. Prévoir une procédure de récupération indépendante du poste avant de compter sur cette copie pour une reprise après sinistre.

## Contrôle du 13 décembre 2026

Les migrations `20261213060102` et `20261213060422` ont été appliquées au projet Atlas. Aucun jeu de test ni compte fictif n’a été ajouté sur la base principale. Les observations du 12 décembre sur la pagination et les droits des déclencheurs sont désormais historiques.

### Résultats sur données fictives

| Contrôle | Résultat |
|---|---|
| Application | Compilation Next.js et analyse ESLint réussies. Les 32 tests unitaires passent avec `npm run test:unit`. |
| Base isolée | Les 32 suites pgTAP passent dans PGlite avec des sessions simulées. La suite `supabase/tests/32_listes.test.sql` ajoute 19 contrôles dont la séparation AFF et SUP pour les clients, dossiers, devis et factures. |
| Listes | Sur 1 001 clients, recherche et lecture du dernier en page 51. Passage de 999 à 1000 sans troncature du numéro de dossier. Lecture en trois lots de 2 001 lignes simulées pour les vues agrégées. |
| Interface | Essai React dans un DOM simulé des quatre listes. Vérification des bornes de pagination, de la page précédente, du tri mobile et de la recherche avec caractères spéciaux. Le rendu sur téléphone physique reste à contrôler. |
| Documents | Génération en mémoire du devis, de la facture, du reçu, du bon de commande, du PV de réception et du rapport d’intervention. Vérification des marqueurs PDF et de la présence des images de test. La signature et la photo ont été simulées par des images synthétiques. |
| Restauration locale | Rechargement d’une copie PGlite avec comparaison des effectifs et de l’empreinte des dossiers. Autre essai sur une archive JSON compressée fictive, avec relecture des 329 lignes de 58 tables publiques dans des tables de transit JSONB et comparaison du contenu sans dépendre de l’ordre. |

### Contrôles de configuration et d’exploitation

Les relances, les réceptions tacites et la sauvegarde sont actives. Les trois dernières exécutions respectives ont réussi et le journal du planificateur ne signale aucun échec sur sept jours. La réception des courriels reste à contrôler séparément. Le registre indique trois archives non vides, dont la dernière le 13 décembre, sans téléchargement enregistré.

**Risque de perte des pièces jointes.** L’export hebdomadaire contient les tables publiques, une sélection de champs des comptes et l’inventaire Storage. Les fichiers binaires, les secrets de connexion et les tables privées ne sont pas inclus. Il reste à organiser une copie protégée des fichiers et à vérifier la reprise complète dans un environnement séparé. Aucun fichier de production n’a été téléchargé pour les essais.

Le contrôle Supabase ne signale plus de clé étrangère sans index, de chemin de recherche variable, de politique employé à optimiser ou de fonction privilégiée accessible anonymement. Les cinq fonctions de lecture utilisent les droits de l’appelant. Les avertissements restants concernent 102 fonctions privilégiées accessibles aux utilisateurs authentifiés et la [protection contre les mots de passe compromis](https://supabase.com/docs/guides/auth/password-security), réservée au forfait Pro. Les fonctions doivent être vérifiées selon leurs usages dans les écrans et les politiques de sécurité. Huit tables privées restent sans politique d’accès direct. Les 143 index signalés comme inutilisés sont conservés en attendant des mesures en charge.

### Recette réelle en attente

La seule branche disponible est la principale. Aucun achat de branche de recette n’a été effectué. Pour valider les cinq rôles, il reste à utiliser un environnement Supabase isolé avec Auth, Storage et une messagerie de test. Rejouer les connexions, le changement initial de mot de passe, la double authentification, le cumul des départements, les pièces et signatures sur téléphone, l’accès au portail depuis deux comptes clients, puis le parcours jusqu’à l’encaissement et la clôture. Vérifier enfin la livraison des relances et la restauration des archives avec les pièces jointes.

## Contrôle du 12 décembre 2026 — migration `20261212185424`

**Affectation hors département corrigée.** Sur la version `79a78b7`, un administrateur pouvait confier un dossier AFF à un membre Opérations SUP qui ne pouvait pas le consulter. La liste et la base vérifient maintenant le département du responsable lors de l’affectation. Les administrateurs actifs restent disponibles pour tous les départements.

### Essais exécutés

Les essais SQL ont utilisé une base PostgreSQL en mémoire (PGlite) reconstruite à partir des migrations et des deux jeux de données du dépôt. Les comptes fictifs, les fichiers de démonstration et les sessions simulées étaient limités à cette base temporaire. Le service de connexion, le stockage et le planificateur de Supabase restent à valider en conditions réelles.

| Vérification | Résultat observé |
|---|---|
| Tests unitaires et analyse statique | 27 tests réussis, aucune erreur ESLint. |
| Base de données | 31 suites pgTAP réussies, dont les 31 combinaisons de rôles, la séparation des clients du portail, les paiements, la réception, la clôture et le retour des lignes créées par les écrans. |
| Première connexion simulée | 16 comptes chargés, puis création de `recette.deux.departements@atlasafricagroup.com` via la réservation administrateur et le déclencheur de création. Aucun dossier visible avant la rotation simulée du mot de passe. |
| Ajout et retrait de départements | Avec Opérations AFF, seuls les dossiers AFF étaient visibles. Après ajout de SUP, les deux départements étaient visibles. Après retrait de AFF, seul SUP restait visible. Les droits de préparer les devis et les achats suivaient chaque changement. |
| Responsable hors département | La suite 31 refuse une attribution SUP sur AFF et le déplacement du dossier avec un responsable incompatible. La création sans responsable reste possible. |
| Ouverture F-01 | Après un refus, aucun client ni contact résiduel. Après correction et répétition de la même demande, un seul dossier, un seul client et un seul contact. Une deuxième fiche peut réutiliser ces deux derniers. |
| Comptes | La réservation avec AFF, SUP et Client crée deux attributions Opérations et une attribution Client. Une sélection répétée est dédoublonnée. Un département inconnu fait échouer la demande entière. |
| Composants React | Dans un DOM simulé avec des données fictives, les deux départements et les deux rôles sont soumis ensemble. Le département déjà affecté disparaît des choix dans Rôles. Le changement de département réinitialise le responsable F-01. |
| Compilation | 37 pages générées avec succès. Les trois écrans réutilisent les départements du contexte utilisateur. |

### Points relevés dans le code et la configuration

| Priorité | Observation | Critère de validation |
|---|---|---|
| Moyenne | Les pages Clients, Dossiers et Factures chargent une seule réponse et utilisent sa taille pour le total. La limite locale de l’API est de 1 000 lignes. Une erreur de lecture peut apparaître comme une liste vide. | Avec 1 001 éléments visibles, retrouver le dernier par recherche, vérifier le total et afficher un message distinct en cas d’erreur de lecture. |

Le contrôle Supabase en lecture seule indique que les 66 tables des schémas `public` et `atlas_prive` ont la sécurité par ligne activée. Les avis à examiner concernent notamment [les autorisations d’exécution anonymes de trois fonctions de déclenchement](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable), [les droits d’exécution des utilisateurs connectés](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable), [la politique de lecture ou d’écriture des employés](https://supabase.com/docs/guides/database/database-linter?lint=0003_auth_rls_initplan) et [la protection contre les mots de passe compromis](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). Ces avis nécessitent une revue fonction par fonction avant tout retrait de droits.

### Parcours restant à réaliser sur une copie isolée de l’ERP

Créer le compte depuis l’écran Utilisateurs, vérifier la première connexion, la double authentification des rôles sensibles, puis rejouer le scénario AFF et SUP depuis deux navigateurs. Faire circuler un dossier du premier contact jusqu'au règlement et à la clôture. Contrôler les pièces privées avec deux clients, les photos et la signature sur téléphone physique, puis le déclenchement des tâches planifiées. Les anciens noms de rôles et le parcours par invitation qui figurent dans l’historique ci-dessous correspondent à la version de novembre.

## Historique du 28 novembre 2026

**Recette arrêtée le 28 novembre 2026 au commit `c5587e8`.** Le test sur téléphone physique en HTTPS, les essais avec Supabase Auth et Storage réels et le déclenchement réel des tâches planifiées n’ont pas été exécutés. La passerelle HTTPS mobile et la copie de l’application qui la servait sont arrêtées. Les résultats déjà obtenus figurent ci-dessous.

À la reprise, exécuter les contrôles restants sur une copie de recette avec des organisations, comptes, fichiers et clés de test. La pile Supabase locale nécessite Docker. Dans une base de recette vierge, appliquer les migrations du dépôt puis charger `supabase/seed.sql` et, pour les comptes de la matrice, `supabase/seed_permissions.sql`. Les paramètres d’Auth et de Storage utilisés ici sont dans [supabase/config.toml](supabase/config.toml).

Renseigner l’URL et les clés Supabase de recette dans l’environnement de cette copie. Pour l’invitation, régler `auth.site_url` sur l’URL de l’application et utiliser [le modèle d’email d’invitation](supabase/templates/invitation.html). Sur une recette Supabase hébergée, installer le même modèle dans **Authentication → Email Templates → Invite user**. En local, relever les messages dans la boîte SMTP de test sur le port `54324`.

Pour chaque contrôle, noter le compte, l’identifiant du dossier ou de la pièce, l’heure, le résultat attendu et le résultat observé.

## 1. Téléphone physique en HTTPS

1. Ouvrir la copie de recette depuis un téléphone sur le même Wi‑Fi. Vérifier que le navigateur reconnaît le certificat HTTPS.
2. Se connecter comme agent affecté, ouvrir une mission terrain, créer le rapport et prendre deux photos avec la caméra. Couper puis rétablir le réseau pendant un dépôt. Vérifier que la reprise ne crée aucun doublon.
3. Faire signer le client et appuyer une seule fois sur **Enregistrer la signature**. Vérifier la confirmation à l’écran.
4. Se déconnecter, se reconnecter comme responsable désigné, puis recharger le rapport. Les deux photos et la signature doivent rester visibles. Le compte du membre non affecté du même département ne doit pas pouvoir ouvrir la mission.

## 2. Supabase Auth et Storage réels

1. Depuis **Administration → Utilisateurs**, inviter une adresse fictive avec le rôle acheteur et un département de recette. Relever le courriel. Ouvrir le lien dans un autre navigateur, accepter l’invitation, choisir le mot de passe et contrôler le rôle et le département après reconnexion. Réessayer l’ancien lien et vérifier son refus. Essayer aussi une invitation depuis un compte sans droit d’administration.
2. Rejouer le dépôt et la lecture du rapport terrain dans les buckets privés, ainsi que l’ouverture du PDF avec ses photos. Vérifier la lecture après reconnexion et le refus depuis une autre organisation.
3. Dans le portail, rattacher deux comptes à deux clients et utiliser une organisation distincte comme témoin. Partager seulement une version du F‑03. Vérifier la liste des dossiers, le téléchargement de la version partagée et le refus pour l’autre client, l’autre organisation et la version non partagée.
4. Avec le client autorisé et toujours connecté, enregistrer l’URL du téléchargement, puis demander au gérant de révoquer le partage. Rouvrir **exactement la même URL** avec une nouvelle requête. Attendre **404**, aucun octet du fichier et la disparition de la pièce de la liste après rechargement. Une copie déjà téléchargée reste sur l’appareil.

## 3. Parcours métier de bout en bout

1. Signer un devis de **7 250 USD**. En recette uniquement, rendre le dépôt de l’archive temporairement indisponible. Vérifier que la signature est enregistrée et que le devis indique une archive en attente. Rétablir le dépôt, puis utiliser **Reprendre l’archivage**. Le PDF doit contenir la signature et correspondre à une seule archive consultable.
2. Émettre et normaliser l’acompte de **2 175 USD**, puis émettre un avoir de **500 USD**. Réaliser une mission terrain avec signature client et une mission interne avec validation par le responsable. Vérifier qu’un incident de gravité élevée ouvert bloque la livraison.
3. Signer un PV F‑06 avec une réserve de gravité élevée. Tenter la levée sans fichier, puis joindre une photo ou un PDF et vérifier sa lecture depuis le dossier. Contrôler la gravité et le nom du justificatif sur le PV PDF.
4. Vérifier qu’un seul brouillon de solde de **5 575 USD** est créé. Le normaliser et le solder. La clôture doit être refusée avant l’avis client, puis autorisée après sa saisie.
5. Émettre un bon pour un article stockable de cinq unités. Réceptionner deux unités et répéter l’enregistrement. Annuler et remplacer le reliquat. Vérifier que le bon original conserve deux unités reçues. Suivre la validation habituelle du nouveau bon et réceptionner les trois unités restantes. Contrôler les cinq unités en stock et les deux entrées. Saisir une sortie, puis un ajustement avec motif.

## 4. Tâches planifiées

1. Dans la recette isolée, contrôler les tâches `relances-quotidiennes` à **05 h 00 UTC** et `receptions-tacites` à **05 h 10 UTC**. Vérifier leur exécution dans `cron.job_run_details`. Pour les relances, configurer la fonction, `CRON_SECRET` et les entrées Vault `relances_url` et `cron_secret` avec les valeurs de recette.
2. Préparer une facture échue. Commencer en mode simulation et contrôler le résultat de la fonction et l’historique. Refaire le cycle et vérifier l’absence de doublon. Si le canal d’envoi de recette est configuré, contrôler la livraison sur l’adresse de test autorisée.
3. Préparer un dossier livré depuis le délai paramétré avec clause de réception tacite, et un dossier témoin sans clause. Vérifier le passage à **Réceptionné à facturer**, son motif et le brouillon de solde pour le premier. Le témoin reste livré. Ajouter un dossier multidevise bloqué et vérifier que les autres dossiers éligibles sont traités.

## Résultats du 28 novembre 2026

Les vérifications ont utilisé le commit `c5587e8`, une base PGlite isolée et des données fictives. La copie mobile a été reconstruite à partir de ce commit. Le projet Atlas principal est intact.

| Parcours | Résultat observé | Statut et contrôle restant |
| --- | --- | --- |
| Téléphone en HTTPS | L’agent et le responsable ont ouvert le brouillon vierge en HTTPS depuis le poste Windows. L’acheteur du même département, non affecté, a reçu un 404. Sur une mission de contrôle séparée, Chrome en mode tactile émulé a repris le même objet après perte de la réponse du dépôt. Deux JPEG, une seule soumission de signature et un rapport PDF ont été constatés. Le responsable a retrouvé les deux photos et la signature après reconnexion et rechargement. | **Non exécuté sur téléphone physique.** Vérifier la portée Wi‑Fi et la confiance du certificat. Prendre deux photos avec la caméra, enregistrer la signature au premier appui et vérifier les trois pièces après reconnexion et rechargement. |
| Supabase Auth et Storage | En simulation, Chrome a validé l’invitation fictive, le choix du mot de passe dans un autre contexte de navigation, le rôle et le département après reconnexion, puis le refus du lien déjà utilisé. Le même lien de téléchargement du portail a donné 200 avant la révocation et 404 après, avec la même session. La pièce a disparu de la liste après rechargement. | **Non exécuté avec Auth et Storage réels.** Aucun projet ou branche de recette identifié, aucune URL Supabase dans `.env.recette.local` et aucun moteur Docker local accessible. Il faut une pile Supabase locale opérationnelle ou une URL et des clés pour un projet de recette séparé. |
| Parcours métier de bout en bout | Parcours exécuté dans une base isolée à partir d’un dossier accepté. Le devis signé de 7 250 USD a gardé son statut lors des pannes simulées de dépôt et de consignation. La reprise a produit une seule archive PDF signée. Le F‑04, les deux types de missions et le blocage par incident élevé ont été vérifiés. La levée sans fichier a été refusée, le justificatif déposé a été relu et le PDF F‑06 a été généré. L’acompte de 2 175 USD et l’avoir de 500 USD ont donné un seul brouillon à **5 575 USD**. Le solde a été normalisé et encaissé. La clôture a été refusée avant l’avis et acceptée après. Le bon original et son remplacement ont donné deux entrées de 2 et 3 unités malgré la répétition de la première réception. Une sortie de 1 puis un ajustement motivé de +2 ont donné un stock de 6. | **Exécuté en recette simulée.** Rejouer le parcours dans l’interface reliée à une pile Supabase de recette réelle. |
| Tâches planifiées | Les horaires déclarés ont été vérifiés. La fonction des relances a répondu 401 avec un secret incorrect. En simulation, elle a produit une seule relance J+30 tracée et aucun doublon au second appel. Les relances désactivées et les adresses `.test` ont été ignorées. Les tests SQL de la réception tacite ont validé le passage du dossier éligible, le motif, le solde et la poursuite du traitement malgré un dossier multidevise bloqué. Les 356 assertions pgTAP sont passées. | **Déclenchement réel non exécuté.** Vérifier les exécutions de `relances-quotidiennes` et `receptions-tacites` dans `cron.job_run_details`. Pour les relances, contrôler la fonction de recette, `CRON_SECRET` et les deux entrées Vault `relances_url` et `cron_secret`, puis le résultat de livraison si l’envoi est activé. |

La livraison Resend d’un point d’avancement a été confirmée en recette lors du contrôle précédent.

La copie mobile a été mise à jour pour prendre en charge la consignation idempotente des photos et leur lecture dans le PDF. La première tentative de remplacement de la passerelle a rencontré un refus Windows sur l’ancien processus de recette. Le redémarrage ciblé a rétabli la même URL. La passerelle mobile sert la fiche de mission et son PDF. Le lien vers le dossier complet renvoie un 404 sur cette passerelle. Aucune correction du code métier n’a été nécessaire pendant ces essais.

### Configuration de la mission mobile pour la reprise

- [Dernière URL de recette mobile](https://10.234.239.85:3443/missions/ab000000-0000-4000-8000-000000000031). Le brouillon était vierge au dernier contrôle. Relancer la passerelle et la copie de l’application avant de reprendre. Garder le poste Windows allumé et le téléphone sur le même Wi‑Fi.
- Comptes fictifs `agent@atlas-erp.test`, `resp.dossier@atlas-erp.test` et, pour le contrôle de refus, `acheteur@atlas-erp.test`. Mot de passe commun `AtlasTest2026!`. Si l’écran le demande, choisir **ATLAS AFRICA GROUP SARL** dans cette recette.
- Si l’appareil n’a pas encore le certificat local, télécharger le [profil iPhone](http://10.234.239.85:3080/atlas-recette-wifi.mobileconfig) ou le [certificat Android](http://10.234.239.85:3080/atlas-recette-wifi.cer). Sur iPhone, installer le profil, puis autoriser ce certificat dans **Réglages → Général → Informations → Réglages des certificats**. Sur Android, installer le fichier comme certificat d’autorité dans les paramètres de sécurité. Le certificat utilisé pendant ces essais expire le 4 décembre 2026. [Aide Apple sur la confiance des certificats installés manuellement](https://support.apple.com/fr-fr/102390)
- Avec l’agent, prendre deux photos dans **Rapport d’intervention**. En cas de coupure, garder la fiche ouverte jusqu’à la reprise ou toucher **Réessayer les envois**. Faire signer le client fictif et toucher **Enregistrer la signature** une fois. Se déconnecter, rouvrir la même URL avec le responsable et recharger la fiche.

## Préparation de la mise en production

Inventaire établi au commit `c5587e8`, avec 21 commits depuis la référence locale `origin/main` (`8cd764d`). Audit des services de production effectué en lecture seule le 28 novembre 2026. La branche `develop` avance depuis cet inventaire. Refaire la simulation et relever le commit candidat avant la mise en ligne.

### Commits locaux, dans l’ordre

| Commit | Contenu |
| --- | --- |
| `1f0cd9a` | Phase 3 — Exécution, réception et facture de solde |
| `35a5b75` | Corrige la validation tactile des signatures |
| `a2b5258` | Restreint les accès aux missions et rapports |
| `c42ad83` | Ajoute le planning hebdomadaire des missions |
| `e0df6ca` | Bloque les soldes sans règle de conversion multidevise |
| `2b1b9df` | Permet la reprise des dépôts photo sans doublon |
| `67b5bb3` | Ajoute les PDF de réception et d'intervention |
| `f35b615` | Affiche les alertes d'exécution et les missions du jour |
| `c49d04b` | Ajoute la position facultative et le suivi des incidents |
| `f40e96c` | Ajoute les fournisseurs et les permissions achats |
| `7bd7e6a` | Ajoute les bons de commande et leur validation |
| `a298890` | Ajoute les réceptions partielles et totales des achats |
| `afa4df0` | Isole les blocages de réception tacite et couvre le F-05 |
| `326e0a2` | Ajoute le remplacement des reliquats de commande |
| `ed7e6f9` | Suit les stocks par article et emplacement |
| `d67bba0` | Ajoute le portail client et le dépôt versionné du F-03 |
| `ab45beb` | Affiche toutes les quantités du stock par emplacement |
| `0c3d147` | Invite les utilisateurs par lien Supabase Auth |
| `451082e` | Reprend et fige les archives des devis signés |
| `3f470f1` | Exige un justificatif de levée et affiche la gravité des réserves |
| `c5587e8` | Prépare la recette finale et vérifie les liens révoqués |

### Historique du projet Supabase principal

Projet **ATLAS AFRICA GROUP**, référence `washvttijowldzckfamu`. La référence renvoyée par Supabase correspond au lien CLI local et à l’hôte Supabase déclaré dans `.env.local`. Le journal du projet contient **35 des 56 migrations** du dépôt. Les versions et les noms concordent pour les 35 entrées. Aucune entrée du journal n’est absente du dépôt. La colonne `statements` est vide sur les 35 entrées. Le contenu SQL appliqué et les changements de schéma effectués hors du journal restent donc à confirmer. [Historique des migrations Supabase](https://supabase.com/docs/reference/api/v1-list-migration-history)

#### 35 migrations déjà enregistrées comme appliquées

1. [20261123000001_socle.sql](supabase/migrations/20261123000001_socle.sql)
2. [20261123000002_clients.sql](supabase/migrations/20261123000002_clients.sql)
3. [20261123000003_dossiers.sql](supabase/migrations/20261123000003_dossiers.sql)
4. [20261123000004_verifications.sql](supabase/migrations/20261123000004_verifications.sql)
5. [20261123000005_documents.sql](supabase/migrations/20261123000005_documents.sql)
6. [20261123000006_audit.sql](supabase/migrations/20261123000006_audit.sql)
7. [20261123000007_statuts.sql](supabase/migrations/20261123000007_statuts.sql)
8. [20261123000008_rls.sql](supabase/migrations/20261123000008_rls.sql)
9. [20261123000009_storage.sql](supabase/migrations/20261123000009_storage.sql)
10. [20261124000010_correctif_verification_erreurs.sql](supabase/migrations/20261124000010_correctif_verification_erreurs.sql)
11. [20261124000011_dossiers_numero_defaut.sql](supabase/migrations/20261124000011_dossiers_numero_defaut.sql)
12. [20261124000012_services_parametres.sql](supabase/migrations/20261124000012_services_parametres.sql)
13. [20261124000013_devis.sql](supabase/migrations/20261124000013_devis.sql)
14. [20261124000014_signatures.sql](supabase/migrations/20261124000014_signatures.sql)
15. [20261124000015_contrats.sql](supabase/migrations/20261124000015_contrats.sql)
16. [20261124000016_factures.sql](supabase/migrations/20261124000016_factures.sql)
17. [20261124000017_paiements.sql](supabase/migrations/20261124000017_paiements.sql)
18. [20261124000018_pv_lancement.sql](supabase/migrations/20261124000018_pv_lancement.sql)
19. [20261124000019_relances.sql](supabase/migrations/20261124000019_relances.sql)
20. [20261124000020_fonctions_finance.sql](supabase/migrations/20261124000020_fonctions_finance.sql)
21. [20261124000021_rls_finance.sql](supabase/migrations/20261124000021_rls_finance.sql)
22. [20261124000022_types_documents_finance.sql](supabase/migrations/20261124000022_types_documents_finance.sql)
23. [20261124000023_devis_signature_fk.sql](supabase/migrations/20261124000023_devis_signature_fk.sql)
24. [20261124000024_cron_relances.sql](supabase/migrations/20261124000024_cron_relances.sql)
25. [20261124000025_garde_fou_relances_remise.sql](supabase/migrations/20261124000025_garde_fou_relances_remise.sql)
26. [20261124000026_performance_index_policies.sql](supabase/migrations/20261124000026_performance_index_policies.sql)
27. [20261124000027_permissions.sql](supabase/migrations/20261124000027_permissions.sql)
28. [20261124000028_rpc_contexte_accueil.sql](supabase/migrations/20261124000028_rpc_contexte_accueil.sql)
29. [20261127000029_types_phase3.sql](supabase/migrations/20261127000029_types_phase3.sql)
30. [20261127000030_missions_rapports_livrables.sql](supabase/migrations/20261127000030_missions_rapports_livrables.sql)
31. [20261127000031_points_incidents.sql](supabase/migrations/20261127000031_points_incidents.sql)
32. [20261127000032_pv_reception_reserves.sql](supabase/migrations/20261127000032_pv_reception_reserves.sql)
33. [20261127000033_reception_garantie_avis.sql](supabase/migrations/20261127000033_reception_garantie_avis.sql)
34. [20261127000034_fonctions_execution_reception.sql](supabase/migrations/20261127000034_fonctions_execution_reception.sql)
35. [20261127000035_rls_permissions_phase3.sql](supabase/migrations/20261127000035_rls_permissions_phase3.sql)

#### 21 migrations à appliquer, dans l’ordre

Mis à jour le 29 novembre 2026. Les fichiers 030 à 035 ont été remis dans la version appliquée sur la base principale ; les corrections ultérieures de phase 3 sont reprises dans `20261127000036`. Une base vide plus le dépôt produit le même schéma que la base principale plus ces migrations (comparaison du catalogue public et des politiques de stockage).

1. [20261127000036_reprise_corrections_phase3.sql](supabase/migrations/20261127000036_reprise_corrections_phase3.sql)
2. [20261127174709_restreindre_acces_missions.sql](supabase/migrations/20261127174709_restreindre_acces_missions.sql)
3. [20261127194311_bloquer_solde_multidevise.sql](supabase/migrations/20261127194311_bloquer_solde_multidevise.sql)
4. [20261127200655_suivi_responsable_incidents.sql](supabase/migrations/20261127200655_suivi_responsable_incidents.sql)
5. [20261127200932_permissions_achats.sql](supabase/migrations/20261127200932_permissions_achats.sql)
6. [20261127200935_fournisseurs.sql](supabase/migrations/20261127200935_fournisseurs.sql)
7. [20261127201655_bons_commande.sql](supabase/migrations/20261127201655_bons_commande.sql)
8. [20261127202412_receptions_achat.sql](supabase/migrations/20261127202412_receptions_achat.sql)
9. [20261127203517_isoler_receptions_tacites_bloquees.sql](supabase/migrations/20261127203517_isoler_receptions_tacites_bloquees.sql)
10. [20261127205704_remplacement_bon_commande.sql](supabase/migrations/20261127205704_remplacement_bon_commande.sql)
11. [20261127210351_stock_quantites.sql](supabase/migrations/20261127210351_stock_quantites.sql)
12. [20261127210353_portail_client_partages.sql](supabase/migrations/20261127210353_portail_client_partages.sql)
13. [20261127214959_invitations_utilisateurs.sql](supabase/migrations/20261127214959_invitations_utilisateurs.sql)
14. [20261127215001_archives_devis_signes.sql](supabase/migrations/20261127215001_archives_devis_signes.sql)
15. [20261127215002_justificatifs_reserves.sql](supabase/migrations/20261127215002_justificatifs_reserves.sql)
16. [20261128050930_rattacher_archive_devis_historique.sql](supabase/migrations/20261128050930_rattacher_archive_devis_historique.sql)
17. [20261128063939_f03_structure.sql](supabase/migrations/20261128063939_f03_structure.sql)
18. [20261128070519_f03_revue_libelles.sql](supabase/migrations/20261128070519_f03_revue_libelles.sql)
19. [20261128120000_reference_solde_cloture.sql](supabase/migrations/20261128120000_reference_solde_cloture.sql)
20. [20261128120100_reception_bl_unique.sql](supabase/migrations/20261128120100_reception_bl_unique.sql)
21. [20261128120200_avoirs_nature.sql](supabase/migrations/20261128120200_avoirs_nature.sql)

### Variables Production de l’application sur Vercel

Projet **aag-erp** (`prj_G0zd7newBH5xCefCaDYfDcztrBez`), identifié par le lien Git vers `chriskaf20/AAG-ERP` et sa branche de production `main`. Le domaine canonique confirmé est `https://aag-erp.vercel.app`. `erp.atlasafricagroup.com`, mentionné dans le dépôt, n’est pas associé à ce projet. [Configuration du projet](CLAUDE.md) · [API des domaines Vercel](https://vercel.com/docs/rest-api/projects/get-a-project-domain)

Contrôle par nom et portée `production`. Aucune variable partagée d’équipe liée au projet n’a été retournée. L’URL canonique a été configurée et relue. Le contrôle des autres variables a porté sur leur nom et leur portée. [API des variables Vercel](https://vercel.com/docs/rest-api/projects/retrieve-the-environment-variables-of-a-project-by-id-or-name) · [API des variables partagées](https://vercel.com/docs/rest-api/environment/lists-all-shared-environment-variables-for-a-team)

| Variable | Statut en Production | Usage |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Présente | URL de l’API Supabase du projet. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Absente | Nom préféré pour la clé publique. Le code accepte la clé publique historique déjà configurée. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Présente | Nom historique accepté comme repli pour la clé publique. |
| `SUPABASE_SERVICE_ROLE_KEY` | Présente | Clé serveur requise pour les opérations privilégiées, dont les invitations. |
| `NEXT_PUBLIC_APP_URL` | Présente, Production uniquement | `https://aag-erp.vercel.app`. Les prochains déploiements Production utiliseront cette URL pour les liens finance. |
| `RESEND_API_KEY` | Absente | Requise pour l’envoi réel des points d’avancement depuis l’application. |
| `RESEND_FROM` | Absente | À renseigner pour utiliser un expéditeur différent de celui prévu par défaut. Vérifier l’expéditeur retenu dans Resend. |

Voir [les variables Supabase du client](src/lib/supabase/env.ts), [la clé d’administration](src/lib/supabase/admin.ts), [les liens finance](src/app/(app)/finance/actions.ts) et [l’envoi des points d’avancement](src/app/(app)/dossiers/%5Bid%5D/execution-actions.ts).

### Fonction Supabase des relances et Vault

| Emplacement | Variable ou secret | Valeur à configurer |
| --- | --- | --- |
| Edge Function `relances` | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Variables du projet fournies par le runtime Supabase hébergé et utilisées par la fonction. |
| Edge Function `relances` | `CRON_SECRET` | Secret partagé avec la tâche SQL. |
| Edge Function `relances` | `APP_URL` | `https://aag-erp.vercel.app` est la valeur par défaut sur `develop`. Vérifier que la configuration de l’environnement cible produit les liens canoniques. |
| Edge Function `relances` | `RESEND_API_KEY`, `RESEND_FROM` | Clé et expéditeur pour l’envoi réel. L’expéditeur par défaut est `facturation@atlasafricagroup.com`. |
| Supabase Vault | `relances_url` | URL complète de la fonction de production, terminée par `/functions/v1/relances`. |
| Supabase Vault | `cron_secret` | Même valeur que `CRON_SECRET` de la fonction. |

La tâche des relances envoie `x-cron-secret` et la fonction contrôle ce secret. Pour ce mode d’appel, vérifier `verify_jwt = false` sur la seule fonction `relances` afin que la passerelle Supabase transmette la requête au contrôle du secret. Ce réglage est à valider sur la recette réelle avant la mise en production. [Fonction relances](supabase/functions/relances/index.ts) · [Configuration des Edge Functions](https://supabase.com/docs/guides/functions/function-configuration) · [Variables des Edge Functions](https://supabase.com/docs/guides/functions/secrets)

Pour un déploiement automatisé via la CLI Supabase, prévoir `SUPABASE_ACCESS_TOKEN` dans l’environnement de déploiement. [Exemple de configuration](.env.example)

### Auth et paramètres d’envoi

- Le **Site URL** d’Auth et la redirection `https://aag-erp.vercel.app/auth/invitation` sont configurés et vérifiés. L’ancien retour `http://localhost:3000` est conservé. Le projet utilise encore le modèle standard **Invite user** et aucun SMTP personnalisé n’est configuré. Installer le modèle Atlas une fois la route disponible, avec un SMTP de production et un expéditeur vérifié pour les invitations. [Modèle d’invitation](supabase/templates/invitation.html) · [SMTP pour Supabase Auth](https://supabase.com/docs/guides/auth/auth-smtp)
- Contrôler séparément, par organisation, `points_avancement_email_actifs` et `points_avancement_email_mode`, puis `relances_actives` et `relances_mode`. Les deux modes acceptent `simulation` ou `reel`. [Réglages des points d’avancement](supabase/migrations/20261127000033_reception_garantie_avis.sql) · [Réglages des relances](supabase/migrations/20261124000025_garde_fou_relances_remise.sql)

### Simulation et conditions de publication

La CLI Supabase **3.4.0** a exécuté la commande suivante avec un code de sortie **0**. Elle a listé exactement les 14 fichiers ci-dessus dans le même ordre. La relecture du journal Supabase a retrouvé 35 versions, avec `20261127000035` comme dernière version appliquée.

```powershell
supabase db push --remote=washvttijowldzckfamu --dry-run --skip-vault
```

**Point de restauration.** Un export logique privé a été créé. Le résultat du contrôle figure dans la section **Sauvegarde privée avant les 14 migrations**.

**Compatibilité de la version en ligne.** Le domaine canonique sert le commit `8cd764d`. La revue des dépendances montre que cette version conserve ses appels de facturation et de numérotation. Sa page **Mes missions** utilise les affectations de dossiers. Elle n’appelle ni les nouvelles RPC de missions et d’invitations, ni la signature SQL retirée de `lever_reserve`. Le garde-fou USD/CDF agit dès la migration `20261127194311`. Aucun brouillon de solde n’était présent lors du contrôle. La simulation liste les fichiers et la compatibilité a été examinée dans le code.

Un devis signé par l’ancienne application après `20261127215001` obtient encore son PDF à l’ancien emplacement, sans lien `devis_archive_id`. La nouvelle application peut alors indiquer une archive en attente et en créer une seconde à la reprise. Suspendre les signatures de devis avant le lot et les reprendre une fois le nouveau déploiement actif. [Migration d’archivage](supabase/migrations/20261127215001_archives_devis_signes.sql) · [Recherche d’archive](src/lib/documents-figes.ts)

**Envoi des points d’avancement.** Le réglage est désactivé dans l’organisation de production et `RESEND_API_KEY` est absente de Vercel Production. Conserver le réglage désactivé jusqu’à la configuration de la clé et d’un expéditeur vérifié.

#### Ordre de publication après feu vert

1. Confirmer la sauvegarde restaurable et refaire le dry-run sur le projet Atlas principal. Ouvrir la fenêtre de bascule et suspendre les signatures de devis.
2. Appliquer les migrations de la version candidate dans l’ordre confirmé par la simulation avec `supabase db push --remote=washvttijowldzckfamu --skip-vault`. Contrôler le total et la dernière version dans l’historique selon l’inventaire de la version candidate.
3. Publier `main` sur `origin` pour déclencher le déploiement Production Vercel. Attendre son état **Ready**, vérifier que le domaine canonique sert le commit candidat et que la route d’invitation répond. Reprendre les signatures de devis.
4. Installer le modèle **Invite user** Atlas et configurer le SMTP de production avant d’utiliser les invitations. Les vérifications réelles décrites dans la recette restent en attente.

Les migrations et la publication de `main` attendent l’autorisation de mise en production.

À la date de ce suivi, `develop` ajoute la migration [20261128050930_rattacher_archive_devis_historique.sql](supabase/migrations/20261128050930_rattacher_archive_devis_historique.sql) après les 14 déjà recensées. Le lot de cette branche comprend donc 15 migrations à partir de l’historique vérifié. La reprise rattache le PDF historique émis par le serveur lorsqu’il existe encore. Conserver la pause des signatures pendant la bascule pour éviter les archivages en cours de transition. Voir aussi les [propositions de règles F‑03 et stock](docs/PROPOSITIONS-F03-STOCK.md).

Vérifications ciblées sur `develop` au commit `07595df` avec des données fictives. Les 24 tests unitaires, les 14 assertions pgTAP d’archivage, TypeScript, le lint des fichiers modifiés et le build Next.js passent. La fonction des relances a été contrôlée avec un secret incorrect, un secret correct et deux configurations d’URL, avec la connexion Resend simulée. Les quatre parcours de recette réelle restent à exécuter.

Le lot F‑03 ajoute [20261128063939_f03_structure.sql](supabase/migrations/20261128063939_f03_structure.sql) après le rattachement des archives. Refaire l’inventaire sur la version candidate. Avant la mise en production, vérifier les anciens dossiers web dont le libellé libre ne correspond pas aux catégories reconnues.

En recette finale, ouvrir un dossier de création ou de refonte dans **Cahiers des charges F-03**. Soumettre une première version comme responsable du dossier, la faire valider depuis un compte responsable Digital de la même organisation, puis consigner l’accord comme responsable du dossier. Créer une nouvelle version avant de démarrer et vérifier que ses deux approbations sont nécessaires au passage en **En cours**. Vérifier les pièces déposées dans l’onglet **Documents** et rejouer le démarrage d’un dossier de maintenance sans F‑03.

Contrôles ciblés réussis au commit `10ada08`. PostgreSQL 17 local avec données fictives a exécuté 42 assertions F‑03 et 47 assertions de non-régression Exécution. Les 24 tests unitaires, le lint ciblé et le build Next.js avec TypeScript passent.

### Sauvegarde privée avant les 14 migrations

Le 28 novembre 2026, l’API Supabase ne listait aucune sauvegarde disponible pour `washvttijowldzckfamu` et le PITR était désactivé. Un export logique PostgreSQL 17.12 a été réalisé sur le pooler de session d’Atlas avec TLS `verify-full` et un identifiant CLI temporaire. L’export a utilisé une transaction en lecture seule.

- Dossier privé `%LOCALAPPDATA%\AtlasERP-Backup-20261128-701h7x`, hors du dépôt. L’accès NTFS est limité au compte Windows courant et à `SYSTEM`.
- `atlas-principal.pgcustom` contient les schémas, données, fonctions, déclencheurs, politiques et métadonnées de l’instance, y compris le journal des **35 migrations**. Taille **1 064 579 octets**. La somme SHA-256 `BEF0672D98DBBA14923F9B72369E4E5A2B6385C8C2AE092CF482F9765A5FA4DB` est consignée dans `atlas-principal.sha256`. Les rôles PostgreSQL ont été exportés à part dans `roles-sans-mots-de-passe.sql`, sans leurs mots de passe de connexion PostgreSQL.
- Le dump inclut les données de compte dans `auth.users` et `auth.identities`. Les **15 comptes**, **15 identités** et **15 hachages de mots de passe** étaient présents dans la source. Le transfert vers un autre projet exige de reconfigurer les paramètres du service Auth et ses clés. Les sessions émises avec d’autres clés peuvent nécessiter une nouvelle connexion.
- Le dump inclut les métadonnées de **3 buckets** et **2 objets** Storage. Les fichiers binaires demandent une copie séparée. Les paramètres de plateforme, le SMTP, les Edge Functions et leurs secrets nécessitent aussi leur propre configuration de reprise. [Sauvegardes Supabase](https://supabase.com/docs/guides/platform/backups) · [Restauration d’un projet Supabase](https://supabase.com/docs/guides/self-hosting/restore-from-platform)

**Restauration isolée vérifiée pour les données.** Le SHA-256 a été contrôlé avant l’essai. Sur PostgreSQL 17.12, en boucle locale uniquement, la restauration intégrale s’est arrêtée sur `pg_cron`. La restauration ciblée a abouti en écartant `pg_cron`, `pg_net` et `supabase_vault`, absents de cette distribution Windows. L’archive source reste intacte. Les 11 contrôles de comptage concordent, dont les 15 comptes Auth, 15 identités, 15 hachages de mots de passe, 10 dossiers, 2 devis, 2 signatures, 35 migrations, 3 buckets et 2 objets Storage. Les rôles nécessaires ont été recréés pour l’essai sans réappliquer la propriété ni les droits d’origine. Le serveur de validation est arrêté.

**Validation intégrale encore en attente.** Il faut un PostgreSQL 17 isolé compatible avec Supabase et disposant de `pg_cron`, `pg_net` et `supabase_vault` pour vérifier les objets exclus et les droits d’origine. Les binaires Storage demandent une copie et un contrôle distincts.

### Suspension temporaire des signatures de devis

Procédure préparée pour la prochaine fenêtre de bascule. Le déclencheur a été vérifié hors réseau sur la base restaurée, dans une transaction annulée à la fin du contrôle. L’insertion de devis a reçu le message de suspension. Le PV a atteint ses contraintes ordinaires. Après retrait, le devis a également atteint ses contraintes ordinaires. Le déclencheur est absent en production. Installer le verrou après autorisation et avant toute migration du lot. Le verrou cible les inserts de signatures de devis dans PostgreSQL. Il couvre les liens clients déjà transmis et les formulaires déjà ouverts. Les liens restent consultables et la signature des PV peut continuer. La [fonction appelée par les liens](src/app/signer/%5Bjeton%5D/actions.ts) affiche le message de refus et ne déclenche l’archivage qu’après l’enregistrement de la signature.

Exécuter ces instructions sur le projet principal identifié `washvttijowldzckfamu` uniquement au début de la fenêtre autorisée.

```sql
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE FUNCTION public.refuser_signature_devis_bascule()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Les signatures de devis sont temporairement suspendues. Réessayez après la mise à jour.'
    USING ERRCODE = 'P0001';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.refuser_signature_devis_bascule() FROM PUBLIC;

CREATE TRIGGER suspension_signature_devis_bascule
BEFORE INSERT ON public.signatures
FOR EACH ROW
WHEN (NEW.objet_type = 'devis')
EXECUTE FUNCTION public.refuser_signature_devis_bascule();

COMMIT;
```

Vérifier dans `pg_trigger` que `suspension_signature_devis_bascule` est activé sur `public.signatures`. Attendre la fin ou l’expiration des requêtes de signature déjà démarrées, y compris leur archivage côté Vercel après la transaction SQL. Un lien refusé pendant la pause conserve sa validité jusqu’à son échéance.

Après application du lot, attendre que `https://aag-erp.vercel.app` serve le commit de production prévu et contrôler la lecture d’une fiche de devis et de son archive. Retirer ensuite le verrou.

```sql
BEGIN;
SET LOCAL lock_timeout = '5s';

DROP TRIGGER IF EXISTS suspension_signature_devis_bascule ON public.signatures;
DROP FUNCTION IF EXISTS public.refuser_signature_devis_bascule();

COMMIT;
```

Vérifier l’absence du déclencheur avant d’annoncer la reprise. Si la bascule échoue, garder le verrou en place jusqu’à ce que la version de l’application et l’état de la base soient de nouveau compatibles.

### Procédure de retour arrière

1. Arrêter le lot au premier échec et relever le dernier numéro effectivement inscrit dans `supabase_migrations.schema_migrations`. Les migrations précédentes peuvent déjà être validées. Maintenir la suspension des devis et décider avec le responsable des autres écritures à interrompre avant une restauration.
2. Si aucune migration n’a été validée et que Vercel sert encore `8cd764d`, vérifier la version `20261127000035` et les parcours existants avant de retirer le verrou. Si le schéma a avancé, comparer la réparation ciblée à une restauration avant de reprendre le service.
3. Pour revenir au point de sauvegarde, préserver d’abord les données créées depuis ce point et le journal de l’échec. Vérifier le SHA-256, restaurer sur un PostgreSQL 17 compatible Supabase et contrôler les comptes Auth, leurs identités, les objets métier et l’historique. Recréer ou vérifier les rôles, les configurations Auth et Edge Functions et la disponibilité des objets Storage. Basculer l’application vers la base restaurée seulement après validation. Une restauration en place ou une bascule de base demande une autorisation distincte.
4. Si le nouveau commit est déjà servi, sélectionner le déploiement Vercel de `8cd764d` après vérification de la compatibilité de la base. Contrôler l’URL canonique et la version du schéma, puis reprendre les signatures une fois le couple application/base validé. [Retour à un déploiement Vercel](https://vercel.com/docs/instant-rollback)
