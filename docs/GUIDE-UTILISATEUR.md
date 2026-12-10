# Guide utilisateur — ERP Atlas

Adresse : https://aag-erp.vercel.app (bientôt https://erp.atlasafricagroup.com).
Connectez-vous avec votre adresse Atlas et le mot de passe initial communiqué par votre administrateur. À votre première connexion, choisissez un mot de passe personnel. Les titulaires des rôles Direction, Finance et RH, ou Administrateur saisissent en plus un
**code à 6 chiffres** (application Google Authenticator, Microsoft Authenticator ou Authy) : à la
première connexion, scannez le QR code affiché. Après 5 essais manqués, la connexion est bloquée 15 minutes.

Vous pouvez cumuler plusieurs rôles dans une organisation. Chaque attribution Opérations porte sur un département. Le rôle Client ouvre le portail des dossiers et pièces rattachés au client.

## Circuit d'un dossier

Nouveau → En vérification → (Complément requis) → Accepté → Devis envoyé → En lancement → En cours →
Livré → (Réserves) → Réceptionné à facturer → Clôturé. Sorties avec motif : Refusé, Classé sans suite.
Les étapes sont bloquées tant que les conditions ne sont pas remplies (signature, acompte, PV…) :
le message affiché indique ce qui manque.

## Direction

- **Tableau de bord** : indicateurs, alertes, devis et bons de commande à valider.
- **Dossiers** : valider la décision de vérification (F-02) pour passer un dossier en « Accepté ».
- **Validation** : devis et bons de commande au-delà du seuil (Paramètres) attendent votre accord.

## Administrateur

- Dans **Administration → Utilisateurs**, le crayon modifie le nom, l’adresse de connexion et le téléphone. Le lien **Modifier les rôles et départements** ouvre les attributions du membre.
- La clé permet de définir un mot de passe temporaire à transmettre en privé. Le titulaire doit le remplacer à sa prochaine connexion.
- **Désactiver** coupe l’accès. **Réactiver** permet une nouvelle connexion avec les rôles conservés. **Supprimer** exige une confirmation et retire définitivement la connexion, les rôles et l’accès au portail. Les documents signés et le nom de leur auteur restent consultables dans l’historique.
  Vous pouvez aussi y modifier les paramètres de l’entreprise (RCCM, NIF, Id. Nat., logo, TVA, seuil, acompte, garantie, taux CDF,
  délai de réception tacite) et consulter le journal d’audit et les erreurs serveur.
- Activer l'envoi réel des relances et des points d'avancement (Paramètres, mode « simulation » par défaut).

## Opérations — clients et devis

- **Clients** : fiche, contacts, documents légaux (RCCM, NIF, Id. Nat.).
- **Nouveau dossier** (F-01) : client, besoin, pièces reçues.
- **Devis** : lignes depuis le catalogue de services, acompte, validité ; soumission au gérant si le
  seuil est dépassé ; envoi au client avec **lien de signature à distance** (copiable, renouvelable).


## Finance et RH — facturation

- **Factures** : l'acompte se crée depuis le devis signé ; le solde est calculé automatiquement
  (contrat − factures émises). Avant d'émettre, le montant affiché est confirmé ; « Actualiser le
  montant » recalcule un brouillon devenu ancien.
- **Normalisation DGI** : saisir le numéro FN et le code DEF après émission.
- **Paiements** : enregistrer chaque encaissement (banque, caisse, mobile money) ; le reçu PDF est généré.
- **Avoirs** : nature obligatoire — *geste commercial* (non refacturé) ou *correction* (le montant
  revient dans le reste à facturer).
- Un dossier ne se clôture que si tout est facturé et payé, avec l'avis client saisi.

## Opérations — suivi des dossiers

- **Vérification** (F-02) puis demande de compléments si nécessaire.
- **Lancement** : devis signé, acompte encaissé, PV de lancement signé.
- **Missions** : créer la mission (terrain ou interne), affecter les agents, suivre les rapports.
- **Points d'avancement** hebdomadaires et **incidents** (un incident grave ouvert bloque « Livré »).
- **Réception** : PV F-05/F-06 signé par le client, réserves avec date de levée et justificatif ;
  sans réponse du client, réception tacite après le délai paramétré.

## Finance et RH — personnel

- **Employés** : créer la fiche (matricule EMP-0001 attribué automatiquement), poste, département,
  compte utilisateur lié (facultatif).
- **Annuaire** : Administrateur et Finance et RH. **Données sensibles** (salaire, CNSS, contrats, documents) : mêmes rôles ;
  chaque employé voit sa propre fiche depuis « Mon profil ».
- **Permis de conduire et aptitude médicale** : date d'expiration obligatoire ; alerte en tête de la liste
  30 jours avant l'échéance ; « Apte à conduire » exige les deux documents valides.
- **Sortie** : date et motif, case de confirmation ; la fiche est close, les contrats terminés, les rôles
  retirés et la connexion bloquée. Une réembauche crée une nouvelle fiche.

## Opérations — terrain

- **Mes missions** : seulement les missions où vous êtes affecté, celles du jour en premier.
- **Rapport d'intervention** : travaux réalisés, photos (compressées, renvoyées automatiquement si
  le réseau coupe), position GPS facultative, signature du client au doigt.
- Une fois signé, le rapport ne se modifie plus ; le PDF est disponible dans la mission.

## Client — portail et signature

Le menu Portail client affiche les dossiers qui vous sont rattachés et les documents partagés avec vous.

Le client reçoit un lien, lit le document, saisit son nom, coche son accord et signe au doigt ou à
la souris. Le document signé est figé et archivé en PDF.
