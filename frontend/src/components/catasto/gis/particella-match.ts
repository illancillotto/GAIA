import type { CatAnagraficaMatch, CatParticella } from "@/types/catasto";

/** Riduce una particella al riferimento usato dalle viste GIS della particella. */
export function particellaToMatch(particella: CatParticella): CatAnagraficaMatch {
  return {
    particella_id: particella.id,
    unit_id: null,
    comune_id: particella.comune_id,
    comune: particella.nome_comune,
    cod_comune_capacitas: particella.cod_comune_capacitas,
    codice_catastale: particella.codice_catastale,
    foglio: particella.foglio,
    particella: particella.particella,
    subalterno: particella.subalterno,
    num_distretto: particella.num_distretto,
    nome_distretto: particella.nome_distretto,
    superficie_mq: particella.superficie_mq,
    superficie_grafica_mq: particella.superficie_grafica_mq,
    presente_in_catasto_consorzio: false,
    utenza_latest: null,
    cert_com: null,
    cert_pvc: null,
    cert_fra: null,
    cert_ccs: null,
    stato_ruolo: null,
    stato_cnc: null,
    intestatari: [],
    anomalie_count: 0,
    anomalie_top: [],
    note: null,
  };
}
