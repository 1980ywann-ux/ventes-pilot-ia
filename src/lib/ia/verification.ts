// Vérification déterministe d'un commentaire IA : tout nombre qu'il cite
// doit figurer dans les indicateurs qui lui ont été fournis.

/** Nombres présents dans les données, sous les formes qu'un rédacteur peut employer. */
function nombresAutorises(donnees: unknown): Set<string> {
  const ensemble = new Set<string>();
  const ajouter = (n: number) => {
    for (const v of [n, Math.abs(n), Math.round(n), Math.round(Math.abs(n)), Math.round(n * 10) / 10, Math.round(Math.abs(n) * 10) / 10]) {
      ensemble.add(String(v));
    }
  };
  const parcourir = (x: unknown) => {
    if (typeof x === "number") ajouter(x);
    else if (typeof x === "string") {
      for (const m of x.match(/\d+(?:\.\d+)?/g) ?? []) ajouter(Number(m));
    } else if (Array.isArray(x)) x.forEach(parcourir);
    else if (x && typeof x === "object") Object.values(x).forEach(parcourir);
  };
  parcourir(donnees);
  return ensemble;
}

/** Nombres écrits dans le commentaire qui ne figurent pas dans les données. */
export function chiffresNonRetrouves(texte: string, donnees: unknown): string[] {
  const autorises = nombresAutorises(donnees);
  const trouves = texte.match(/\d{1,3}(?:[\s  ]\d{3})+(?:,\d+)?|\d+(?:,\d+)?/g) ?? [];
  const suspects = new Set<string>();
  for (const brut of trouves) {
    const n = Number(brut.replace(/[\s  ]/g, "").replace(",", "."));
    // Petits entiers (« 3 paragraphes », « 2 sources », années) : non vérifiables, ignorés.
    if (Number.isInteger(n) && (n <= 12 || (n >= 1990 && n <= 2100))) continue;
    if (!autorises.has(String(n))) suspects.add(brut);
  }
  return [...suspects];
}
