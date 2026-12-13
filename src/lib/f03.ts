type ChampF03 = { nom: string; libelle: string; aide?: string }
export type ContenuF03 = Record<string, string | undefined>

const web: ChampF03[] = [
  { nom: "objectif", libelle: "Objectif du site" },
  { nom: "public_vise", libelle: "Public visé et résultat attendu" },
  { nom: "langues", libelle: "Langues" },
  { nom: "pages", libelle: "Pages et contenus attendus" },
  { nom: "exclusions", libelle: "Exclusions", aide: "Indiquez « Aucune » si le périmètre est complet." },
  { nom: "fonctionnalites", libelle: "Fonctionnalités", aide: "Précisez les outils attendus ou le motif si non applicable." },
  { nom: "domaine", libelle: "Nom de domaine" },
  { nom: "hebergement", libelle: "Responsable de l’hébergement" },
  { nom: "date_mise_en_ligne", libelle: "Date cible de mise en ligne" },
  { nom: "remise_acces", libelle: "Responsable de la remise des accès" },
  { nom: "contenus", libelle: "Apports du client et échéances", aide: "Consignez les références utiles sans saisir de mot de passe." },
  { nom: "criteres_reception", libelle: "Critères de réception F-05" },
  { nom: "formation", libelle: "Formation et remise des accès", aide: "Indiquez « Non applicable » si aucune tâche n’est prévue." },
  { nom: "interlocuteur_client", libelle: "Interlocuteur client habilité" },
]

const communs: ChampF03[] = [
  { nom: "objectif", libelle: "Objectif de la prestation" },
  { nom: "interlocuteur_client", libelle: "Interlocuteur client habilité" },
  { nom: "exclusions", libelle: "Exclusions du périmètre", aide: "Indiquez « Aucune » si nécessaire." },
  { nom: "contenus", libelle: "Apports du client et échéances", aide: "Ne saisissez aucun mot de passe." },
  { nom: "date_livraison", libelle: "Date cible de livraison ou de fin de prestation" },
  { nom: "criteres_reception", libelle: "Critères de réception" },
]

const rubriques: Record<string, ChampF03[]> = {
  AFF: [
    { nom: "contexte", libelle: "Contexte et enjeux du projet" },
    { nom: "parties_prenantes", libelle: "Parties prenantes et responsabilités" },
    { nom: "livrables", libelle: "Livrables et résultats attendus" },
    { nom: "jalons", libelle: "Étapes et échéances intermédiaires" },
    { nom: "contraintes", libelle: "Contraintes et risques du projet" },
  ],
  SUP: [
    { nom: "articles", libelle: "Articles et spécifications techniques" },
    { nom: "quantites", libelle: "Quantités et unités" },
    { nom: "qualite", libelle: "Normes, contrôle qualité et garanties" },
    { nom: "livraison", libelle: "Lieu et conditions de livraison" },
    { nom: "transport", libelle: "Transport et documents à fournir" },
  ],
  PEF: [
    { nom: "missions", libelle: "Missions et sites d’intervention" },
    { nom: "effectifs", libelle: "Effectifs et qualifications" },
    { nom: "horaires", libelle: "Horaires et fréquence des prestations" },
    { nom: "equipements", libelle: "Équipements et moyens nécessaires" },
    { nom: "niveau_service", libelle: "Niveau de service et indicateurs de suivi" },
  ],
  DIG: [
    { nom: "utilisateurs", libelle: "Utilisateurs et usages attendus" },
    { nom: "fonctionnalites", libelle: "Fonctionnalités et livrables numériques" },
    { nom: "integrations", libelle: "Environnement technique et intégrations" },
    { nom: "securite", libelle: "Sécurité, accès et données à protéger" },
    { nom: "deploiement", libelle: "Déploiement, formation et assistance" },
  ],
  AUTRE: [
    { nom: "prestations", libelle: "Prestations et livrables attendus" },
    { nom: "contraintes", libelle: "Contraintes et conditions de réalisation" },
  ],
}

export function champsF03(modele: string): ChampF03[] {
  if (modele === "WEB") return web
  const metier = Object.hasOwn(rubriques, modele) ? rubriques[modele] : rubriques.AUTRE
  return [...communs.slice(0, 2), ...metier, ...communs.slice(2)]
}

export function estDateF03(nom: string) {
  return nom === "date_livraison" || nom === "date_mise_en_ligne"
}
