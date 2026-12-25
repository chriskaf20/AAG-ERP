# Direction artistique Atlas ERP — espace de gestion premium

Objectif : une interface de travail moderne, cohérente et immédiatement lisible, pour les cinq rôles de l'ERP. La refonte conserve l'identité Atlas Africa Group (marine #0B1F4B, or #C9A13B), les routes, les autorisations, les données et les traitements existants. Aucune nouvelle bibliothèque UI n'est requise.

## Système visuel

- Fond applicatif gris bleu très clair ; cartes blanches, séparations discrètes, surfaces et élévation homogènes ; équivalents en thème sombre.
- Marine pour la navigation et les actions principales, or pour l'élément actif et les accents ; vert/rouge/ambre pour les états explicites, jamais la couleur seule.
- Geist conservée ; titres à hiérarchie forte, chiffres tabulaires, libellés lisibles ; coins cohérents et espacement responsive.
- Menus, en-têtes et contrôles accessibles au clavier ; recherche disponible également sur téléphone ; respect de la réduction des animations.

## Écrans et composants

1. **Connexion** : composition à deux panneaux sur bureau, marque et domaines métier, formulaire focalisé et affichage/masquage du mot de passe ; composition compacte sur mobile.
2. **Navigation** : identité de l'organisation, groupes métier existants, compte, état actif et recherche/notifications ; actions d'en-tête passent sur une seconde ligne si l'espace est insuffisant.
3. **Tableau de bord** : quatre indicateurs principaux puis visualisation du chiffre d'affaires (facturé, encaissé, signé), répartition des dossiers, indicateurs opérationnels supplémentaires auparavant tronqués et actions récentes. Conserve la permission de chaque indicateur et les données réelles fournies par les RPC.
4. **Outils internes** : cartes, champs, boutons, tableaux, états de chargement, onglets et kanban réutilisent le même système visuel, sans modification de leurs règles métier.
5. **Portail client** : navigation et accès existants, dossiers et pièces partagées présentés dans des cartes et listes claires. Les fonctions Supabase de contrôle d'accès restent inchangées.

## Recette et limites

Vérifier bureau, mobile étroit et thème sombre ; confirmer l'absence de débordement horizontal global, le menu, les contrôles clavier et le formulaire de connexion. Une maquette de tableau de bord avec données synthétiques peut illustrer les composants sans accéder à la base de production ; elle ne doit jamais être publiée comme une route de démonstration ouverte. Tester ensuite chaque rôle avec la pile Supabase de recette avant fusion de la branche. Les chiffres des captures de design sont fictifs ; les écrans de l'application gardent les données réelles et leurs permissions.

### Contrôle de cette branche

- Vérification visuelle locale (Chromium), vues synthétiques clair/sombre et largeurs 320, 360, 390, 768, 1024 et 1440 px : aucun débordement horizontal global après correction du tableau accessible du graphique.
- Recherche et menu mobiles, affichage/masquage du mot de passe et validation d’adresse non Atlas contrôlés dans le navigateur. La maquette temporaire a été retirée, la règle proxy n'a pas été modifiée dans la branche finale.
- 12/12 tests Playwright publics (bureau et mobile), 53/53 tests unitaires, 949/949 vérifications SQL PGlite, TypeScript, ESLint et build réussis. Les tests connectés sur Supabase isolé et la validation CI distante restent requis avant production.

### Connexion — direction artistique affinée

Portail de connexion immersif marine et or : logo Atlas original en filigrane grand format (composition CSS, fichier d'origine inchangé), fond architectural discret, titre éditorial Playfair Display et interface Manrope. Polices variables auto-hébergées, limitées à l'espace d'authentification ; fichiers OFL 1.1 provenant de Fontsource (`@fontsource-variable/manrope` 5.3.2 et `@fontsource-variable/playfair-display` 5.3.1), licences incluses. Champs avec icônes, action principale dorée, adaptation clair/sombre et mobile. Aucun changement aux actions Auth.

Recette de l'écran de connexion affiné : rendu vérifié en navigateur sur six dimensions et les thèmes clair/sombre, aucune erreur JavaScript ni débordement horizontal ; polices auto-hébergées chargées, CTA doré observé, validation d'adresse et visibilité du mot de passe vérifiées. Build de production et 12/12 tests Playwright publics (bureau/mobile) réussis sur environnement isolé.
