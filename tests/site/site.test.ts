import { afterEach, describe, expect, test } from "vitest";
import { adresseDuSite } from "@/lib/site";

describe("adresse publique du site", () => {
  const avant = process.env.SITE_URL;
  afterEach(() => {
    if (avant === undefined) delete process.env.SITE_URL;
    else process.env.SITE_URL = avant;
  });

  test("sans SITE_URL, on garde l'adresse de la requête (développement local)", () => {
    delete process.env.SITE_URL;
    expect(adresseDuSite("http://localhost:3000")).toBe("http://localhost:3000");
    expect(adresseDuSite("")).toBe("");
  });

  test("SITE_URL l'emporte sur l'adresse interne vue derrière l'hébergeur", () => {
    process.env.SITE_URL = "https://ventes.exemple.fr/";
    expect(adresseDuSite("http://localhost:8080")).toBe("https://ventes.exemple.fr");
    expect(new URL("/entreprises", adresseDuSite("http://localhost:8080")).href).toBe("https://ventes.exemple.fr/entreprises");
  });

  test("une SITE_URL mal formée est ignorée", () => {
    process.env.SITE_URL = "ventes.exemple.fr/chemin";
    expect(adresseDuSite("http://localhost:3000")).toBe("http://localhost:3000");
  });
});
