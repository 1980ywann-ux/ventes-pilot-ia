/**
 * Adresse publique de l'application (ex. https://ventes.exemple.fr), sans « / » final.
 * En ligne, l'hébergeur place l'application derrière un relais : l'adresse vue par le
 * serveur n'est pas celle du navigateur. SITE_URL la fixe ; à défaut (en local), on
 * reprend celle de la requête.
 */
export function adresseDuSite(repli: string): string {
  const fixee = process.env.SITE_URL?.trim().replace(/\/+$/, "");
  if (fixee && /^https?:\/\/[^/\s]+$/i.test(fixee)) return fixee;
  return repli.replace(/\/+$/, "");
}
