# Ventes Pilot IA

Application web SaaS B2B, en français, qui fusionne les fichiers de ventes d'un site de loisirs, contrôle leur qualité et calcule des indicateurs fiables.

**État : MVP complet.** Les huit points du cahier des charges sont couverts :

1. import CSV et Excel ;
2. prévisualisation et validation des paramètres de lecture ;
3. association des colonnes aux champs normalisés, avec un modèle mémorisé par source ;
4. contrôle des données manquantes et détection des doublons potentiels ;
5. tableau de bord : CA, volumes, panier moyen, évolution mensuelle, classement des activités ;
6. filtres par période, activité et source ;
7. rapport synthétique imprimable (PDF via le navigateur) et export CSV ;
8. commentaire généré par IA, uniquement à partir des indicateurs calculés, avec ses limites affichées.

Contraintes tenues : aucun chiffre calculé par l'IA ni estimé, doublons potentiels jamais écartés automatiquement, ventes brutes / remboursements / CA net distingués, une même transaction présente dans plusieurs sources comptée une seule fois, isolation des données par entreprise.

## Ce que fait l'étape 1

- Création de compte avec confirmation de l'adresse e-mail obligatoire, puis connexion et déconnexion.
- Création d'une entreprise : son créateur en devient administrateur.
- Deux rôles (PRD H13) :
  - **Administrateur** : configure, invite, gère les rôles.
  - **Lecteur** : consulte.
- Invitation par adresse e-mail : la personne rejoint l'entreprise à sa connexion, une fois son adresse confirmée.
- Sources de ventes : nom, type, base HT/TTC (H1) et priorité (H5).
- Journal d'audit des actions (membres, invitations, sources), sans contenu de ventes.
- Une entreprise garde toujours au moins un administrateur.

## Ce que fait l'étape 2 (import de fichiers)

- Dépôt d'un fichier `.csv` ou `.xlsx` de 20 Mo et 200 000 lignes au plus (PRD H9), rattaché à une source.
- Le format est identifié d'après le contenu, pas l'extension. Sont refusés, avec la marche à suivre :
  - les anciens `.xls` ;
  - les classeurs à macros (`.xlsm` ou `.xlsx` piégé) ;
  - les archives anormalement compressées ;
  - les fichiers binaires.
- **Empreinte SHA-256** : le même fichier ne peut pas être importé deux fois dans une entreprise. L'utilisateur est renvoyé vers l'import existant (H18).
- Le fichier d'origine est conservé tel quel dans un espace de stockage privé, cloisonné par entreprise. Il ne peut être ni modifié ni remplacé.
- Prévisualisation (écran E4) : les 20 premières lignes, le nombre de lignes et de colonnes, et des avertissements :
  - en-têtes dupliqués ou vides ;
  - lignes irrégulières ;
  - cellules fusionnées ;
  - formules sans valeur ;
  - caractères mal décodés.
- Pour un CSV, l'encodage (UTF-8, Windows-1252, UTF-16) et le séparateur (`;` `,` tabulation `|`) sont détectés, puis modifiables avec un aperçu immédiat.
- Pour un classeur Excel, la feuille est choisie : par défaut, la première qui contient des données. Les dates en numéro de série s'affichent en jj/mm/aaaa.
- Les formules ne sont jamais exécutées : on lit la valeur enregistrée par Excel.
- Les nombres et les dates sont gardés tels quels. Leur interprétation (virgule décimale, jj/mm ou mm/jj) se fera à l'étape 3, avec confirmation de l'utilisateur.
- L'administrateur valide les paramètres de lecture ou supprime l'import, avec confirmation. Le lecteur consulte.

## Association des colonnes (point 3)

- Champs normalisés : date (obligatoire), heure, n° de transaction, activité ou produit, catégorie, quantité, prix unitaire, montant (obligatoire), taux de TVA, moyen de paiement. La source vient de l'import.
- Proposition automatique d'après les en-têtes (synonymes courants, sans accents ni casse) et les valeurs (une colonne « Date » qui ne contient pas de dates n'est pas retenue). Pour une source HT, « Montant HT » est préféré à « Montant TTC », et inversement.
- Formats détectés puis confirmés : jour/mois, mois/jour ou ISO pour les dates (signalé quand le fichier ne permet pas de trancher), virgule ou point décimal. Sont aussi lus : « 1 234,56 € », « (15,00) », « 15,00- », dates en toutes lettres, numéros de série Excel.
- Avant validation, l'écran montre le résultat sur tout le fichier : lignes valides, à vérifier, rejetées, période et montant.
- L'association validée est mémorisée pour la source : le fichier suivant la reprend, même si ses colonnes sont dans un autre ordre.

## Contrôle qualité et doublons (point 4)

- **Rejetées** (jamais comptées, mais consultables) : date ou montant absent ou illisible, ligne de total ou de sous-total.
- **À vérifier** (comptées) : quantité × prix ≠ montant, quantité illisible, date future, montant à zéro, TVA illisible…
- **Doublon potentiel** : ligne identique (date, heure, n°, activité, quantité, montant) à une ligne déjà présente pour la même source, dans le même fichier ou dans un import qui chevauche. Il **reste compté** et signalé partout ; un administrateur l'écarte (par ligne ou pour tout le fichier), et peut revenir en arrière. Rien n'est supprimé.
- **Même transaction dans plusieurs sources** : même n° de transaction, même date, même montant TTC. Elle est comptée une seule fois, dans la source de meilleure priorité ; la ligne de l'autre source reste visible. Sans n° de transaction, deux sources ne sont jamais rapprochées.
- Chaque import affiche son rapport : compteurs, anomalies, période, chevauchement avec un autre import de la même source.

## Indicateurs (points 5 à 7)

Calculés en SQL (`supabase/migrations/20261201000004_indicateurs.sql`), avec les droits de l'utilisateur (RLS) :

- ventes brutes (lignes positives), remboursements (lignes négatives), **CA net = brutes − remboursements**, en TTC et HT ;
- transactions (un n° de ticket, facture ou réservation un jour donné dans une source ; une ligne sans n° compte pour une) et panier moyen ;
- volume vendu, évolution par jour ou par mois, classement des activités, répartition par source, jour de semaine et moyen de paiement ;
- comparaison avec la période précédente de même durée.

Le HT ou le TTC manquant est calculé avec le taux de TVA de la ligne, sinon le taux par défaut de la source (20 % sauf indication).

## Commentaire IA (point 8)

- Désactivé par défaut. Un administrateur l'active dans « Équipe » ; le serveur doit avoir la variable `ANTHROPIC_API_KEY`.
- Seuls des agrégats sont envoyés (totaux, mois, 10 premières activités, sources, qualité), jamais de lignes de vente. Les variations sont calculées par l'application et fournies telles quelles.
- Tout nombre du commentaire absent des indicateurs fournis est signalé à l'écran. Les limites sont affichées sous le texte.

## Isolation des données

Critère de validation de l'étape 1 : *test d'isolation entre deux entreprises réussi*.

- Chaque table métier porte `organisation_id`. **PostgreSQL applique l'isolation par Row Level Security** : le code applicatif n'est jamais la seule barrière.
- L'application n'utilise aucune clé de service : chaque requête part avec la session de l'utilisateur.
- Les identifiants sont des UUID aléatoires. Une entreprise dont on n'est pas membre répond « introuvable », exactement comme un identifiant qui n'existe pas.
- On n'entre dans une entreprise qu'en la créant ou par invitation. Personne ne peut s'y ajouter seul ni y ajouter quelqu'un sans son accord.
- Une ligne ne peut pas changer d'entreprise.
- Rien n'est mis en cache côté serveur : aucune donnée ne peut passer d'une entreprise à l'autre par un cache.

Deux niveaux de tests le vérifient :

| Commande | Ce qui est testé | Prérequis |
| --- | --- | --- |
| `npm test` | 158 tests : RLS des tables et du stockage, garde qui échoue si une nouvelle table oublie la RLS ou `organisation_id`, lecture des fichiers, association des colonnes sur 3 structures fictives (caisse, réservations en ligne, factures Excel HT), contrôles, doublons, fusion des sources et exactitude des indicateurs sur l'exemple de référence | PostgreSQL 16 |
| `npm run test:e2e` | 84 vérifications dans un vrai navigateur : inscription, invitation, import, association des colonnes, intégration, doublons, deux sources, tableau de bord, filtres, rapport, export, refus d'accès entre entreprises, appels directs à l'API et au stockage Supabase | Supabase local + `npm run dev` |

`npm test` tourne automatiquement sur GitHub à chaque envoi (`.github/workflows/verifications.yml`).

## Démarrer en local

Prérequis : Node 22, Docker.

```bash
npm install
npx supabase start          # base, authentification, boîte mail de test (Mailpit)
cp .env.example .env.local  # puis y mettre l'URL et la clé « publishable » affichées par supabase start
npm run dev                 # http://localhost:3000
```

Les e-mails de confirmation arrivent dans Mailpit : http://127.0.0.1:54324.

Tests :

```bash
npm test            # isolation en base (PostgreSQL sur localhost:5432, voir DATABASE_URL_ADMIN)
npm run test:e2e    # bout en bout (Supabase local et npm run dev lancés)
```

## Mettre en ligne

Guide pas à pas, pour débutant : [docs/mise-en-ligne.md](docs/mise-en-ligne.md).

En résumé :

- **Supabase** hébergé en région UE (Paris). Le schéma est appliqué par le workflow manuel « Mettre à jour la base en ligne » (`.github/workflows/base-en-ligne.yml`), avec le secret GitHub `SUPABASE_DB_URL` (chaîne « Session pooler »).
- **Railway** (région EU West) fait tourner `next start`, configuré par `railway.json`. Un serveur Node classique plutôt qu'une plateforme « serverless » : dépôts de 20 Mo, lecture de 200 000 lignes (environ 0,5 Go de mémoire en pointe), intégration qui peut durer plusieurs minutes.
- Variables de l'application : `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SITE_URL` (adresse publique, utilisée pour les liens de confirmation : derrière le relais de l'hébergeur, le serveur ne voit pas l'adresse publique), et facultativement `ANTHROPIC_API_KEY`.
- Authentication : Site URL et Redirect URLs, confirmation d'e-mail, mots de passe de 10 caractères avec minuscules, majuscules et chiffres, SMTP UE (Brevo), modèle d'e-mail `supabase/templates/confirmation.html`.

## Structure

```
supabase/migrations/      schéma, RLS, fonctions (source de vérité de la sécurité)
supabase/tests/           imitation minimale de Supabase pour tester sur PostgreSQL nu
src/proxy.ts              rafraîchit la session, renvoie les visiteurs vers /connexion
src/lib/supabase/         clients Supabase côté serveur
src/lib/organisation.ts   chargement de l'entreprise et du rôle (introuvable si non-membre)
src/lib/import/           lecture des fichiers : format, encodage, séparateur, CSV, Excel, aperçu (code pur, testé)
src/lib/ventes/           champs, interprétation, association, contrôle qualité, indicateurs (code pur, testé)
src/lib/ia/               commentaire IA et vérification de ses chiffres
src/app/connexion/        inscription, connexion, déconnexion
src/app/entreprises/      choix et création d'entreprise
src/app/e/[orgId]/        espace d'une entreprise : tableau de bord, imports, sources, équipe, rapport, export
tests/db/                 tests d'isolation (Vitest + PostgreSQL), jeu fictif
tests/import/             tests de lecture de fichiers, fichiers fictifs générés
tests/e2e/                scénario navigateur (Playwright)
```

## Limites connues

- L'application n'envoie pas encore d'e-mail d'invitation : l'administrateur prévient la personne lui-même.
- L'intégration lit le fichier entier pendant la requête (20 Mo, 200 000 lignes au plus) : suffisant pour le MVP ; une file de traitement en tâche de fond serait à prévoir au-delà.
- Une association ou un taux de TVA modifiés après coup ne s'appliquent qu'en réintégrant le fichier (« Modifier l'association des colonnes »).
- Une analyse antivirus des fichiers déposés reste à brancher avant la mise en production.
- Le rapport PDF passe par l'impression du navigateur (« Enregistrer en PDF »).
