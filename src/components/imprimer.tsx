"use client";

export function BoutonImprimer() {
  return (
    <button type="button" onClick={() => window.print()}
      className="sans-impression rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900">
      Imprimer ou enregistrer en PDF
    </button>
  );
}
