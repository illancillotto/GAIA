/** Files of the office app, read in the browser: only their content is sent to GAIA. */

function oggetto(testo: string, nome: string): Record<string, unknown> {
  const inizio = testo.indexOf("{");
  const fine = testo.lastIndexOf("}");
  try {
    return JSON.parse(testo.slice(inizio, fine + 1)) as Record<string, unknown>;
  } catch {
    throw new Error(`${nome}: il contenuto non è leggibile`);
  }
}

/** `parametri.json`: GAIA needs only its `config`. */
export async function leggiParametri(file: File): Promise<unknown> {
  const { config } = oggetto(await file.text(), file.name);
  if (!config) throw new Error(`${file.name}: non è il file dei parametri dell'app`);
  return config;
}

/** `euribor_3m.js` is a script that assigns one JSON object. */
export async function leggiEuribor(file: File): Promise<unknown[]> {
  const { serie } = oggetto(await file.text(), file.name);
  if (!Array.isArray(serie)) throw new Error(`${file.name}: non è la serie Euribor dell'app`);
  return serie;
}

/** The `pratica_*.json` files; anything else in the selection is refused by name. */
export async function leggiPratiche(files: File[]): Promise<unknown[]> {
  return Promise.all(files.map(async (file) => {
    const pratica = oggetto(await file.text(), file.name);
    if (!pratica.id || !pratica.cf || !pratica.pratica) throw new Error(`${file.name}: non è una pratica singola dell'app`);
    return pratica;
  }));
}
