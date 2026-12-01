// Graphiques rendus côté serveur, sans bibliothèque : une seule série, une
// seule teinte, barres fines arrondies côté valeur, grille discrète.
// Survol : info-bulle native (<title>) sur une zone plus large que la barre.
// Chaque graphique est accompagné d'un tableau des valeurs dans la page.

export type Point = { libelle: string; valeur: number; detail?: string };

const LARGEUR = 720;
const HAUTEUR = 220;
const MARGE = { haut: 12, droite: 8, bas: 28, gauche: 56 };

/** Graduations « rondes » couvrant [min, max]. */
function graduations(min: number, max: number): number[] {
  const etendue = Math.max(max - min, 1);
  const brut = etendue / 4;
  const puissance = 10 ** Math.floor(Math.log10(brut));
  const pas = [1, 2, 2.5, 5, 10].map((m) => m * puissance).find((p) => p >= brut) ?? brut;
  const debut = Math.floor(min / pas) * pas;
  const valeurs: number[] = [];
  for (let v = debut; v <= max + pas * 0.001; v += pas) valeurs.push(Math.round(v * 100) / 100);
  if (valeurs[valeurs.length - 1] < max) valeurs.push(valeurs[valeurs.length - 1] + pas);
  return valeurs;
}

const COMPACT = new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 });
const ENTIER = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const texteAxe = (v: number, compact: boolean) => (compact ? COMPACT.format(v) : ENTIER.format(v));

/** Colonnes verticales (évolution dans le temps). Les valeurs négatives descendent sous la ligne zéro. */
export function Colonnes({ points, titre, unite = "€" }: { points: Point[]; titre: string; unite?: string }) {
  if (points.length === 0) return null;
  const min = Math.min(0, ...points.map((p) => p.valeur));
  const max = Math.max(0, ...points.map((p) => p.valeur));
  const ticks = graduations(min, max);
  const bas = ticks[0];
  const haut = ticks[ticks.length - 1];
  const compact = Math.max(Math.abs(bas), Math.abs(haut)) >= 10000;
  const zoneH = HAUTEUR - MARGE.haut - MARGE.bas;
  const zoneL = LARGEUR - MARGE.gauche - MARGE.droite;
  const y = (v: number) => MARGE.haut + ((haut - v) / (haut - bas || 1)) * zoneH;
  const pasX = zoneL / points.length;
  const epaisseur = Math.max(2, Math.min(24, pasX - 2));
  // Une étiquette d'axe sur n, pour qu'elles ne se chevauchent pas.
  const tousLes = Math.max(1, Math.ceil(points.length / Math.floor(zoneL / 56)));
  const rayon = Math.min(4, epaisseur / 2);

  return (
    <figure>
      <svg viewBox={`0 0 ${LARGEUR} ${HAUTEUR}`} className="h-auto w-full" role="img" aria-label={titre}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={MARGE.gauche} x2={LARGEUR - MARGE.droite} y1={y(t)} y2={y(t)} stroke="var(--graph-grille)" strokeWidth={1} />
            <text x={MARGE.gauche - 6} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--graph-texte)">
              {texteAxe(t, compact)}
            </text>
          </g>
        ))}
        {points.map((p, i) => {
          const cx = MARGE.gauche + pasX * i + pasX / 2;
          const y0 = y(0);
          const y1 = y(p.valeur);
          const h = Math.abs(y1 - y0);
          const positif = p.valeur >= 0;
          const r = Math.min(rayon, h);
          const x = cx - epaisseur / 2;
          // Arrondi côté valeur uniquement, base droite.
          const chemin = positif
            ? `M${x},${y0} V${y1 + r} Q${x},${y1} ${x + r},${y1} H${x + epaisseur - r} Q${x + epaisseur},${y1} ${x + epaisseur},${y1 + r} V${y0} Z`
            : `M${x},${y0} V${y1 - r} Q${x},${y1} ${x + r},${y1} H${x + epaisseur - r} Q${x + epaisseur},${y1} ${x + epaisseur},${y1 - r} V${y0} Z`;
          return (
            <g key={i}>
              <title>{`${p.libelle} : ${p.detail ?? `${ENTIER.format(p.valeur)} ${unite}`}`}</title>
              <rect x={cx - pasX / 2} y={MARGE.haut} width={pasX} height={zoneH} fill="transparent" />
              {h > 0 && <path d={chemin} fill="var(--graph-serie)" />}
              {i % tousLes === 0 && (
                <text x={cx} y={HAUTEUR - 8} textAnchor="middle" fontSize={11} fill="var(--graph-texte)">{p.libelle}</text>
              )}
            </g>
          );
        })}
        <line x1={MARGE.gauche} x2={LARGEUR - MARGE.droite} y1={y(0)} y2={y(0)} stroke="var(--graph-texte)" strokeWidth={1} />
      </svg>
    </figure>
  );
}

/** Barres horizontales (classement). Les libellés et valeurs restent en texte, la barre porte la couleur. */
export function Barres({ points, format }: { points: Point[]; format: (n: number) => string }) {
  if (points.length === 0) return null;
  const max = Math.max(...points.map((p) => Math.abs(p.valeur)), 1);
  return (
    <ol className="flex flex-col gap-2">
      {points.map((p, i) => (
        <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-sm" title={p.detail}>
          <span className="truncate" title={p.libelle}>{p.libelle}</span>
          <span className="whitespace-nowrap text-right tabular-nums">{format(p.valeur)}</span>
          <span className="col-span-2 block h-2 rounded-r-[4px]"
            style={{ width: `${Math.max(1, (Math.max(0, p.valeur) / max) * 100)}%`, background: "var(--graph-serie)" }} />
        </li>
      ))}
    </ol>
  );
}
