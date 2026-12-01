# Mettre Ventes Pilot IA en ligne

Ce guide s'adresse à une personne qui n'a jamais mis de site en ligne. Comptez environ une heure la première fois. Suivez les étapes dans l'ordre.

À la fin, l'application sera accessible à une adresse publique du type `https://ventes-pilot-ia-production.up.railway.app`.

> **Règle d'or : ne collez jamais un mot de passe ou une clé secrète dans une conversation, un e-mail ou un ticket.** Les secrets se saisissent uniquement dans les écrans prévus à cet effet (Supabase, GitHub, Railway, Brevo), et se rangent dans un gestionnaire de mots de passe.

## Vue d'ensemble

L'application a besoin de trois services, plus un quatrième pour les e-mails :

| Service | Rôle | Où sont les données | Coût |
| --- | --- | --- | --- |
| **Supabase** | Base de données, comptes utilisateurs, fichiers importés | Région UE (Paris) | Gratuit pour tester. Offre Pro (25 $/mois) conseillée avant les vrais clients : sauvegardes quotidiennes et pas de mise en pause. |
| **Railway** | Fait tourner l'application (les pages web) | Région UE (Amsterdam) | Offre Hobby : 5 $/mois, consommation incluse jusqu'à 5 $. |
| **GitHub** | Garde le code. Sert aussi à mettre à jour la base. | — | Déjà en place. |
| **Brevo** | Envoie les e-mails de confirmation d'inscription | UE (France) | Gratuit jusqu'à 300 e-mails par jour. |

Pourquoi Railway plutôt que Vercel : l'application accepte des fichiers de 20 Mo et lit jusqu'à 200 000 lignes, ce qui demande environ 0,5 Go de mémoire pendant quelques secondes. Vercel refuse les envois de plus de 4,5 Mo et son offre gratuite interdit l'usage commercial. Railway n'a pas ces limites.

Gardez sous la main un bloc-notes (ou votre gestionnaire de mots de passe) pour noter quatre informations au fil des étapes :

1. l'adresse du projet Supabase (« Project URL ») ;
2. la clé publique Supabase (« Publishable key ») ;
3. la chaîne de connexion à la base (**secrète**) ;
4. l'adresse publique de l'application.

---

## Étape 1 – Créer le projet Supabase

1. Allez sur [supabase.com](https://supabase.com) et cliquez sur **Start your project**. Choisissez **Continue with GitHub** : vous utiliserez le même compte partout.
2. Créez une organisation si on vous le demande (nom de votre société, offre **Free** pour l'instant).
3. Cliquez sur **New project** et remplissez :
   - **Name** : `ventes-pilot-ia`
   - **Database Password** : cliquez sur **Generate a password**. Il ne doit contenir que des lettres et des chiffres. S'il contient d'autres caractères (`@`, `#`, `/`, `%`…), générez-en un autre. **Copiez-le dans votre gestionnaire de mots de passe.**
   - **Region** : **West EU (Paris)**. Les données restent dans l'Union européenne (RGPD).
   - Laissez cochées les options **Enable Data API** et **Automatically expose new tables** si elles apparaissent.
4. Cliquez sur **Create new project** et attendez une à deux minutes.

### Noter les deux informations publiques

1. Dans le menu de gauche, ouvrez **Project Settings** (roue dentée), puis **API Keys**.
2. Notez la **Publishable key** (commence par `sb_publishable_`). Elle n'est pas secrète : elle est visible dans le navigateur de chaque utilisateur. La sécurité repose sur les règles de la base, qui isolent chaque entreprise.
3. Ouvrez **Data API** (ou le bouton **Connect** en haut) et notez le **Project URL** (du type `https://abcdefgh.supabase.co`).

> N'utilisez **jamais** la clé `service_role` ou `sb_secret_` : l'application n'en a pas besoin.

### Noter la chaîne de connexion (secrète)

1. Cliquez sur le bouton **Connect** en haut de la page du projet.
2. Choisissez l'onglet **Connection String**, type **URI**, méthode **Session pooler**. (Pas « Direct connection » : GitHub ne pourrait pas s'y connecter.)
3. Copiez la chaîne. Elle ressemble à :
   `postgresql://postgres.abcdefgh:[YOUR-PASSWORD]@aws-0-eu-west-3.pooler.supabase.com:5432/postgres`
4. Dans votre gestionnaire de mots de passe, remplacez `[YOUR-PASSWORD]` (crochets compris) par le mot de passe de la base noté plus haut. **Cette chaîne donne un accès complet à la base : elle est secrète.**

---

## Étape 2 – Créer les tables dans la base en ligne

La base est vide. Les tables, les règles d'isolation entre entreprises et l'espace de stockage des fichiers sont décrits dans le dossier `supabase/migrations` du code. Un bouton sur GitHub les applique pour vous.

### Donner la chaîne de connexion à GitHub

1. Ouvrez le dépôt sur GitHub : [github.com/1980ywann-ux/ventes-pilot-ia](https://github.com/1980ywann-ux/ventes-pilot-ia).
2. Cliquez sur **Settings** (en haut à droite du dépôt), puis dans le menu de gauche **Secrets and variables** › **Actions**.
3. Cliquez sur **New repository secret** :
   - **Name** : `SUPABASE_DB_URL`
   - **Secret** : collez la chaîne de connexion complète (avec le mot de passe).
4. Cliquez sur **Add secret**. GitHub ne la réaffichera jamais, même à vous.

### Lancer la mise à jour de la base

1. Toujours sur le dépôt, ouvrez l'onglet **Actions**.
2. Dans la liste de gauche, cliquez sur **Mettre à jour la base en ligne**.
3. Cliquez sur **Run workflow** (à droite), laissez la branche `main`, puis **Run workflow**.
4. Après une à deux minutes, une coche verte apparaît. En cliquant dessus, l'étape « Migrations qui vont être appliquées » liste six fichiers.

Si la croix est rouge, ouvrez l'étape en erreur et reportez-vous à la section [En cas de problème](#en-cas-de-problème).

Pour vérifier : dans Supabase, **Table Editor** doit maintenant montrer les tables `organisations`, `sources`, `imports`, `lignes_ventes`…

---

## Étape 3 – Mettre l'application en ligne sur Railway

1. Allez sur [railway.com](https://railway.com) et cliquez sur **Login** › **Login with GitHub**.
2. Choisissez l'offre **Hobby** (5 $/mois) dans **Account Settings › Plans**. L'essai gratuit suffit pour un premier test, mais l'application s'arrête à la fin de l'essai.
3. Cliquez sur **New Project** › **Deploy from GitHub repo**.
4. Si Railway demande l'accès à GitHub, cliquez sur **Configure GitHub App** et autorisez **uniquement** le dépôt `ventes-pilot-ia`.
5. Choisissez `1980ywann-ux/ventes-pilot-ia`. Railway lance une première construction : **elle va échouer, c'est normal**, il lui manque les réglages ci-dessous.

### Choisir la région européenne

1. Cliquez sur le service `ventes-pilot-ia`, puis sur l'onglet **Settings**.
2. Dans **Deploy › Regions**, choisissez **EU West (Amsterdam)**.

### Obtenir l'adresse publique

1. Toujours dans **Settings**, section **Networking**, cliquez sur **Generate Domain**.
2. Railway affiche une adresse du type `ventes-pilot-ia-production.up.railway.app`. Notez-la **précédée de `https://`**, sans `/` à la fin. Exemple : `https://ventes-pilot-ia-production.up.railway.app`.

### Saisir les variables

1. Ouvrez l'onglet **Variables** du service, puis **Raw Editor**.
2. Collez ces lignes en remplaçant les valeurs par les vôtres :

   ```
   NEXT_PUBLIC_SUPABASE_URL=https://abcdefgh.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   SITE_URL=https://ventes-pilot-ia-production.up.railway.app
   ```

3. Cliquez sur **Update Variables**, puis sur **Deploy** (bandeau violet en haut) pour appliquer.
4. Attendez trois à cinq minutes. L'onglet **Deployments** doit afficher **Success** (ou **Active**).

Ne mettez **pas** `ANTHROPIC_API_KEY` pour l'instant : le commentaire IA reste désactivé, le reste fonctionne. Voir [Activer le commentaire IA](#facultatif--activer-le-commentaire-ia).

---

## Étape 4 – Régler les comptes utilisateurs dans Supabase

Dans Supabase, menu **Authentication**.

### Adresses autorisées

**URL Configuration** :

- **Site URL** : l'adresse publique, par exemple `https://ventes-pilot-ia-production.up.railway.app`.
- **Redirect URLs** › **Add URL** : la même adresse suivie de `/**`, par exemple `https://ventes-pilot-ia-production.up.railway.app/**`.

Cliquez sur **Save**.

### Règles de connexion

**Sign In / Providers** (ou **Providers › Email**) :

- **Enable Email provider** : activé ;
- **Confirm email** : activé (obligatoire : une personne doit prouver qu'elle possède l'adresse) ;
- **Secure email change** : activé.

Dans la partie mots de passe (**Password** ou **Attack Protection**, selon la version) :

- **Minimum password length** : `10` ;
- **Password requirements** : *Lowercase, uppercase letters and digits*.

Ce sont les mêmes règles qu'en développement.

---

## Étape 5 – Brancher l'envoi des e-mails (Brevo)

Sans cette étape, Supabase n'envoie les e-mails de confirmation qu'aux membres de votre équipe Supabase, et deux par heure au maximum : vos clients ne pourraient pas créer de compte.

### Côté Brevo

1. Créez un compte sur [brevo.com](https://www.brevo.com) (offre gratuite).
2. Ajoutez et vérifiez un expéditeur : menu **Expéditeurs, domaines et IP dédiées** › **Expéditeurs** › **Ajouter un expéditeur**. Prenez une adresse que vous lisez ; Brevo y envoie un code de vérification.
   Plus tard, avec un nom de domaine à vous (par exemple `contact@votre-societe.fr`), les e-mails arriveront moins souvent dans les indésirables.
3. Ouvrez **SMTP & API** › onglet **SMTP** › **Générer une nouvelle clé SMTP**. Notez dans votre gestionnaire de mots de passe :
   - le **serveur** : `smtp-relay.brevo.com`, **port** `587` ;
   - l'**identifiant** (du type `8a1b2c001@smtp-brevo.com`) ;
   - la **clé SMTP** (**secrète**).

### Côté Supabase

1. **Authentication › Emails › SMTP Settings** › **Enable Custom SMTP** :
   - **Sender email** : l'adresse vérifiée chez Brevo ;
   - **Sender name** : `Ventes Pilot IA` ;
   - **Host** : `smtp-relay.brevo.com` ; **Port** : `587` ;
   - **Username** : l'identifiant Brevo ; **Password** : la clé SMTP.
   - **Save**.
2. **Authentication › Rate Limits** : passez **Rate limit for sending emails** à `30` par heure.
3. **Authentication › Emails › Templates › Confirm signup** :
   - **Subject** : `Confirmez votre adresse e-mail – Ventes Pilot IA`
   - **Message body** : remplacez tout le contenu par celui du fichier [`supabase/templates/confirmation.html`](../supabase/templates/confirmation.html) (à partir de `<h2>`).
   - **Save**.

Ce modèle met le message en français et rend le lien valable même s'il est ouvert sur un autre appareil (par exemple inscription sur ordinateur, e-mail lu sur téléphone).

---

## Étape 6 – Vérifier que tout marche

1. Ouvrez l'adresse publique dans votre navigateur. La page de connexion s'affiche.
2. Créez un compte avec votre adresse e-mail. Vous recevez l'e-mail de confirmation en français (regardez dans les indésirables la première fois).
3. Cliquez sur le lien : vous arrivez sur la liste des entreprises.
4. Créez une entreprise **fictive**, une source, puis importez un petit fichier **inventé**.
5. Vérifiez que le tableau de bord affiche les chiffres.

> Tant que les mentions légales, la politique de confidentialité et le contrat de traitement des données (RGPD) ne sont pas prêts, **n'importez aucune donnée réelle** et n'invitez pas de vrais clients.

---

## Facultatif – Activer le commentaire IA

1. Créez une clé sur [console.anthropic.com](https://console.anthropic.com) (**API Keys** › **Create Key**) et fixez un plafond de dépense mensuel dans **Billing › Limits**.
2. Dans Railway, onglet **Variables** du service : **New Variable**, nom `ANTHROPIC_API_KEY`, valeur la clé. Cliquez sur **Deploy**.
3. Dans l'application, un administrateur active l'option dans **Équipe**.

Seuls des totaux sont envoyés à Anthropic, jamais les lignes de vente. Mentionnez-le tout de même dans votre politique de confidentialité.

---

## Ensuite : les mises à jour

- Chaque fois qu'une modification est fusionnée dans la branche `main` sur GitHub, Railway reconstruit et remet en ligne l'application tout seul, en quelques minutes.
- **Si la modification ajoute un fichier dans `supabase/migrations`**, relancez d'abord **Actions › Mettre à jour la base en ligne › Run workflow** (étape 2), puis vérifiez que le déploiement Railway est passé. La description de la modification le signale.

---

## En cas de problème

| Ce que vous voyez | Cause probable | Que faire |
| --- | --- | --- |
| GitHub Actions : « Le secret SUPABASE_DB_URL manque » | Secret absent ou mal nommé | Étape 2 : le nom doit être exactement `SUPABASE_DB_URL`. |
| GitHub Actions : `password authentication failed` | Mot de passe faux dans la chaîne | Supabase › **Project Settings › Database › Reset database password**, puis refaites la chaîne et mettez à jour le secret (**Update secret**). |
| GitHub Actions : `failed to connect`, `network is unreachable` | Chaîne « Direct connection » au lieu de « Session pooler » | Reprenez la chaîne « Session pooler » (étape 1). |
| GitHub Actions : `invalid URL escape` ou `parse` | Caractère spécial dans le mot de passe | Générez un mot de passe sans caractères spéciaux (Reset database password). |
| Railway : construction en échec, message sur `NEXT_PUBLIC_SUPABASE_URL` | Variables absentes | Étape 3 › Saisir les variables, puis **Deploy**. |
| Page d'erreur sur l'adresse publique | Déploiement en cours ou en échec | Railway › **Deployments** › cliquez sur le dernier › **View logs**. |
| Pas d'e-mail de confirmation | SMTP non configuré ou expéditeur non vérifié | Étape 5. Brevo › **Statistiques › Logs** montre si l'e-mail est parti. |
| « Lien invalide ou expiré » après clic | Modèle d'e-mail non remplacé, ou lien de plus d'une heure | Étape 5 › modèle « Confirm signup » ; se réinscrire pour recevoir un nouveau lien. |
| Le lien de l'e-mail mène à `localhost` | Site URL non réglée dans Supabase | Étape 4 › Adresses autorisées. |
| Le projet Supabase est « Paused » | Offre gratuite inactive depuis 7 jours | Bouton **Restore project**. Passez en Pro avant les vrais clients. |

## Avant les vrais clients

- Passer Supabase en offre **Pro** (sauvegardes quotidiennes, pas de mise en pause).
- Prendre un nom de domaine (par exemple `app.votre-societe.fr`), l'ajouter dans Railway (**Settings › Networking › Custom Domain**), puis mettre à jour `SITE_URL` (Railway) et les adresses autorisées (Supabase, étape 4).
- Mentions légales, CGV, politique de confidentialité, registre des traitements et contrat de sous-traitance (DPA) avec Supabase, Railway, Brevo et, si le commentaire IA est activé, Anthropic.
