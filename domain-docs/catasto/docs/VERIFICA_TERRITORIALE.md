# Verifica territoriale delle particelle

Stato: in main dal 2026-12-12. Il rilascio sul CED è descritto nel README del pacchetto `verifica-territoriale-*` in `/mnt/gaia-archive/gaia`.

## Scopo

Dare all'ufficio uno strumento per controllare, una per una, le particelle catastali
direttamente dalla pagina GIS (`/catasto/gis`), registrare l'esito del controllo e
seguirne l'avanzamento sulla mappa.

La verifica è un'informazione di lavoro. Non modifica geometrie, dati catastali,
righe del ruolo, avvisi, pagamenti o pratiche. Non genera debiti né variazioni del
ruolo. Un eventuale recupero resta nella pratica istruttoria esistente del modulo
Ruolo.

## Dati

Due tabelle nuove (migration `20261212_1300_catasto_verifiche_territoriali`, padre
`20261212_1000`).

`cat_verifiche_territoriali`: una riga per particella (`particella_id` univoco, FK
`cat_particelle` con `RESTRICT`).

| Campo | Significato |
| --- | --- |
| `stato` | `da_verificare`, `in_lavorazione`, `attesa_documenti`, `verificata`, `non_verificabile` (vincolo `CHECK`) |
| `motivazione` | una delle 8 motivazioni (vincolo `CHECK`) |
| `note`, `anno_riferimento`, `data_verifica` | testo libero, annualità di riferimento, data del controllo |
| `assegnataria_id` | operatore: l'utente collegato che ha salvato per ultimo, FK `application_users` (`SET NULL`) |
| `prossima_attivita`, `prossima_attivita_entro` | attività successiva e scadenza |
| `documento_ids` | documenti GAIA già esistenti collegati (solo visure leggibili dall'utente) |
| `pratica_id` | pratica istruttoria esistente, FK `ruolo_parcel_control_cases` (`SET NULL`) |
| `version` | versione per la concorrenza ottimistica (`version_id_col` SQLAlchemy) |
| `aperta_da/il`, `aggiornata_da/il` | autori e date |

`cat_verifiche_territoriali_eventi`: cronologia immutabile, una riga per versione
(`UNIQUE(verifica_id, version)`), con azione, autore, campi modificati
(`[prima, dopo]`) e fotografia completa dopo il salvataggio.

Le particelle "da verificare" non sono salvate: sono calcolate quando si sceglie un
distretto o un comune. Sono le particelle correnti, non soppresse, senza righe del
ruolo collegate (`ruolo_particelle.cat_particella_id`) per l'annualità scelta. Le
particelle con una verifica registrata compaiono sempre, con il loro stato.

## API

Prefisso `/catasto/verifiche`, modulo `catasto`.

| Metodo | Percorso | Permesso | Uso |
| --- | --- | --- | --- |
| GET | `` | `catasto.verifiche` | coda paginata (25 righe) con filtri |
| GET | `/riepilogo` | `catasto.verifiche` | contatori, pratiche in attesa, percentuale completata |
| GET | `/layer?bbox=` | `catasto.verifiche` | GeoJSON del riquadro visibile, al massimo 4000 particelle (`truncated`) |
| GET | `/operatori` | `catasto.verifiche` | utenti attivi del modulo Catasto (filtro e nome dell'operatore collegato) |
| GET | `/particelle/{id}?anno=` | `catasto.verifiche` | scheda completa della particella |
| PUT | `/particelle/{id}` | `catasto.verifiche.manage` | salvataggio con `expected_version` |

Filtri comuni: `distretto` (con le varianti `8`/`08` e `291`→`29a`), `comune` (nome o
codice), `foglio` e `particella` (zeri iniziali ignorati), `anno` (predefinito 2025),
`stato`, `assegnataria_id`. Le risposte hanno `Cache-Control: private, no-store`.

Sezioni (create da `bootstrap_sections`):

- `catasto.verifiche` — consultazione, `min_role` viewer;
- `catasto.verifiche.manage` — registrazione, `min_role` reviewer. Un amministratore
  può concederla ai singoli operatori dalla gestione permessi.

Aprire una pratica nuova usa l'endpoint esistente
`POST /ruolo/particelle/controllo/{indice_id}/pratica`, con il suo permesso
`ruolo.tributi.manage_status`.

## Regole del salvataggio

- Il salvataggio confronta `expected_version` con la versione corrente sotto
  `SELECT ... FOR UPDATE`. Se diverse risponde `409` con la verifica aggiornata: il
  pannello conserva le note dell'operatore e chiede di confermare di nuovo.
- `attesa_documenti` richiede la prossima attività; `verificata` e
  `non_verificabile` richiedono la motivazione.
- L'operatore è sempre l'utente collegato che salva (`assegnataria_id = user.id`):
  il payload non lo contiene e un eventuale valore inviato dal client viene ignorato.
- I documenti devono essere visure della stessa particella leggibili dall'utente
  (stessa regola di `/catasto/particelle/{id}/visura`).
- La pratica collegabile deve riguardare righe del ruolo della stessa particella.
- Ogni salvataggio scrive un evento con versione, autore e differenze.

## Storico del ruolo

Per ogni annualità la scheda mostra un esito, in quest'ordine di priorità:

1. `presente` — una riga del ruolo è collegata alla particella;
2. `ambiguo` — una riga non collegata con stato `ambiguous` ha lo stesso foglio e
   particella (zeri iniziali ignorati) nello stesso comune o nel comune scambiato
   Arborea/Terralba;
3. `non_disponibile` — l'annualità non è stata importata in GAIA;
4. `assente_attestata` — l'annualità è attestata completa nel controllo particelle
   del Ruolo e la firma dell'attestazione è ancora valida;
5. `non_verificabile` — in tutti gli altri casi.

L'assenza non diventa mai prova di omissione: senza attestazione valida l'esito è
"non verificabile". Gli abbinamenti per sola somiglianza non sono usati.

Gli importi mostrati sono quelli della singola riga. Stato di pagamento e saldo sono
quelli dell'intero avviso e sono indicati come tali: non vengono ripartiti sulla
particella.

## Mappa

Il pannello costruisce un layer per stato (`verifica-territoriale-<stato>`) come
`GisMapOverlayLayer` con `featureClickMode: "particella"`. Il clic passa dal flusso
esistente della scheda particella e apre la verifica. `MapContainer` non è stato
modificato.

- Il layer è chiesto solo con il pannello aperto, a zoom 12 o superiore, per il
  riquadro visibile arrotondato, con un ritardo di 350 ms dopo lo spostamento.
- Le richieste superate sono annullate. Dopo un salvataggio si ricarica solo il
  layer della verifica: la cache delle tessere GIS non viene invalidata.
- Lato server le geometrie sono semplificate (`ST_SimplifyPreserveTopology`) e
  filtrate con `&&` sull'indice spaziale.
- Colori predefiniti: rosso, giallo/arancio, blu, verde, grigio. Ogni stato ha anche
  un simbolo e uno spessore del bordo diversi; i colori si cambiano dalla legenda e
  restano nel browser.

Misura su PostgreSQL/PostGIS con 20.000 particelle sintetiche in un distretto:
riepilogo 0,03 s, elenco 0,04 s, layer del riquadro 0,06 s, layer al limite 0,08 s
(`tests/test_catasto_verifiche_postgis.py`).


I documenti già presenti si aprono con **Visualizza** in un modale sopra la mappa: il PDF
arriva da `GET /catasto/documents/{id}/download` (stesso filtro di lettura dell'elenco),
viene mostrato da un URL `blob:` rilasciato alla chiusura e resta consultabile anche in
sola lettura (il pulsante sta fuori dal `fieldset` disabilitato).

Filtro rapido "A ruolo" / "Ruolo inferito" della console GIS: evidenzia senza escludere.
`particelle-fill` e `particelle-hitbox` filtrano solo per distretto, quindi ogni
particella resta cliccabile; le particelle fuori filtro restano attenuate (opacità 0,05)
e il bordo `particelle-outline` resta solo su quelle del filtro.

## Test

- `backend/tests/test_catasto_verifiche_territoriali.py` (SQLite): perimetro,
  persistenza e versioni, conflitti, storico, pratiche, validazioni, layer,
  permessi, ruolo invariato, ricerca senza zeri iniziali, casi limite.
  Controprove: ogni salvataggio respinto (403, 409, 422) non scrive né verifiche né
  eventi e non cambia la versione; filtri e payload fuori dominio (anno, pagina,
  stato, azione, motivazione, versione negativa, identificativo non valido) danno 422.
- `backend/tests/test_catasto_verifiche_postgis.py`: gli stessi scenari su PostGIS più
  riquadro mappa e carico. Richiede `VERIFICHE_TEST_POSTGRES_URL` verso un database
  sintetico chiamato `verifiche_territoriali_test`.
- `backend/tests/test_catasto_verifiche_migration.py`: andata e ritorno della
  migration su SQLite e PostgreSQL.
- `frontend/tests/unit/catasto-verifica-territoriale.test.tsx`,
  `catasto-verifiche-config-api.test.ts` e il caso dedicato in
  `catasto-gis-page.test.tsx`.

## Decisioni aperte

Queste scelte non sono state prese dal codice e restano all'ufficio:

- quali annualità attestare come complete nel controllo particelle del Ruolo
  (senza attestazione l'assenza resta "non verificabile");
- quando una "possibile particella non iscritta a ruolo" diventa un recupero: la
  decisione e i calcoli restano nella pratica istruttoria;
- a quali operatori concedere `catasto.verifiche.manage` e
  `ruolo.tributi.manage_status`.

Limiti noti: il riempimento a tratteggio non è disponibile senza modificare
`MapContainer`, quindi l'accessibilità usa simboli, bordi e legenda. Le particelle
"da verificare" richiedono la scelta di un distretto o di un comune.
