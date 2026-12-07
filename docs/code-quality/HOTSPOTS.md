# Hotspot backlog

## 2026-11-23 — Dettaglio Utenze

`DetailContent` scende da 391/304 a 304/260 di cognitiva/ciclomatica.
Copertura completa di pagina e classificazione documenti su 525 rami.
Il successivo intervento sull’anteprima porta il componente a 292/248,
con 490/490 rami coperti nella pagina. Con la riga documento il componente arriva a 275/232. I test coprono tutti
i 459 rami della pagina e i 26 della riga. Con il decesso manuale,
`handleSave` rientra nelle soglie (13/8) e `DetailContent` scende a 262/224.
La preparazione della richiesta visura porta `DetailContent` a 256/224
e la funzione dedicata a 8/9. Con il ripristino condiviso dell’anteprima,
`openPreviewFromBlob` rientra nelle soglie (8/7, 49 righe) e `DetailContent`
scende a 255/223. La pagina ha 441 rami coperti su 441 e resta sopra soglia. Dettagli in `PROGRESS.md`.

## 2026-11-23 — Audit globale e filtri giorno nella matrice Presenze

`PresenzeGiornalierePage` passa da 360/316 a 347/303 di cognitiva e
ciclomatica. Il componente `DayFocusButtons` conserva la selezione e il
focus da tastiera dei filtri per giorno. Evidenze in `PROGRESS.md`.

## 2026-11-17 — Fallback intenti Wiki

- `classify_intent` in `wiki/services/intent_classifier.py`: `reduced`,
  cognitive/cyclomatic/LOC `15/13/16 -> 11/10/14`, Warning `2 -> 1`.
  Nessun helper o nuova violation; resta cyclomatic 10 per soglia inclusiva.
  101 test prima/dopo full-file 100%, 10.000 differenziali equivalenti.
  Evidenze in `WIKI_INTENT_FALLBACK_2026-11-17.md`.

## 2026-11-17 — Finestre notturne autosync

- `window_context` in `elaborazioni/autosync_windows.py`: `blocked` per la
  slice con guardia anticipata. Cognitive 15 -> 13, ma LOC 14 -> 15 rifiutato
  dal ratchet; runtime ripristinato identico, Warning invariato. `NO_SAFE_CHANGE`.
- Consegnati solo 28 test aggiuntivi, suite 66 PASS full-file 100%; nessuna
  riduzione conteggiata. Rapporto `AUTOSYNC_WINDOWS_2026-11-17.md`.

## 2026-11-17 — Punteggio ricerca operativa

- `_score` in `search/service.py`: `closed`, cognitive/cyclomatic/nesting
  `28/12/5 -> 3/4/1`. Helper singolo valore `9/9/1` sotto tutte le soglie;
  cognitiva file `59 -> 43`, Error `4 -> 2`, Warning `1 -> 0`.
  62 test prima/dopo full-file 100%, 10.000 differenziali equivalenti.
- Debito residuo fuori slice: `_search_utenze` LOC 101 e `_search_catasto`
  LOC 168. Nessun secondo hotspot aperto. Evidenze in `SEARCH_SCORING_2026-11-17.md`.

Questo elenco non e una coda automatica di refactoring. Il quality ratchet opera
prima sul codice realmente toccato dagli sviluppi; un hotspot di questa lista si
apre solo quando ostacola feature, test o manutenzione e dopo una decisione
esplicita. Una iterazione neutra non autorizza il candidato successivo.

Questo elenco e un seed derivato da una ricognizione del repository. Non e la
baseline autorevole. Hermes deve sostituire dimensioni e priorita con i risultati
del motore AST e con la frequenza di modifica Git.

Snapshot di preparazione: `main` a
`79794c89e42e381a01d5dbbab36fa3a7abbde98d`, 2026-08-17.

## Candidati iniziali

Network catena discovery, 2026-11-17: `discover_hosts` `IMPROVED`,
cognitive/cyclomatic/LOC `14/12/27 -> 10/10/22`, fallback Scapy/locale
condiviso senza helper. Il Warning cyclomatic resta (soglia inclusiva10):
nessuna nuova riduzione di finding. File cog `618 -> 614`, cyc `472 -> 470`,
LOC `1.446 -> 1.441`; nessun debito trasferito. 1.290 test Network PASS,
services.py full-file statement/branch100%, 4.000 differenziali/provaAST,
tre mutanti respinti, lint/ratchet scoped PASS. `NETWORK_DISCOVERY_CHAIN_2026-11-17.md`.

Network OS da porte, 2026-11-17: `_guess_operating_system` `IMPROVED`,
cognitive/cyclomatic/LOC `11/10/13 -> 9/8/11`, un Warning eliminato senza
helper. File cog `620 -> 618`, cyclomatic `474 -> 472`, LOC `1.448 -> 1.446`;
Error 17 invariati, Warning `11 -> 10`. 1.248 test Network prima/dopo PASS,
services.py full-file statement/branch 100%, 10.000 differenziali equivalenti,
quattro mutanti respinti, lint e ratchet scoped PASS. Target sotto soglia;
altri finding legacy services.py restano. `NETWORK_OS_PORTS_2026-11-17.md`.

Network parser Syslog, 2026-11-17: `parse_sophos_syslog_message` `IMPROVED`,
cognitive/cyclomatic/LOC/nesting `14/7/11/4 -> 1/2/5/1`, helper unquote
`7/6/7/2` sotto soglia; Warning nesting rimosso. File cog `121 -> 115`,
decisioni 85 invariate, Error 5 invariati, Warning `4 -> 3`. 1.168 test Network
PASS, sophos.py full-file statement/branch 100% senza esclusioni; 10.000
differenziali equivalenti, quattro mutanti respinti, lint/ratchet scoped PASS.
Altri Error legacy persistono. `NETWORK_SYSLOG_VALUES_2026-11-17.md`.

Network diff snapshot, 2026-11-17: `_build_diff` `IMPROVED`,
cognitive/cyclomatic `22/14 -> 9/7`, Warning `2 -> 0`, nessun helper.
File cognitive `633 -> 620`, cyclomatic `481 -> 474`, callable 68 e LOC
1.448 invariati; decisioni `413 -> 406`, nessun debito trasferito.
1.146 test Network prima/dopo PASS, services.py statement/branch 100%,
4.000 differenziali equivalenti, lint e ratchet scoped PASS. Target sotto
tutte le soglie; altri finding services.py residui. Evidenze in
`NETWORK_SCAN_DIFF_2026-11-17.md`; nessuna seconda slice avviata.

Ripresa singolo hotspot, dossier ZIP Riordino, 2026-10-07:
`backend/app/modules/riordino/services/export_service.py` /
`export_practice_dossier_zip` `IMPROVED`, cognitive/cyclomatic/LOC
35/17/49→10/9/39, nesting5→2. Percorso documento separato in helper
10/9/15/1, nessuna nuova violation: file cognitive65→50, finding5→2,
error4→1; cyclomatic35→36 per un callable aggiunto, decisioni31→31,
LOC129→134 dichiarate. Priorita step/appeal/issue/phase/general, contenuti,
ordine e file mancanti/cancellati preservati.41 test prima/dopo,53 API dopo,
servizio full-file statement/branch100%,147 archivi/CSV differenziali
equivalenti, controtest routing alterato respinto. Ratchet scoped/globale
main PASS, Ruff scoped PASS; lint globale segnala test Presenze concorrente.
Baseline/soglie/esclusioni intatte. Residuo summary rows27/13: non avviato;
singola slice conclusa, team Capacitas/Presenze/MCP preservati.

Campagna non-MCP, base riga export bulk, 2026-10-06:
`_build_bulk_export_rows` `IMPROVED`, cog/cyc/LOC32/18/49 ->14/9/23,
nesting2 invariato. Helper base3/4/32/1/3 e text2/3/2/0/1 sotto soglia;
URL/fallback/None/ordine accessi invariati. File cognitive243 ->235,
cyclomatic219 ->220/callable24 ->26, branching195 invariato, LOC475 ->487;
violation16 ->14, nessuna nuova violation o debt transfer.299 test/full-file100%,
4000 differenziali equivalenti; ratchet/Ruff mirato PASS, lint globale UP038
InCass concorrente. Mapper non è più hotspot sopra soglia; MCP/Wiki esclusi
operativamente, altri hotspot restano.

Campagna non-MCP, espansione match/intestatari export bulk, 2026-10-06:
`_build_bulk_export_rows` `IMPROVED`, cog/cyc/LOC43/22/60 ->32/18/49,
nesting3 ->2. Helper owner7/7/18/1/3 sotto soglia; ordine accessi, righe vuote,
count/rank e note invariati. File cognitive251 ->243, cyclomatic218 ->219,
callable23 ->24, branching195 invariato, LOC469 ->475;16 violation residue,
nessuna nuova violation/debt transfer.299 test/full-file100%,4000 differenziali
equivalenti; ratchet/Ruff mirato PASS, lint globale UP038 InCass concorrente.
Mapper32/18 e campagna aperti, MCP/Wiki esclusi operativamente.

Campagna non-MCP, fallback comune/sub export bulk, 2026-10-06:
`_build_bulk_export_rows` `IMPROVED`, cog/cyc/LOC79/38/60 ->43/22/60,
nesting3 invariato. Helper comune/sub7/7/7/1/2 sotto soglia; priorita match,
lazy input e valori vuoti preservati. File cognitive273 ->251, cyclomatic220
->218/callable21 ->23, branching199 ->195, LOC455 ->469;17 violation residue,
nessuna nuova violation/debt transfer.298 test/full-file100%,4000 differenziali
equivalenti; ratchet/Ruff mirato PASS, lint globale UP038 InCass concorrente.
Mapper43/22 e campagna ancora aperti; MCP/Wiki esclusi operativamente.

Campagna non-MCP, modulo rendering CSV/XLSX export, 2026-10-06:
`_render_bulk_export_xlsx_bytes` `IMPROVED`, cog/cyc/LOC/nesting18/9/21/4
->11/7/17/2; helper hyperlink2/3/13/1/4 sotto soglia e rendering zero violation.
Re-export compatibili, early-return/ordine accessi e workbook invariati.
Aggregati route/rendering cognitive295 ->290, cyclomatic235 ->236/callable25
->26, branching210 invariato, LOC493 ->517 (455/62); violation19 ->17,
due warning eliminati senza transfer.282 test/full-file100% su entrambi i file,
393 CSV/workbook differenziali equivalenti; ratchet/Ruff PASS, lint globale
UP038 InCass concorrente. Mapper79/38 ancora aperto, MCP/Wiki esclusi operativamente.

Campagna non-MCP, guardia hyperlink XLSX export, 2026-10-06:
`_render_bulk_export_xlsx_bytes` `IMPROVED`, cog/cyc23/11 ->18/9, LOC21/nesting4
invariati. Guardia unica presenza None negli indici colonna, niente helper.
File cognitive300 ->295, cyclomatic237 ->235, branching212 ->210,
LOC493/callable25 invariati; violation20 ->19, warning ciclomatico eliminato.
281 test/full-file100%,393 workbook differenziali equivalenti; ratchet/Ruff
mirato PASS, lint globale UP038 InCass concorrente. Renderer18/9/nesting4 e
mapper79/38 ancora sopra soglia, MCP/Wiki esclusi operativamente, scope invariato.

Campagna non-MCP, coordinate particella export bulk, 2026-10-06:
`_build_bulk_export_rows` `IMPROVED`, cog/cyc/LOC99/46/62 ->79/38/60,
nesting3 invariato. Helper foglio/particella5/6/10/0/2 sotto soglia, fallback
input esplicito/distinto per modalita. File cognitive315 ->300, cyclomatic
239 ->237/callable24 ->25, branching215 ->212, LOC485 ->493;20 violation
residue, nessuna nuova violation o debt transfer.276 test/full-file100%,4000
differenziali equivalenti; ratchet/Ruff mirato PASS, lint globale UP038 InCass
concorrente. Mapper79/38 e campagna ancora aperti, MCP/Wiki esclusi operativamente.

Campagna non-MCP, colonne utenza/stato export bulk, 2026-10-06:
`_build_bulk_export_rows` `IMPROVED`, cog/cyc/LOC115/56/66 ->99/46/62,
nesting3 invariato. Helper CCO/certificato/stati8/9/15/0/2 sotto soglia;
None/zero-stringa e ordine/accessi invariati. File cognitive323 ->315,
cyclomatic240 ->239/callable23 ->24, branching217 ->215, LOC474 ->485;
20 violation residue, nessuna nuova violation o trasferimento del debito.
260 test/full-file100%,4000 differenziali equivalenti; ratchet/Ruff mirato PASS,
lint globale UP038 InCass concorrente. Mapper99/46 e campagna ancora aperti;
MCP/Wiki esclusi operativamente, baseline/config/scope invariati.

Campagna non-MCP, colonne distretto export bulk, 2026-10-06:
`_build_bulk_export_rows` `IMPROVED`, cog/cyc/LOC122/60/74 ->115/56/66,
nesting3 invariato. Proiezione distretto/riordino/superficie4/5/10/0/1 sotto
soglia; None/zero e ordine colonne/accessi invariati. File cognitive326 ->323,
cyclomatic239 ->240/callable22 ->23, branching217 invariato, LOC472 ->474;
20 violation residue, nessuna nuova violation o trasferimento del debito.
244 test/full-file100%,4000 differenziali equivalenti; ratchet/Ruff mirato PASS,
lint globale UP038 InCass concorrente. Mapper115/56 e campagna ancora aperti,
MCP/Wiki esclusi operativamente, baseline/config/scope invariati.

Campagna non-MCP, identita owner export bulk, 2026-10-06:
`_build_bulk_export_rows` `IMPROVED`, cog/cyc/LOC145/68/83 ->122/60/74,
nesting3 invariato. Helper identita/rank8/9/19/0/3 sotto soglia, distinto dai
contatti; precedenza display/date e ordine/accessi invariati. File cognitive
341 ->326, cyclomatic238 ->239/callable21 ->22, branching217 invariato,
LOC462 ->472;20 violation (8 error/12 warning), errore LOC diventa warning.
244 test/full-file100%,4000 casi differenziali equivalenti; ratchet/Ruff mirato
PASS, lint globale UP038 InCass concorrente. Mapper122/60 ancora sopra soglia,
MCP/Wiki esclusi operativamente, nessun debt transfer o cambio baseline/scope.

Campagna non-MCP, dettagli contatto owner export bulk, 2026-10-06:
`_build_bulk_export_rows` `IMPROVED`, cog/cyc/LOC163/74/91 ->145/68/83,
nesting3 invariato. Helper contatti/stato/note6/7/14/0/2 sotto soglia, identita
e rank distinti; ordine/valori/accessi preservati. File cognitive353 ->341,
cyclomatic237 ->238/callable20 ->21, branching217 invariato, LOC456 ->462;
20 violation residue, nessuna nuova violation o debt transfer.234 test/
full-file100%,4000 casi differenziali equivalenti. Ratchet/Ruff mirato PASS,
lint globale UP038 InCass concorrente; candidata identita owner, mapper ancora
sopra soglia. SISTER resta senza violation, MCP/Wiki esclusi operativamente.

Campagna non-MCP, servizio arricchimento export SISTER, 2026-10-06:
`_attach_sister_data` `IMPROVED`, cog/cyc/LOC/nesting18/12/48/2 ->9/7/43/2.
Servizio SISTER zero violation, query e serializzazione sotto soglia; re-export
compatibili e scritture parziali in errore preservati. Aggregati route/servizio:
cognitive381 ->378, cyclomatic261 ->263/callable23 ->25, branching238 invariato,
LOC507 ->533 (456/77); miglioramento cognitivo3, non riduzione del branching.
Violation23 ->20, due warning SISTER e file LOC eliminati senza trasferimento.
225 test/full-file100% su entrambi i runtime,1200 casi differenziali equivalenti.
Ratchet/Ruff mirato PASS, lint globale UP038 InCass concorrente; mapper bulk
163/74 e altri hotspot restano. MCP/Wiki esclusi operativamente, scope invariato.

Campagna non-MCP, selezione owner latest SISTER, 2026-10-06:
`_attach_sister_data` `IMPROVED`, cog/cyc/LOC/nesting21/13/49/3 ->18/12/48/2.
Guardia unica di scarto per ID diverso da None/corrente, duplicati e ordine
preservati; nessun helper nuovo o debt transfer. File cognitive384 ->381,
cyclomatic262 ->261, LOC508 ->507, callable23 invariati;23 violation residue.
222 test/full-file100%, cinque scenari persistenti con UUID/None e1200 casi
differenziali equivalenti. Ratchet/Ruff mirato PASS, lint globale UP038 InCass
concorrente; SISTER18/12 e mapper bulk163/74 restano, MCP/Wiki esclusi operativamente.

Campagna non-MCP, chiave row export SISTER, 2026-10-06:
`_attach_sister_data` `IMPROVED`, cog/cyc/LOC33/21/54 ->21/13/49,
nesting3 invariato. Helper5/6/5/0/1 sotto soglia, mapping row con str distinto
da ORM; ordine lookup/get/conversioni invariato. File cognitive391 ->384,
cyclomatic264 ->262, LOC508 invariata;23 violation (9 error/14 warning), due
error diventano warning e warning LOC eliminato, nessun debt transfer.
217 test/full-file100%,1296 combinazioni persistenti e1200 casi differenziali
equivalenti. Ratchet/Ruff mirato PASS, lint globale UP038 InCass concorrente;
SISTER21/13 e mapper bulk163/74 restano, MCP/Wiki fuori scope operativo.

Campagna non-MCP, chiave particella export SISTER, 2026-10-06:
`_attach_sister_data` `IMPROVED`, cog/cyc/LOC57/37/64 ->33/21/54,
nesting3 invariato. Helper chiave5/6/5/0/1 sotto soglia, condiviso fra owner e
history con ordine accessi/strip/casefold invariati; nessun debt transfer.
File cognitive410 ->391, cyclomatic274 ->264, LOC513 ->508, callable21 ->22;
24 violation residue.216 test/full-file100%,625 combinazioni chiave persistenti,
1200 casi differenziali equivalenti. Ratchet/Ruff mirato PASS, lint globale
UP038 InCass concorrente; mapper bulk163/74 resta, MCP/Wiki fuori scope operativo.

Campagna non-MCP, mapping intestatario export Catasto, 2026-10-06:
`_build_bulk_export_rows` `IMPROVED`, cog/cyc/LOC190/86/100 ->163/74/91,
nesting3 invariato. Normalizzazione identita/contatti e default vuoti condivisi,
ordine/valori/accessi preservati, nessun helper o nuova violation. File
cognitive437 ->410, cyclomatic286 ->274, LOC522 ->513, callable21 invariati;
24 violation residue.215 test/full-file100%,4000 casi differenziali equivalenti.
Ratchet/Ruff mirato PASS; lint globale UP038 InCass concorrente. Mapper ancora
sopra soglia; MCP/Wiki esclusi operativamente, baseline/config/scope invariati.

Campagna non-MCP, campi opzionali export Catasto, 2026-10-06:
`_build_bulk_export_rows` `IMPROVED`, cog/cyc218/103 ->190/86,
LOC100/nesting3 invariati. Mapping distretto/riordino/superficie dichiarativo,
None/zero e ordine colonne/accessi preservati; nessun helper o debt transfer.
File cognitive465 ->437, cyclomatic303 ->286, LOC522/callable21 invariati;
24 violation residue.157 test/full-file100%,4000 casi differenziali equivalenti.
Ratchet/Ruff mirato PASS; lint globale UP038 InCass concorrente. MCP/Wiki esclusi
solo operativamente, baseline/config/scope invariati. Mapper ancora sopra soglia.

Campagna non-MCP, mapping colonne export Catasto, 2026-10-06:
`_build_bulk_export_rows` `IMPROVED`, cog/cyc/LOC/nesting281/135/114/3
->218/103/100/3. Colonne comuni deduplicate senza helper, ordine/accessi e
fallback invariati. File cognitive528 ->465, cyclomatic335 ->303, LOC533 ->522,
callable21/import25 invariati;24 violation residue, nessun debt transfer.
4000 casi differenziali equivalenti; ratchet/Ruff mirato PASS, lint globale
UP038 InCass concorrente. Prossima slice resta nel mapper, non in MCP/Wiki.
115 test PASS, full-file exports100% statement238/branch80, zero esclusioni.

Campagna non-MCP, SISTER filtro righe vuote, 2026-10-06:
`parse_sister_visura_text` `IMPROVED`, cognitive/cyclomatic10/10 ->9/9.
Filtro idiomatico delle stringhe normalizzate, nessun helper o debt transfer.
File cognitive93 ->92, cyclomatic93 ->92, branching70 ->69, LOC270 invariata;
zero violation nel parser, baseline/config/scope invariati. 83 test/full-file100%,
66717 casi differenziali equivalenti; ratchet/Ruff mirato PASS, lint globale
UP038 InCass concorrente. Campagna non-MCP resta attiva fuori dal parser SISTER.

Campagna non-MCP, SISTER scansione proprietari/sezioni, 2026-10-05:
`parse_sister_visura_text` `IMPROVED`, cog/cyc/LOC/nesting33/22/40/2 ->10/10/18/2.
Scan11/7/21/2, lettura riga owner2/3/13/1 e header1/2/9/1 sotto soglia;
classificazione intestato/intestati deduplicata, INTESTAT uppercase preservato.
File cognitive102 ->93, cyclomatic93 invariato, branching73 ->70, LOC249 ->270;
due error eliminati, resta warning ciclomatico10 nel pubblico, nessun transfer.
83 test/full-file100%, 12288 layout marker con ordine/start sezioni equivalenti,
3600 legacy, 3600 metadati, 2000 testi e 45229 sequenze/start invariati.
Ratchet/Ruff mirato PASS, lint globale UP038 InCass concorrente;
baseline/config/scope/versione parser invariati, campagna non-MCP attiva.
Prossimo candidato warning pubblico10, non completamento programma.

Campagna non-MCP, SISTER mapping proprietari legacy, 2026-10-05:
`parse_sister_visura_text` `IMPROVED`, cog/cyc/LOC/nesting48/28/61/3 ->33/22/40/2.
Mapper1/2/15/1, continuazione1/2/5/1, diritto1/2/5/1 sotto soglia; guardia
pending deduplicata, CF short-circuit e search/match distinti invariati.
File cognitive114 ->102, cyclomatic93 invariato, branching76 ->73, LOC245 ->249;
warning LOC eliminato, due error target restano, nessun debt transfer/versione
parser/config/baseline/scope modificato. 77 test/full-file100%, 3600 layoutlegacy,
3600 metadati, 2000 testi e 45229 sequenze/start equivalenti.
Ratchet/Ruff mirato PASS, lint globale UP038 InCass concorrente.
Campagna non-MCP attiva; prossimo candidato scansione sezioni/owner parser33/22.

Campagna non-MCP, SISTER metadati/riferimenti payload testo, 2026-10-05:
`parse_sister_visura_text` `IMPROVED`, cog/cyc/LOC/nesting58/38/87/3 ->48/28/61/3.
Payload2/3/28/0 e gruppo regex opzionale2/3/5/1 sotto soglia; condizioni match
deduplicate, priorita document-type e output invariati. Errore LOC diventa
warning, due error cognitiva/ciclomatica restano, nessuna violation trasferita.
File cognitive120 ->114, cyclomatic97 ->93, branching82 ->76, LOC238 ->245;
baseline/config/scope/versione parser invariati. 73 test/full-file100%,
3600 metadati, 2000 testi e 45229 sequenze/start differenziali equivalenti.
Ratchet/Ruff mirato PASS, lint globale UP038 InCass concorrente.
Campagna non-MCP attiva; prossimo candidato mapping legacy owner nel parser48/28.

Campagna non-MCP, SISTER transizioni owner/evento storico, 2026-10-05:
`_parse_history_events` `IMPROVED`, cog/cyc/LOC/nesting22/11/27/3 ->10/6/22/3.
Avvio evento2/3/9/0 e assegnazione owner4/4/9/1 sotto soglia; consumo pending,
append/alias e precedenza CF corrente preservati. Due warning eliminati:
storico sotto soglia, tre error parser testo58/38/87/3 invariato restano.
File cognitive126 ->120, cyclomatic95 ->97, branching82 invariato, LOC225 ->238;
nessun transfer o cambio versione parser/baseline/config/scope.
69 test/full-file100%, 45229 sequenze/start e 2000 payload equivalenti;
ratchet/Ruff mirato PASS, lint globale UP038 InCass concorrente.
Campagna non-MCP attiva; prossimo candidato parser testo58/38.

Campagna non-MCP, SISTER raccolta riferimenti correlati, 2026-10-05:
`_parse_history_events` `IMPROVED`, cog/cyc/LOC/nesting40/19/35/3 ->22/11/27/3.
Stato related/append isolati nella stessa scansione, helper10/9/15/1 sotto soglia;
continuazioni current/pending appiattite, reset/riavvio e duplicati invariati.
File cognitive134 ->126, cyclomatic94 ->95, branching82 invariato, LOC218 ->225.
Due error diventano due warning; tre error parser testo58/38/87/3 invariato,
nessun debt transfer/versione parser/config/baseline/scope modificato.
67 test/full-file100%, 45229 sequenze/start e 2000 payload equivalenti;
ratchet/Ruff mirato PASS, lint globale UP038 InCass concorrente.
Campagna non-MCP attiva; prossimo candidato warning storico22/11.

Campagna non-MCP, SISTER dettagli eventi storici, 2026-10-05:
`_parse_history_events` `IMPROVED`, cog/cyc/LOC/nesting59/27/49/4 ->40/19/35/3.
CF/diritto condivisi con current owners15/9/21/2 ->11/7/15/2; dettagli atto
separati e rami pending owner fattorizzati, helper sotto soglia.
File cognitive147 ->134, cyclomatic93 ->94, branching84 ->82, LOC222 ->218.
Due warning eliminati; restano cinque error, due storico e tre parser testo
58/38/87/3 invariato. Nessun trasferimento di violation o cambio parser-version.
63 test/full-file100%, 45229 sequenze/start e 2000 testi equivalenti;
ratchet/Ruff mirato PASS, lint globale UP038 InCass concorrente.
Inventory pre-slice non-MCP4299 violation, campagna attiva; prossimo storico40/19.

Campagna non-MCP, SISTER stati del record estrazione, 2026-10-05:
`persist_sister_visura` `IMPROVED`, cog/cyc/LOC/nesting18/13/26/2 ->12/9/16/2.
Mapper metadati4/5/14/0 e registrazione failed0/1/10/0 sotto soglia, fallback
costruito nel catch come prima. Due warning eliminati: zero violation nel file.
Cognitive file59 ->57, cyclomatic58 ->60 per callable10 ->12, branching48
invariato, LOC150 ->164; nessun debt transfer o nuova esclusione/config/baseline.
44 test/full-file100%, 320 trace equivalenti, ratchet/Ruff mirato PASS;
lint globale UP038 InCass concorrente. Campagna non-MCP attiva, prossimo
hotspot da inventory fuori da sister_visura_extractions.py.

Campagna non-MCP, SISTER sostituzione record collegati, 2026-10-05:
`persist_sister_visura` `IMPROVED`, cog/cyc/LOC/nesting30/19/34/2 ->18/13/26/2.
Responsabilita delete/parcel/owner/history isolata, helper8/7/14/1 sotto soglia.
Cognitive file63 ->59, cyclomatic57 ->58 per callable9 ->10, branching48
invariato, LOC144 ->150; due error diventano due warning, nessun trasferimento.
43 test/full-file100%, 320 trace differenziali equivalenti; ratchet/Ruff mirato
PASS. Lint globale UP038 InCass concorrente; baseline/config/scope invariati.
Campagna non-MCP attiva; prossima slice distinta sui warning coordinatore.

Campagna non-MCP, SISTER matching particella canonica, 2026-10-05:
`_resolve_particella` `IMPROVED`, cog/cyc/LOC/nesting29/26/18/1 ->8/8/18/1.
Normalizzazione payload/filtro candidati condivisi, codice prioritario anche
ambiguo, fallback nome solo senza codice matched; helper sotto soglia.
File cognitive78 ->63, cyclomatic67 ->57, branching60 ->48, LOC134 ->144;
due error resolver eliminati, due error persistenza residui, nessun trasferimento.
41 test/full-file100%, 2352 input/trace accessi lazy equivalenti; ratchet/Ruff
mirato PASS, lint globale UP038 InCass concorrente. Baseline/config/scope
invariati, campagna non-MCP attiva; prossimo candidato persistenza SISTER.

Campagna non-MCP, SISTER mapping persistenza visura, 2026-10-05:
`persist_sister_visura` `IMPROVED`, cog/cyc/LOC/nesting73/40/71/2 ->30/19/34/2.
Mapper completi/date comune sotto soglia; coordinatore conserva SQL/ordine,
cache e catch con scritture parziali, nessun cambiamento transazionale.
File cognitive109 ->78, cyclomatic72 ->67, branching69 ->60, LOC112 ->134;
cinque violation ->quattro error residui su target/resolver, warning LOC
eliminato, nessuna violation trasferita. 33 test/full-file100%, 320 trace
equivalenti; ratchet/Ruff mirato PASS, lint globale UP038 InCass concorrente.
Baseline/config/scope invariati, campagna non-MCP resta attiva.

Campagna non-MCP, frontend presentazione NavItem, 2026-10-05:
`NavItem` `IMPROVED`, cog/cyc/LOC/nesting18/13/75/2 ->8/7/39/1;
presentazione stateless5/6/38/1 sotto soglia, factoring path/hash elimina
predicato duplicato. Sola estrazione neutra non conteggiata; file cognitive38
->33, cyclomatic41 invariato, branching29 ->28, LOC128 ->134, nessun debito
trasferito. Tre warning ->zero violation nel file. 44 test/full-file100%,
10080 rendering DOM e 2048 click equivalenti; ratchet/ESLint/typecheck PASS,
baseline/config/scope invariati. Campagna globale non-MCP attiva, prossimo
candidato da inventory, senza restringere successo al componente sotto soglia.

Campagna non-MCP, frontend click hash navigazione, 2026-10-05:
`handleClick` `IMPROVED`, cog/cyc/LOC/nesting21/11/27/3 ->5/4/6/1;
filtro click e reset hash completi sotto soglia, senza violation trasferite.
NavItem34/20/96/3 ->18/13/75/2; tre error eliminati, tre warning residui sul
componente. File cognitive61 ->38, cyclomatic45 ->41, branching35 ->29,
LOC127 ->128. 43 test/full-file100%, 2048 click e 10080 rendering equivalenti;
ratchet/ESLint/typecheck PASS, baseline/config/scope invariati. Campagna non-MCP
attiva, prossimo candidato tre warning NavItem, non zero debito di repository.

Campagna non-MCP, frontend matching navigazione, 2026-10-05:
`NavItem` `IMPROVED` limitato al matching, cog/cyc/LOC42/28/106 ->34/20/96,
nesting3 invariato. Normalizzazione href e matching exact/prefix condivisi;
helper sotto soglia, nessuna violation trasferita. File cognitive65 ->61,
cyclomatic47 ->45, branching39 ->35, LOC123 ->127; restano cinque violation
(tre error/due warning), incluso handleClick21/11/27/3 invariato. 41 test,
full-file100% su quattro metriche, 10080 rendering equivalenti; ratchet/
ESLint/typecheck PASS, baseline/config/scope invariati. Prossimo candidato:
NavItem ancora in debito; campagna globale non-MCP resta attiva.

Campagna non-MCP, Elaborazioni parser form Bonifica, 2026-10-05:
`parse_form_fields` `IMPROVED`, cog/cyc/LOC/nesting51/21/36/4 ->12/7/14/3.
Lettura select/checkbox e raccolta input separate, helper tutti sotto soglia;
valori, ordine e sovrascritture invariati. File cognitive61 ->38, cyclomatic32
->35 per tre basi callable, branching28 invariato, LOC65 ->68; tre violation
->zero, nessuna violation trasferita. 34 test/full-file100%, 5000 documenti
equivalenti; ratchet/Ruff mirato/format test PASS. Lint globale UP038 InCass
concorrente; cinque test integrati PASS nel virtualenv, geoalchemy2 sistema
mancante. Baseline/config/scope invariati, campagna non-MCP resta attiva.

Campagna non-MCP, Ruolo layout parsing particelle, 2026-10-05:
`parse_particella_line` `IMPROVED`, cog/cyc/LOC/nesting66/25/90/8 ->12/10/24/1.
Layout dichiarativi per lunghezza/variante testuale, selettore5/5/7/1 sotto
soglia e conversione comune. File cognitive75 ->25, cyclomatic37 ->25,
branching31 ->19, LOC144 ->140, callable6 invariati; quattro error ->un warning
ciclomatico, nessun debito trasferito. 23 test/full-file100%, 20000 input
equivalenti inclusi campi/eccezioni; ratchet/Ruff mirato PASS. Lint globale
UP038 InCass concorrente fuori slice, baseline/config/scope invariati.

Campagna non-MCP, Network detector watchlist, 2026-10-05:
`event_detection_tags` `IMPROVED`, cog/cyc/LOC/nesting107/39/62/6 ->6/7/25/0.
Matching lazy in registro, normalizzazione condivisa, guard clause watchlist
e separazione normalizzazione/tagging porte; ramo encrypted_dns morto rimosso.
File cognitive111 ->39, cyclomatic44 ->39, branching42 ->31, LOC136 ->161;
cinque violation ->un warning legacy params, nessuna violation trasferita.
64 test/full-file100%, 2940 input equivalenti, 43 test chiamanti PASS;
ratchet/Ruff mirato PASS. Lint globale UP038 su InCass concorrente fuori slice,
baseline/config/scope invariati. Campagna non-MCP resta attiva.

Campagna non-MCP, Catasto registro spiegazioni, 2026-10-05:
`explainCatastoAnomalia` `IMPROVED`, cog/cyc/LOC/nesting20/12/42/1
->2/3/6/1. Definizioni tipizzate con testi/calcoli, lookup Map e assemblaggio
comune; sei strategie nuove sotto soglia (massimo cog/cyc1/2), imponibile
6/6/26/1 invariato. File cognitive58 ->41, cyclomatic71 ->69, branching44
->36, LOC374 invariato: zero error/zero warning nel file, non nel repository.
89 test, full-file100% su quattro metriche, 22275 input equivalenti;
ratchet/typecheck/ESLint PASS, baseline/config/scope invariati. Campagna
globale non-MCP attiva: prossimo candidato da inventory, senza restringere scope.

Campagna non-MCP, Catasto registro descrizioni, 2026-10-05:
`describeCatastoAnomalia` `IMPROVED`, cog/cyc/LOC/nesting22/13/41/1
->4/5/6/1. Registro Map di testo costante/formatter completi, cinque nuovi
formatter sotto soglia (massimo cog/cyc1/2), nessun wrapper o trasferimento.
File cognitive75 ->58, cyclomatic73 ->71, branching51 ->44, LOC365 ->374
sotto soglia. Due warning eliminati; zero error/due warning residui sulle
spiegazioni. 82 test, full-file100% su quattro metriche, 22275 input
equivalenti; ratchet/typecheck/ESLint PASS, baseline/config/scope invariati.

Campagna non-MCP, Catasto catalogo testi guida, 2026-10-05:
`explainCatastoAnomalia` `IMPROVED`, cog/cyc/LOC/nesting24/14/152/1
->20/12/42/1. Catalogo privato tipizzato, copie liste e ordine preservati;
assemblaggio0/1/14/0 e fallback2/3/17/0 senza violation. File cognitive77
->75, cyclomatic71 ->73 per due basi callable, branching51 invariato;
LOC353 ->365 sotto soglia. Zero error/quattro warning residui, nessun
debito trasferito. 72 test, full-file100% su quattro metriche, 22275 input
equivalenti; ratchet/typecheck/ESLint PASS, baseline/config/scope invariati.

Campagna non-MCP, Catasto spiegazioni/calcoli, 2026-10-05:
`explainCatastoAnomalia` `IMPROVED`, cog/cyc/LOC/nesting47/25/191/2
->24/14/152/1. Helper dominio VAL-06 6/6/42/1 sotto soglia, inserimento
calcoli sorgente/percentuale condiviso. File cognitive94 ->77, cyclomatic76
->71, branching57 ->51, LOC350 ->353. Due error diventano warning; restano
un error LOC/quattro warning, nessun debito trasferito. 69 test, full-file100%
su quattro metriche, 5400 input equivalenti; ratchet/typecheck/ESLint PASS.

Campagna non-MCP, Catasto misure/imponibile, 2026-10-05:
`describeCatastoAnomalia` `IMPROVED`, cog/cyc/LOC34/19/49 ->22/13/41.
Helper imponibile2/3/11/0 sotto soglia, predicato valori formattati condiviso;
file cognitive104 ->94, cyclomatic79 ->76, branching61 ->57, LOC347 ->350.
Due error target diventano warning; tre error/due warning file residui,
nessun debito trasferito. 61 test, full-file100% su quattro metriche,
5400 input equivalenti; ratchet/typecheck/ESLint PASS, baseline invariata.

Campagna non-MCP, Catasto riferimenti sorgente, 2026-10-05:
`describeCatastoAnomalia` `IMPROVED`, cog/cyc44/24 ->34/19; helper
condiviso1/2/3/0, zero violation. Cognitive file113 ->104, cyclomatic82 ->79,
LOC344 ->347, nessun debito trasferito; cinque error residui nel file.
51 test, full-file100% su quattro metriche, 3600 input equivalenti;
ratchet mirato/typecheck/ESLint PASS. Campagna tutti gli hotspot attiva,
MCP escluso operativamente senza alterare baseline/config/scope dei gate.

Catasto frontend formula, 2026-10-05: `formatFormula` `IMPROVED` limitato
ai parametri5 ->4; rimosso parametro inutilizzato, warning params eliminato
ed ESLint ora pulito. Cognitive/cyclomatic/LOC invariati, cinque error
residui nei due export principali. 42 test, full-file100% su quattro
metriche, 686 input equivalenti; ratchet mirato/typecheck/ESLint PASS.
Baseline invariata, nessun altro hotspot runtime aperto in questa slice.

Catasto frontend spiegazioni VAL-07, 2026-10-05: `explainCatastoAnomalia`
`IMPROVED`, cog/cyc/LOC59/31/197 ->47/25/191, nesting2 invariato.
Helper di dominio3/3/10/1, nessuna violation; cognitive file122 ->113,
cyclomatic85 ->82, branching69 ->65, diciassette callable, LOC340 ->344.
Sei violation residue invariati, nessun debito trasferito. 42 test,
full-file100% su quattro metriche, 3600 input equivalenti; ratchet mirato,
typecheck/ESLint PASS (solo warning ESLint legacy). Baseline invariata;
dieci finding globali Wiki MCP esterni, test/docs VAL-06 preservati.

Catasto attesi/delta VAL-06, 2026-10-05: `NO_SAFE_CHANGE` per unificazione
del calcolo. Il ciclo proposto riduceva cog/cyc29/22 ->28/20 ma aumentava
LOC31 ->33; respinto dal ratchet e rimosso. Runtime invariato, baseline
invariata: nessuna riduzione dichiarata. Sei nuove caratterizzazioni,
18 test, full-file100%; ratchet finale/Ruff PASS. Lint globale bloccato
dal formatter del file concorrente `domande_irrigue_parallel.py`. Prossima scelta
di hotspot richiede decisione separata, non avviata automaticamente.

Catasto causa superficie, 2026-10-05: `_enrich_domande_irrigue_surface_payload`
`IMPROVED` limitato a nesting 3 -> 2 e LOC 26 -> 25; cognitive16 e
cyclomatic13 invariati. Nessun helper/callable nuovo o trasferimento debito;
file LOC105 ->104, cognitive64/cyclomatic54 invariati, quattro violation
residue. 12 test prima/dopo, full-file100%, 2880 payload equivalenti con
ordine chiavi preservato; ratchet mirato/Ruff/lint PASS, baseline invariata.

Utenze PIVA parziale, 2026-10-05: `parse_folder_name` `IMPROVED`,
cog/cyc/LOC/nesting 15/12/37/1 -> 8/8/28/1; helper dominio 4/5/13/0,
nessuna violation. **Zero violation nell'intero parser**, entrambi i warning
residui eliminati; cognitive file 18 -> 15, branching aggregato invariato.
Cyclomatic 21 -> 22 per base dell'ottavo callable, LOC file 111 -> 113.
37 test prima/dopo, full-file 100%, 8865 input equivalenti; ratchet mirato,
Ruff/formatter/lint PASS. Dieci finding globali Wiki MCP esterni,
baseline invariata; nessun altro hotspot avviato.

Utenze PIVA completa, 2026-10-05: `parse_folder_name` `IMPROVED`,
cog/cyc/LOC/nesting 17/13/54/2 -> 15/12/37/1; helper azienda 1/2/21/1,
nessuna violation. Cognitive file 19 -> 18; branching aggregato invariato,
cyclomatic 20 -> 21 per base del settimo callable, LOC file 107 -> 111.
Eliminato warning LOC; restano due warning, zero error. 34 test prima/dopo,
full-file 100%, 8865 input equivalenti; ratchet mirato/Ruff/lint PASS.
Ratchet globale con dieci finding Wiki MCP esterni; baseline invariata.

Utenze dispatch persona, 2026-10-05: `parse_folder_name` `IMPROVED` cognitivo,
19 -> 17; helper persona 1/2/22/1 (cog/cyc/LOC/nesting), nessuna violation.
Cognitive file 20 -> 19; cyclomatic 19 -> 20 per base del sesto callable,
branching aggregato invariato a 14. LOC file 105 -> 107, tre warning
invariati, zero error. 25 test, full-file 100%, 8865 input equivalenti;
ratchet mirato PASS, baseline invariata. Lint globale bloccato da formatter
del test concorrente Capacitas, non incluso nella slice.

Utenze review persona, 2026-10-05: `parse_folder_name` `IMPROVED` solo per
LOC/stato derivato, eliminati alias warnings/confidence e bool della lista
vuota. LOC target 76 -> 74, file 107 -> 105; cognitive 19 e cyclomatic 14
invariati, zero error/tre warning. 25 test, full-file 100%, 8865 input
equivalenti, nessun helper/debito trasferito o baseline update.

Utenze guardia vuoto, 2026-10-05: `parse_folder_name` `IMPROVED`, controllo
di input vuoto basato soltanto sui token. Target cog/cyc/LOC 22/16/76 ->
19/14/76; file cognitive 23 -> 20, cyclomatic 21 -> 19, cinque callable
invariati. **Zero error-level**, tre warning residui; 24 test, full-file 100%
e 8865 input equivalenti. Nessun helper/debito trasferito o baseline update.

Utenze nomi persona, 2026-10-05: `parse_folder_name` `IMPROVED`, rimossi
normalizzazioni duplicate e fallback null impossibili sui token persona.
Target cog/cyc/LOC 28/20/76 -> 22/16/76, file cognitive 29 -> 23,
cyclomatic 25 -> 21, cinque callable invariati; error-level 2 -> 1
(cognitive ora warning). 24 test, coverage full-file 100%, 8865 casi
differenziali identici. Nessun helper/debito trasferito, baseline invariata.

Follow-up Catasto, 2026-10-05: `build_anomalia_payload` `IMPROVED`,
serializzazione dei quattro campi numerici VAL-06 con mapping ordinato
e predicato unico non-null. Target cog/cyc/LOC 30/24/31 -> 29/22/31;
file cognitive 65 -> 64, cyclomatic 56 -> 54, sette callable invariati.
Otto test, coverage full-file 100% e 2500 casi differenziali identici;
quattro violation residue, nessun helper/debito trasferito, baseline invariata.

Follow-up Utenze, 2026-10-05: `parse_folder_name` `IMPROVED` dopo il goal
separato di rimozione della guardia `missing_nome` irraggiungibile.
Target cog/cyc/LOC 30/21/79 -> 28/20/76, file cognitive 31 -> 29,
cinque callable invariati; coverage full-file 100%, 22 test e 5655 casi
differenziali identici. Tre violation legacy residue, baseline invariata.
Il blocco coverage registrato nel checkpoint W1 sotto e ora superato.

Checkpoint W1 parallelo, 2026-10-05:

- Organigramma `handleSchemaCardSelect`: `IMPROVED`, cognitive 23 -> 16,
  nesting 2 -> 1, cognitive file 59 -> 52; nessun helper o debito trasferito.
  Restano quattro warning callable nel file. Singolo hotspot chiuso.
- Catasto `build_anomalia_payload`: caratterizzazione completata full-file
  100% (99 statement, 52 branch), runtime invariato 30/24/31/2.
  Il refactoring runtime resta un goal futuro, non avviato da W1.
- Utenze `parse_folder_name`: caratterizzazione 22 test; resta la guardia
  irraggiungibile `missing_nome`, statement 56/58 e branch 15/16.
  Rimozione approvata solo come prossimo goal separato; runtime invariato.

Evidenze nel checkpoint W1 in `PROGRESS.md`; nessuna baseline aggiornata.

Audit baseline globale e ordine delle tranche:
[BASELINE_RECOVERY.md](BASELINE_RECOVERY.md), 2026-09-15.

| Stato | Percorso | Segnale iniziale | Nota |
| --- | --- | --- | --- |
| closed | `backend/app/modules/wiki/mcps/experiment_runner.py` / firma `run_comparison` | parametri `6 -> 3`; warning runner `1 -> 0` | `IMPROVED` 2026-10-05 limitato alla firma, API Python interna modificata con autorizzazione esplicita: executor gia configurato al posto dei quattro parametri separati. Chiamante CLI/test aggiornati, nessun wrapper o esclusione; CLI e HTTP pubblici invariati. Due runtime senza warning/error, 19 callable e aggregate cognitive/cyclomatic invariati; 304 MCP verdi, entrambi i file statement/branch 100%, ratchet mirato da scan completo verde. Baseline invariata; gate globali estranei non verdi |
| closed | `backend/app/modules/wiki/mcps/experiment_runner.py` / `ResultJournal.__init__` | cog/cyc/LOC/nesting `18/10/19/2 -> 5/4/13/2`; file cognitive `71 -> 66` | `IMPROVED` 2026-10-05: lettura/validazione separata dal lifecycle lock/cleanup; `_read_rows` `8/7/9/1` sotto soglia. Due warning eliminati, decisioni aggregate 48 invariate. 36 test experiment prima/dopo, 303 MCP verdi, full-file statement/branch 100%, ratchet mirato verde da scan completo. Resta il warning della firma `run_comparison`, fuori da questa slice; baseline invariata |
| reduced | `backend/app/modules/wiki/mcps/experiment_runner.py` / `run_comparison` | target cog/cyc/LOC/nesting `21/9/34/4 -> 4/4/11/2`; file cognitive sum `81 -> 71` | `IMPROVED` 2026-10-05: orchestration separata dalla ripresa/retry del singolo item; `execute_item` `7/6/19/2` sotto soglia. Warning `5 -> 3`, decisioni aggregate `48 -> 48`, nessun debito trasferito. 31 test experiment, full-file statement/branch 100%, ratchet mirato verde con scan completo; restano warning del costruttore journal e dei parametri pubblici. Baseline invariata, gate globali estranei non verdi; stop dopo un hotspot |
| reduced | `backend/app/modules/wiki/mcps/evaluation.py` / `evaluate_docs` | target cog/cyc/LOC `20/13/40 -> 12/8/36`, helper `5/6/6`, file cog `52 -> 49` | `IMPROVED` 2026-10-05: matching rank rilevanti isolato da scoring/timing; due warning eliminati senza trasferimento. Aggregate cyc `36 -> 37` solo per base callable, branching invariato. Dieci test mirati verdi, evaluation full-file 100%, 1020 input differenziali identici; suite completa conserva due failure freeze preesistenti su PRD Wiki, manifest non modificato. Ratchet mirato verde, baseline invariata |
| reduced | `backend/app/modules/wiki/mcps/docs/service.py` / `DocsService.call` | call cog/cyc/LOC `14/10/68 -> 6/6/35`, helper `4/5/34`, file cog `28 -> 24` | `IMPROVED` 2026-10-05: esecuzione/envelope separati da logging, autorizzazioni/errori/privacy preservati. Due warning eliminati senza trasferimento, helper sotto soglia; cyclomatic aggregate `31 -> 32` solo per base nuovo callable, branching invariato. 124 test verdi, service full-file 100%, 48 casi differenziali identici, ratchet mirato verde; warning search_docs parametri residuo, baseline invariata |
| audited | `backend/app/modules/wiki/mcps/docs/corpus.py` / `build_corpus` | cog/cyc/LOC/nesting `15/9/31/2` invariati | `NO_SAFE_CHANGE` 2026-10-05: audit locale senza modifiche runtime. Unificare append con else peggiora cog `15 -> 16` e nesting `2 -> 3` pur riducendo LOC; proposta scartata. Policy, duplicati, ordinamento, budget e freeze preservati; 394 test verdi, corpus full-file 100%, ratchet mirato verde. Warning cognitivo residuo, baseline invariata; nuova decisione prima di altro hotspot |
| reduced | `backend/app/modules/wiki/mcps/docs/corpus.py` / `validate_source_path` | cog/cyc/LOC `14/12/9 -> 11/10/9`, aggregati cog/cyc `88/68 -> 85/66` | `IMPROVED` 2026-10-05: rimosso controllo componenti vuote gia escluso dal suffisso Markdown precedente; traversal/canonicalita/root e precedenza errori preservati. Nessun helper/debito trasferito, 394 test Docs e 94 integration/experiment/HTTP verdi, full-file 100%, 67863 path differenziali identici. Ratchet mirato verde; warning target alla soglia 10 e sette file residui, baseline invariata |
| reduced | `backend/app/modules/wiki/mcps/docs/corpus.py` / `load_corpus` | cog/cyc/LOC/nesting `22/13/20/3 -> 16/11/19/2`, aggregati cog/cyc `94/70 -> 88/68` | `IMPROVED` 2026-10-05: filtro lazy delle sole entry incluse e lookup hash unico, fail-closed e ordine errori preservati. Nessun helper/debito trasferito; 355 test Docs/Markdown/validation e 94 integration/experiment/HTTP verdi, corpus full-file 100%, 1806 corpus differenziali identici. Ratchet mirato verde, due warning target e sette file invariati; baseline invariata |
| reduced | `backend/app/modules/wiki/mcps/docs/corpus.py` / `markdown_sections` | cog/cyc/LOC `24/12/22 -> 15/8/22`, aggregati cog/cyc `103/74 -> 94/70` | `IMPROVED` 2026-10-05: chiusura fence tramite prefix equivalente e guardia marker ridondante rimossa. Nessun helper/debito trasferito, 344 test Docs/characterization e 94 integration/experiment/HTTP verdi, corpus full-file 100%, 111111 input differenziali identici. Ratchet mirato verde, warning file `8 -> 7`; residui target cognitive `15` e nesting `4`, baseline invariata |
| reduced | `backend/app/modules/ruolo/routes/registered_mail_routes.py` / `update_registered_mail_association` | cog/cyc/LOC `11/10/41 -> 10/9/40`, aggregati cog/cyc `14/15 -> 13/14` | `IMPROVED` 2026-10-05: eliminata la selezione duplicata del primario, lista validata autorevole nel servizio anche per unlink e payload legacy. Nessun helper o debito trasferito; 59 test verdi, 6 PostgreSQL skipped, route full-file 100%, warning e finding mirato `1 -> 0`, ratchet contro merge-base HEAD verde; baseline invariata |
| reduced | `backend/app/modules/wiki/mcps/auth.py` / scope di `verify_token` | LOC `24 -> 22`, cog/cyc `10/8` invariati, file LOC `66 -> 64` | `IMPROVED` 2026-10-05 limitatamente a LOC e insieme ammesso calcolato una volta per credential; tutti i controlli JWT/scope preservati, registry letto a ogni verifica. 94 test prima/dopo, auth full-file 100%, zero helper/violation nuove. Un finding LOC residuo: delta baseline `+3 -> +1`, nessuna eliminazione dichiarata, baseline invariata |
| reduced | `backend/app/modules/wiki/mcps/{cli.py,data/cli.py}` / audit opzionale e cleanup DataService | main cog/cyc `4/5 -> 3/4` ciascuno; aggregati `8/10 -> 6/8`, LOC invariati | `IMPROVED` 2026-10-05: una sola guardia audit e gestione DataService con `closing`, due callable invariati; 139 test prima/dopo e full-file 100% su entrambe le CLI, risorse SQLite reali chiuse anche su failure. Finding `6 -> 3`, residui ereditati audit/data-only; baseline invariata |
| reduced | `backend/app/modules/wiki/mcps/http.py` / lifecycle trasporti | factory cog/cyc `2/3 -> 1/2`, lifespan `1/2 -> 0/1`; file cog/cyc `10/12 -> 8/10` | `IMPROVED` 2026-10-05: composizione diretta dei contesti Docs opzionale e Data, nessun nuovo callable; 60 test prima/dopo, full-file 100%, startup/cleanup/errori invariati. Finding baseline `8 -> 4`, nessuna regressione rispetto al runtime iniziale; warning LOC e quattro finding ereditati del factory residui, baseline invariata |
| reduced | `backend/app/modules/wiki/mcps/data/service.py` / `DataService.call` | cog/cyc/LOC `13/10/60 -> 2/3/25`, file cog sum `58 -> 57`, cyc `48` invariata | `IMPROVED` 2026-10-03: risposta e telemetria separate, helper `10/7/38` sotto soglia, 129 test e full-file 100%; warning `5 -> 3`, nessun debito trasferito. Baseline invariata: due finding ereditati del costruttore bloccano il ratchet, 20 globali residui; report `BASELINE_REDUCTION_2026-10-03.md` |
| reduced | `frontend/src/lib/catasto-gis-coordinate-search.ts` / DMS direzionale | `parseDirectionalDms` cog/cyc `13/11 -> 11/9`, LOC `16` invariata | `IMPROVED` 2026-10-03: direzione obbligatoria nel tipo privato, guardie lookup ridondanti rimosse; aggregati cog/cyc `50/59 -> 46/55`, 48 test e full-file 100%, ratchet mirato verde; zero violation nel file |
| reduced | `frontend/src/lib/catasto-gis-coordinate-search.ts` / DMS signed | `parseSignedDms` cog/cyc `19/9 -> 4/4`, LOC `12 -> 10` | `IMPROVED` 2026-10-03: validatore DMS esistente riusato, nessun nuovo helper, segni/limiti/fallback invariati; aggregati cog/cyc `65/64 -> 50/59`, 31 test e full-file 100%, ratchet mirato verde; warning signed eliminato, ciclomatica direzionale residua |
| reduced | `frontend/src/components/elaborazioni/workspace-modal.tsx` / route statiche | `NativeWorkspaceRenderer` cog/cyc `14/15 -> 5/6`, LOC `67 -> 53` | `IMPROVED` 2026-10-03: dispatch dichiarativo locale senza factory, props e fallback invariati; aggregati cog/cyc `33/41 -> 24/32`, 62 test e full-file 100%, ratchet mirato verde; error ciclomatica eliminata, due warning LOC residui |
| reduced | `frontend/src/components/elaborazioni/workspace-modal.tsx` / sezione Capacitas | `getCapacitasSectionFromHref` cog/cyc `22/10 -> 7/5`, LOC `14 -> 13` | `IMPROVED` 2026-10-03: lookup tipizzato, query/hash e fallback SSR invariati; aggregati cog/cyc `48/45 -> 33/41`, 50 test e full-file 100%, ratchet mirato verde; due warning target eliminati, debito renderer/modale residuo |
| reduced | `frontend/src/lib/utenze-payment-notices-summary.ts` / riepilogo conteggi | `buildPaymentNoticeSummary` cog/cyc `10/11 -> 9/10`, LOC `25` invariata | `IMPROVED` 2026-10-02: conteggi non negativi sommati, soglia e testi invariati; nessun nuovo helper, aggregati cog/cyc `51/44 -> 50/43`, 28 test e full-file 100%, ratchet mirato verde; warning alla soglia 10 residuo |
| reduced | `frontend/src/lib/utenze-payment-notices-summary.ts` / stato esplicito | `getPaymentNoticeStatus` cog/cyc `22/14 -> 18/12`, LOC `15 -> 14` | `IMPROVED` 2026-10-02: lookup tipizzato dei tre stati ammessi, priorita e fallback finanziari invariati; aggregati cog/cyc `55/45 -> 51/44`, 18 test e full-file 100%, ratchet mirato verde; tre warning legacy residui |
| reduced | `frontend/src/lib/network-device-utils.ts` / sorgente HTTP | `getNetworkDeviceAdminUrl` cog/cyc `18/12 -> 13/11`, LOC `24 -> 21`, nesting `2 -> 1` | `IMPROVED` 2026-10-02: parsing assente/vuoto consolidato, schemi ammessi dichiarativi; nessun nuovo helper, 42 test e full-file 100%, ratchet mirato verde; cognitiva sotto soglia, warning cyclomatic residuo |
| reduced | `frontend/src/lib/catasto-anomalie.ts` / descrizione importi | `describeCatastoAnomalia` cog/cyc `60/32 -> 44/24`, LOC `54 -> 49` | `IMPROVED` 2026-10-02: descrizione condivisa delle voci VAL-07, testo e ordine invariati; aggregati cog/cyc `133/88 -> 122/85`, 35 test e full-file 100%, ratchet mirato verde; warning LOC eliminato, debito legacy residuo |
| reduced | `frontend/src/features/wiki/request-support-payload.ts` / query opzionale | `buildSupportHrefFromPayload` cog/cyc `10/11 -> 4/5`, LOC `23 -> 22` | `IMPROVED` 2026-10-02: chiavi ordinate e serializzazione comune preservano omissione, encoding e ordine; aggregati cog/cyc `16/22 -> 11/18`, zero violation nel file, 60 test e full-file 100%, ratchet mirato verde |
| reduced | `frontend/src/features/wiki/request-support-payload.ts` / mapping pathname | `inferModuleKeyFromPath` cog/cyc `12/13 -> 1/2`, LOC `15 -> 3` | `IMPROVED` 2026-10-02: tabella ordinata conserva startsWith e alias; aggregati cog/cyc `27/32 -> 16/22`, warning mapper rimosso, full-file 100% e ratchet mirato verde |
| reduced | `frontend/src/features/wiki/context-links.ts` | `buildWikiContextHref` cog `36 -> 23`, cyc `21` invariata, LOC `62 -> 61`, nesting `2 -> 1` | `IMPROVED` 2026-10-02: chiave assente normalizzata, guardia esterna eliminata; 29 test e full-file 100%, ratchet mirato verde; error cognitiva rimossa, ciclomatica legacy residua |
| reduced | `frontend/src/features/wiki/audit-utils.ts` | `buildWikiAuditStats` cog/cyc `15/15 -> 12/12`, LOC `59 -> 51` | `IMPROVED` 2026-10-02: Map delle modalita, sconosciute ignorate, nessun nuovo callable; aggregati cog/cyc `31/37 -> 25/31`, error `1 -> 0`, full-file 100%, ratchet mirato verde |
| blocked | `frontend/src/lib/api/core.ts` / risposte vuote | `request` cog/cyc/LOC `24/20/60` invariati | `NO_SAFE_CHANGE` 2026-10-02: guardia condivisa aumentava la cognitiva a 25, ripristinata; conservati 19 test di precedenza/parsing, nessun delta runtime della slice; scegliere un candidato diverso |
| reduced | `frontend/src/lib/api/core.ts` / lifecycle timeout-abort | `request` cog `28 -> 24`, cyc `22 -> 20`, LOC `62 -> 60` | `IMPROVED` 2026-10-02: cleanup in finally e guardia ridondante rimossa, nessun nuovo helper; 842 test API, full-file 100%, ratchet mirato verde; error cognitiva rimossa, ciclomatica legacy residua |
| reduced | `frontend/src/lib/api/core.ts` | `request` cog `54 -> 28`, cyc `30 -> 22`, LOC `82 -> 62` | `IMPROVED` 2026-10-02: decoder HTTP privato sotto soglia error, cognitiva aggregata `155 -> 147`; 833 test API e coverage full-file 100%, ratchet mirato verde; debito timeout/abort e decoder Blob/XHR residuo |
| reduced | `frontend/src/lib/network-device-utils.ts` | `getNetworkDeviceAdminUrl` cog `22 -> 18`, cyc `12` invariata, LOC `28 -> 24`, nesting `3 -> 2` | `IMPROVED` 2026-10-01: risoluzione target appiattita senza helper; 30 test e coverage full-file 100%, ratchet mirato verde, due warning residui |
| reduced | `frontend/src/lib/organigramma.ts` | `computeTreeInclusion` cyc `11 -> 10`, cog `19 -> 17`, LOC `27` invariata | `IMPROVED` 2026-10-01: controllo ricerca vuota ridondante eliminato, aggregati ridotti senza estrazioni; 20 test e coverage full-file 100%, due warning residui |
| reduced | `frontend/src/features/wiki/request-support-payload.ts` | `buildWikiRequestPayload` cyc `10 -> 6`, cog `13 -> 5`, LOC `61 -> 49` | `IMPROVED` 2026-09-22: campi comuni consolidati senza helper, target sotto soglia, due warning distinti residui; 27 test e coverage full-file 100% |
| closed | `frontend/src/lib/document-preview.ts` | `getDocumentPreviewKind` cyc `12 -> 9`, cog `15 -> 9`, LOC `23` invariata | `IMPROVED` 2026-09-22: estensione normalizzata una volta, tre guard null eliminati, zero violation nel file; 13 test e coverage full-file 100% |
| blocked | `frontend/src/app/gis/catalogo/guided-workflow.ts` / `guidedChangeValidation` | cognitive `17`, cyclomatic `12`, LOC `29`, invariati | `NO_SAFE_CHANGE` 2026-09-22: nessuna semplificazione locale convincente individuata; dieci test di precedenza/confine aggiunti, 33 test complessivi e coverage 100%; scegliere un candidato diverso |
| reorganized | `frontend/src/app/gis/strumenti/activity-center.tsx` | Componente cyc `15 -> 10`, cog `14 -> 9`, LOC `95 -> 62` | `REORGANIZED_AND_CHARACTERIZED` 2026-09-22; lifecycle in hook locale sotto soglia, error `2 -> 0`, due warning residui; decisioni aggregate invariate, 24 test e coverage full-file 100% |
| reduced | `frontend/src/app/gis/catalogo/guided-workflow.ts` | `geometryFromCoordinates` cyc `15 -> 10`; slice 2026-09-22 `coordinatesFromGeometry` cyc `11 -> 9`, cog `13 -> 10`, LOC `19 -> 17` | `IMPROVED`; rami Polygon/MultiLineString unificati, aggregati ridotti senza estrazioni, zero error e quattro warning nel file, 23 test e coverage full-file 100%; baseline globale ancora da recuperare |
| reorganized | `backend/app/modules/presenze/router.py` | facade package; cognitive legacy sum/max `1.353/111`, cyclomatic legacy sum/max `1.139/64` | `REORGANIZED_AND_CHARACTERIZED`; 86 route e OpenAPI invariati, coverage 100%, file max LOC `718`; tre mismatch di identita contro baseline storica da risolvere separatamente |
| reorganized | `backend/app/modules/me/router.py` | facade package; cognitive legacy sum/max `123/38`, cyclomatic legacy sum/max `130/24` | `REORGANIZED_AND_CHARACTERIZED`; 17 route e OpenAPI invariati, coverage 100%, tutti i 29 fingerprint legacy e le metriche callable preservati, file max LOC `336` |
| reorganized | `backend/app/modules/gis/router.py` | facade package; cognitive legacy sum/max `6/2`, cyclomatic legacy sum/max `52/3` | `REORGANIZED_AND_CHARACTERIZED`; 51 operazioni e OpenAPI invariati, coverage 100%, tutti i 46 fingerprint legacy preservati, file max LOC `122` |
| reorganized, coverage complete | `frontend/src/features/organigramma/organigramma-workspace.tsx` | `OrganigrammaWorkspace` cyc `363 -> 147`, cog `477 -> 167`, LOC `1779 -> 1086` | 2026-10-02: workspace, sei controller e helper al 100% su tutte le metriche, 434 test verdi; matching risolto con nomi espliciti dei renderer/azioni, ratchet main verde. Contratti preservati; nessuna esclusione, modifica baseline o test di stati impossibili. `REORGANIZED_AND_CHARACTERIZED`; debito legacy di complessita residuo non dichiarato eliminato |
| reduced | `frontend/src/app/catasto/gis/page.tsx` | Controlli e archivio 2026-09-07: cyc `386 -> 302`, cog `433 -> 338`, LOC file `2619 -> 2187` | `IMPROVED`; otto runtime GIS al 100% full-file, archivio caratterizzato e ratchet GIS verde; restano debito legacy della pagina e sincronizzazione baseline globale separata |
| reduced | `frontend/src/app/catasto/particelle/[id]/page.tsx` | Catasto-H1 `CatastoParticellaDetailPage` cyc `131 -> 3` cog `145 -> 2` LOC `656 -> 42` | Hotspot dedicato chiuso; perimetro aggregato senza violation error-level |
| reduced | `frontend/src/app/gis/strumenti/tools-workspace.tsx` | GIS-H8 `GisToolsWorkspace` cyc `60 -> 2` cog `72 -> 1` LOC `226 -> 17` | Hotspot dedicato chiuso; warning LOC residuo sull'hook |
| candidate | `frontend/src/lib/api.ts` | circa 5.833 righe | Valutare quanto e dichiarativo prima di priorizzarlo |
| reduced | `frontend/src/app/presenze/giornaliere/page.tsx` | `PresenzeGiornalierePage` cog `360 → 347`, cyc `316 → 303`, LOC `1945 → 1901` | 2026-11-23: filtri giorno, 503 test e 100% di statement, rami, funzioni e righe su pagina e componente. |
| candidate | `backend/app/modules/ruolo/tributi_repositories.py` | circa 4.233 righe | Dominio critico; refactor solo con caratterizzazione forte |
| candidate | `frontend/src/app/ruolo/tributi/page.tsx` | file molto grande | Dominio critico e UI complessa |
| candidate | `frontend/src/components/elaborazioni/capacitas-workspace.tsx` | file molto grande | Verificare stato, effetti e confini feature |
| reorganized | `backend/app/modules/catasto/routes/anagrafica.py` | facade package; cognitive sum/max `2.101/363`, cyclomatic sum/max `1.367/135` | `REORGANIZED_AND_CHARACTERIZED`; 13 operazioni e OpenAPI invariati, coverage 100%, file max LOC `712`, ratchet verde senza aggiornare la baseline |
| reorganized | `backend/app/modules/network/router.py` | facade package; cognitive sum/max `1.101/209`, cyclomatic sum/max `774/109` | `REORGANIZED_AND_CHARACTERIZED`; 39 endpoint e OpenAPI invariati, coverage 100%, nessun file estratto sopra soglia LOC |
| below-threshold | `backend/app/modules/gis/services.py` / `_validate_shapefile_zip` | cog/cyc/LOC `25/22/63 -> 21/19/62 -> 7/8/33` | Semplificazioni iniziali `IMPROVED`, poi `REORGANIZED_AND_CHARACTERIZED` 2026-10-03: componenti e lettura pyshp in `shapefile_validation.py`, tutti i callable sotto soglia, nessun contratto cambiato. Aggregati dell'ultima slice cog/cyc `490/503 -> 490/505`, 111 callable; nessuna riduzione delle decisioni dichiarata. 300 test, full-file 100% sui due runtime e ratchet mirato verde. Zero violation target/estratti; restano 36 violation legacy estranee e gate globali bloccati da modifiche concorrenti |
| candidate | `modules/elaborazioni/worker/worker.py` | circa 1.676 righe | Preservare retry, concorrenza e lifecycle |
| reorganized | `frontend/src/types/api.ts` | `0` callable; facciata di 8 righe su 7 barrel dominio, tutti i file sotto soglia | `REORGANIZED_AND_CHARACTERIZED`; nessun runtime o contratto pubblico modificato |
| reorganized | `frontend/src/lib/api.ts` | facciata su 15 moduli; cognitive sum/max `545/54`, cyclomatic sum/max `851/30` | `REORGANIZED_AND_CHARACTERIZED`; 450 export preservati, coverage completa, warning file-level residuo in `network.ts` |
| reorganized | `backend/app/modules/utenze/router.py` | facade package + route modules; cognitive sum/max `409/39`, cyclomatic sum/max `403/28` | `REORGANIZED_AND_CHARACTERIZED`; OpenAPI identica, coverage 100%, warning LOC residuo in `routes/support.py` |

## 2026-11-17 — Meta refresh HTTP Network

- `_resolve_http_metadata` `IMPROVED`: cognitive/cyclomatic/LOC/nesting
  `44/20/57/5→28/15/45/3`; helper follow `5/4/9/2`, quattro parametri, zero
  violation. File cognitiva 644→633, decisioni 415→413, LOC 1.451→1.448,
  Error 18→17 e Warning 14→13. Nessun debito trasferito.
- 1.131 test prima/dopo, full-file statement/branch 100% con dieci righe
  import opzionali legacy gia escluse e invariate; 4.000 differenziali, sei
  mutanti respinti. URL/ordine/cleanup/fallback/stato parziale preservati.
  Ratchet scoped/lint PASS; globale resta exit 2 sul delta Tributi estraneo.
- Residuo nel target cognitive28/cyclomatic15 Error, file LOC legacy e altri
  finding services non affrontati. Dettagli `NETWORK_HTTP_REFRESH_2026-11-17.md`.

## 2026-11-17 — Cronologia scansioni condivisa Network

- Quattro mapping identici condividono `_serialize_scan_history`, helper
  `1/2/13/0`, un parametro, zero violation. `IMPROVED`: device serializer LOC
  55→44, cognitiva aggregata tre file 373→364 (owner disgiunti 336→330),
  decisioni 250→246 (disgiunti 227→224), LOC 1.029→1.005; Error 9→8,
  Warning 5 invariati. Nessun debito trasferito al mapper.
- 1.104 test prima/dopo, tre runtime full-file statement/branch 100%, 4.000
  differenziali e sei mutanti respinti. Espansione helper ricostruisce AST
  originali; ordine, query, fallback e riferimenti preservati. Ratchet scoped
  e lint PASS; globale resta exit 2 sul delta Tributi estraneo, baseline intatta.
- Residui: inference principale `103/60/264/4`, ensure_candidate
  `34/23/110/2`, inferred ARP `25/14/87/3`; non affrontati oltre la deduplica.
  Dettagli `NETWORK_SCAN_HISTORY_2026-11-17.md`.

## 2026-11-17 — Lock del job telemetry Network

- `_run_job_wrapper` `IMPROVED`: cognitive/cyclomatic/LOC/nesting
  `20/10/42/3→14/8/30/3`; helper acquire `1/2/7/1`, release `1/2/9/1`,
  tutti sotto soglia. File cognitiva 22→18, decisioni 11 invariate, Warning
  2→0, Error 0 invariati; nessun debito trasferito.
- 59 test prima/dopo, full-file statement/branch 100%, 4.000 confronti
  differenziali e sei mutanti respinti. Ordine SQL/lock/cleanup, skip concorrente,
  eccezioni e cancellazioni preservati; wrapper AST identico espandendo helper.
  Ratchet scoped/lint PASS; baseline e altri WIP preservati.
- Nessun hotspot residuo nel file. Dettagli
  `NETWORK_TELEMETRY_LOCK_2026-11-17.md`; nessuna slice adiacente avviata.

## 2026-11-17 — Creazione soggetti tracciati Network

- `create_tracked_subject` `IMPROVED`: cognitive/cyclomatic/LOC/nesting
  `48/29/72/3→13/13/42/2`. Target resolver `6/5/18/2`, reactivation `9/8/18/1`,
  entrambi sotto soglia. File cognitiva 82→62, decisioni 58→53, Error 3→1,
  Warning 3 invariati; nessun debito trasferito agli helper.
- 120 test prima/dopo, full-file statement/branch 100%, 4.000 confronti
  differenziali e sei mutanti respinti. Due commit legacy, ordine ORM/SQL,
  campi omessi/vuoti, autore e errori preservati. Ratchet scoped e lint PASS;
  globale resta exit 2 sul delta Tributi estraneo; baseline e report intatti.
- Residui tracking routes: parametri get_tracked_subjects Error, LOC lista
  e cyclomatic creazione Warning, parametri attivita Warning. Non affrontati.
  Dettagli `NETWORK_TRACKING_CREATION_2026-11-17.md`.

## 2026-11-17 — Riepilogo VPN bypass Network

- `get_vpn_bypass_summary` in router/routes/tracking.py: `closed`, `IMPROVED`,
  cognitive/cyclomatic/LOC/nesting `26/21/86/2 → 1/2/36/1`. Helper accumulo
  `7/8/15/1`, collector alert `2/3/36/0`, SELECT comune `2/3/7/0`, tutti
  sotto soglia. File cognitiva 96→82 e decisioni 66→58, Error 6→3,
  Warning 3 invariati; nessuna violation trasferita.
- 88 test prima/dopo, full-file statement/branch 100%, 4.000 confronti
  equivalenti e sei mutanti respinti. Query SQL/parametri, ordine delle sei
  letture, getter/categorie/fallback/risposta preservati. Ratchet scoped PASS,
  globale exit 2 per ambiguita Tributi preesistente. Residui: create tracking,
  parametri e LOC lista; nessun altro hotspot avviato.
  Dettagli in `NETWORK_VPN_SUMMARY_2026-11-17.md`.

## 2026-11-17 — Policy ingestione listener Syslog Network

- `SophosSyslogListener.handle_message`: `closed`, `IMPROVED`, cognitive/
  cyclomatic/LOC/nesting `16/10/22/2 → 7/5/9/2`, metodo policy/ingest
  `6/6/15/1` con quattro parametri sotto soglia. File cognitiva 51→48,
  decisioni 36 invariate, Warning 3→1; nessuna violation trasferita.
- 61 test prima/dopo, full-file statement/branch 100%, 5.000 confronti
  equivalenti e sei mutanti respinti. Sessione prima del try, policy,
  log/rollback/close, errori, worker e UDP preservati. Fix import Callable
  richiesto da Ruff, test/differenziale ripetuti sui byte finali.
  Residuo: Warning sui sei parametri del costruttore. Nessun altro hotspot
  iniziato. Dettagli in `NETWORK_SYSLOG_POLICY_2026-11-17.md`.

## 2026-11-17 — Batch registrazione metriche SNMP Network

- `poll_sophos_firewall_metrics`: `NO_SAFE_CHANGE`, consegna `TEST_ONLY`.
  Runtime `12/11/40/2` invariato. Candidato esterno polling `9/9/23/1`, helper
  `3/3/26/2` con cinque parametri: un nuovo Warning sostituirebbe quello
  ciclomatico, senza ridurre cognitiva 70 o decisioni 53 del file. Respinto
  prima di applicarlo; nessuna riduzione contabilizzata.
- 16 nuovi test, 164 PASS complessivi, runtime full-file statement/branch 100%,
  cinque mutanti in memoria respinti. Restano Warning ciclomatico polling ed
  Error parametri record_firewall_metric. Nessun altro hotspot iniziato.
  Dettagli in `NETWORK_SNMP_RECORDING_2026-11-17.md`.

## 2026-11-17 — Validazione assegnatario patch dispositivi Network

- `patch_device` in router/routes/devices.py: `closed`, `IMPROVED` sulla
  ciclomatica; cognitive/cyclomatic/LOC/nesting `14/11/33/2 → 8/7/30/2`,
  validatore `6/5/5/2` sotto soglia. Warning 1→0, Error 1 invariato;
  cognitiva file 32 e decisioni 26 invariate. 118 test prima/dopo, full-file
  statement/branch 100%, 4.000 scenari equivalenti e cinque mutanti respinti.
  Ratchet mirato PASS; globale exit 2 per ambiguita Tributi preesistente.
  Residuo file: parametri get_devices. Nessun'altra slice avviata.
  Dettagli in `NETWORK_DEVICE_ASSIGNEE_2026-11-17.md`.

## 2026-11-17 — Applicazione campi bulk dispositivi Network

- `bulk_update_devices` in router/routes/devices.py: `closed`, cognitive/
  cyclomatic/LOC/nesting18/12/28/2→5/6/23/1, helper8/7/9/1 sotto soglia.
  Warning3→1, Error1 invariato; cognitiva file37→32, decisioni26 invariate.
  92test prima/dopo, full-file100%,8000scenari equivalenti e cinque mutanti
  respinti. Residui: parametri get_devices e Warning ciclomatico patch_device.
  Dettagli in `NETWORK_DEVICE_BULK_2026-11-17.md`.

## 2026-11-17 — Decodifica risposta SNMP Network

- `_snmp_get_values_async` in sophos_snmp.py: `closed`, cognitive/cyclomatic/
  LOC/nesting13/11/20/2→9/8/14/1, decoder4/4/8/2 sotto soglia. Warning2→1,
  Error1 invariato; cognitiva70 e decisioni53 invariate. 148test prima/dopo,
  full-file100%,12000scenari equivalenti e cinque mutanti respinti.
  Residui: nove parametri record metric e ciclomatica11 del polling.
  Dettagli in `NETWORK_SNMP_RESPONSE_2026-11-17.md`.

## 2026-11-17 — Statistiche riepilogo attivita Network

- `_build_tracked_subject_activity_summary`: `reduced`, cognitive/cyclomatic/
  LOC/nesting48/25/121/3→11/6/61/2. Query e accumulatore `activity_stats.py`
  tutti sotto soglia. Error3→0, Warning0→1(LOC): netto due violation eliminate,
  Warning residuo dichiarato. Aggregati cognitiva168→159, decisioni115 invariate.
  261test prima/dopo, full-file100% sui due runtime,8000scenari equivalenti e
  cinque mutanti respinti. Restano61LOC nel builder; nessun Error in tracking
  o stats. Dettagli in `NETWORK_ACTIVITY_STATS_2026-11-17.md`.

## 2026-11-17 — Contatori traffico attivita soggetti Network

- `_build_tracked_subject_activity_summary` in `network/router/helpers/tracking.py`:
  `reduced`, cognitive/cyclomatic/LOC/nesting68/32/133/4→48/25/121/3.
  Helper traffico14/8/17/3 sotto soglia; file cognitiva174→168, decisioni115
  invariate. Error3 invariati, Warning1→0. 248test prima/dopo, full-file100%,
  8000scenari equivalenti e cinque mutanti respinti. Restano tre Error nel
  summary; dettaglio in `NETWORK_ACTIVITY_TRAFFIC_2026-11-17.md`. Gate globale
  resta ambiguo su Tributi, non assorbito tramite baseline o matcher.

## 2026-11-17 — Proiezione elementi timeline ARP Network

- `_build_arp_timeline` in `network/router/helpers/tracking.py`: `closed`,
  cognitiva/ciclomatica/LOC35/22/83→7/7/42. Proiezione e helper in
  `helpers/arp_timeline.py` tutti sotto soglia; aggregati cognitiva221→208,
  decisioni141 invariate, Error6→3, Warning1 invariato. 225test prima/dopo e
  finali, full-file100% su entrambi i runtime,6000timeline equivalenti e cinque
  mutanti respinti. Resta il riepilogo attivita68/32/133/4, non avviato.
  Dettagli in `NETWORK_ARP_PROJECTION_2026-11-17.md`; gate globale ancora
  ambiguo su Tributi, baseline e soglie intatte.

## 2026-11-17 — Anomalie temporali timeline ARP Network

- `_build_arp_timeline` in `network/router/helpers/tracking.py`: `reduced`,
  cognitiva/ciclomatica/LOC/nesting63/33/96/4→35/22/83/1. Helper riapparizioni
  e motivi sotto soglia; file cognitiva230→221, Warning2→1, Error6 invariati.
  217test prima/dopo full-file100%,6000timeline equivalenti e cinque mutanti
  respinti. Restano tre Error nel builder e debito invariato nel riepilogo
  attivita. Dettagli in `NETWORK_ARP_ANOMALIES_2026-11-17.md`.

## 2026-11-17 — Riferimento dispositivo scansione Network

- `_serialize_scan_device` in `network/router/helpers/scans.py`: `closed`,
  cognitiva/ciclomatica12/12→7/8, helper lookup5/5 sotto soglia. Warning1→0,
  Error0 invariati; tutti i callable sotto soglia. Cognitiva file12 e decisioni11
  invariate, nessuna riduzione aggregata rivendicata. 89test prima/dopo
  full-file100%,16000scenari equivalenti e cinque mutanti respinti.
  Dettagli in `NETWORK_SCAN_REFERENCE_2026-11-17.md`.

## 2026-11-17 — Classificazione famiglie log Sophos

- `_classify_sophos_log_family_from_values` in `network/router/helpers/firewalls.py`:
  `closed`, cognitiva/ciclomatica38/33→5/6; regole ordinate e due helper sotto
  soglia. File cognitiva64→46, decisioni55→38, Error2→0, Warning0 invariati:
  tutti i callable sotto soglia. 136test prima/dopo full-file100%,25000scenari
  equivalenti e cinque mutanti respinti. Dettagli in
  `NETWORK_SOPHOS_FAMILIES_2026-11-17.md`.

## 2026-11-17 — Contatori traffico evento Network

- `_extract_event_traffic` in `network/router/helpers/endpoints.py`: `closed`,
  cognitiva/ciclomatica12/12→4/5, helper contatori8/8 sotto soglia. Warning1→0,
  Error0 invariati; file interamente sotto soglia. Cognitiva aggregata31 e
  decisioni26 invariate, nessuna riduzione aggregata rivendicata. 145test
  prima/dopo full-file100%,18000scenari equivalenti e cinque mutanti respinti.
  Dettagli in `NETWORK_EVENT_TRAFFIC_2026-11-17.md`.

## 2026-11-17 — Riconciliazione soggetti IP legacy Network

- `_reconcile_legacy_ip_tracked_subject` in `network/router/helpers/tracking.py`:
  `closed`, cognitiva/ciclomatica17/11→2/3; helper fusione metadati10/9 sotto
  soglia. File cognitiva235→230, Error6 invariati, Warning4→2, decisioni141
  invariate. 198test prima/dopo full-file100%,12000scenari equivalenti e quattro
  mutanti respinti. Residuo timeline ARP e riepilogo attivita invariato;
  dettagli in `NETWORK_LEGACY_RECONCILIATION_2026-11-17.md`.

## 2026-11-17 — Matching soggetti tracciati Network

- `_match_tracked_subject_against_event` in `network/router/helpers/tracking.py`:
  `closed`, cognitiva/ciclomatica50/27→10/8, quattro helper sotto soglia.
  File cognitiva250→235, Error8→6, Warning4 invariati, decisioni141 invariate.
  160test prima/dopo full-file100%,25000scenari equivalenti, quattro mutanti
  respinti. Residuo timeline/riconciliazione/attivita invariato; dettagli in
  `NETWORK_TRACKED_MATCHING_2026-11-17.md`. Ratchet mirato PASS; gate globale
  resta ambiguo su Tributi, fuori slice.

## 2026-11-17 — Normalizzazione soggetti tracciati Network

- `_normalize_tracked_value` in `network/router/helpers/tracking.py`: `closed`,
  cognitiva/ciclomatica17/11→10/7, helper dominio4/5 sotto soglia. File
  cognitiva253→250, Error8 invariati, Warning6→4. 117test prima/dopo full-file100%,
  30000casi equivalenti. Residuo tracking invariato; dettagli in
  `NETWORK_TRACKED_NORMALIZATION_2026-11-17.md`.

## 2026-11-17 — OID SNMP personalizzati

- `_load_custom_oids` in `network/sophos_snmp.py`: `closed`, cognitiva/ciclomatica
  21/13→7/6, helper9/9 sotto soglia. File cognitiva75→70, Error1 invariato,
  Warning4→2. 133test prima/dopo full-file100%, 20000configurazioni equivalenti.
  Residuo async/polling/parametri record invariato; dettagli in
  `NETWORK_CUSTOM_OIDS_2026-11-17.md`.

## 2026-11-17 — Riepilogo traffico dispositivo Network

- `_build_device_traffic_summary` in `network/router/helpers/traffic.py`: `closed`,
  cognitiva/ciclomatica32/18→6/5, LOC99→47; cinque helper sotto soglia.
  File cognitiva281→270, Error6→3, Warning1 invariato. 170 test prima/dopo
  full-file100%, 5000 scenari equivalenti. Resta riepilogo statistiche rete
  invariato; dettagli in `NETWORK_DEVICE_TRAFFIC_2026-11-17.md`.

## 2026-11-17 — Suggerimento nome peer Network

- `_extract_peer_hint` in `network/router/helpers/traffic.py`: `closed`,
  cognitiva/ciclomatica15/13→6/6, due Warning eliminati; parser condiviso e
  helper URL sotto soglia. File cognitiva286→281, Error6 invariati,
  Warning3→1. 154 test prima/dopo full-file100%, 16000 confronti equivalenti.
  Residuo riepiloghi traffico/statistiche invariato; dettagli in
  `NETWORK_PEER_HINT_2026-11-17.md`.

## 2026-11-17 — Risoluzione nome peer Network

- `_resolve_peer_label` in `network/router/helpers/traffic.py`: `closed`,
  cognitiva/ciclomatica 56/32→9/7, nesting4→2, quattro helper sotto soglia.
  File cognitiva297→286, Error8→6, Warning4→3. Residuo traffico/statistiche
  e peer hint invariato. 118 test prima/dopo full-file100%, 15000 confronti
  equivalenti; dettagli in `NETWORK_PEER_RESOLUTION_2026-11-17.md`.

## 2026-11-17 — Riepilogo copertura log firewall Network

- `_build_firewall_log_coverage_summary` in `network/router/helpers/firewalls.py`:
  `reduced`, cognitiva/ciclomatica/LOC 22/16/84→2/3/35; tre helper sotto soglia.
  Cognitiva aggregata file 68→64, Error 4→2, Warning 1→0. Restano due Error
  nel classificatore Sophos, invariato. 84 test prima/dopo full-file 100%,
  12000 confronti equivalenti. Dettagli in `NETWORK_LOG_COVERAGE_2026-11-17.md`.

## 2026-11-17 — Risposta WHOIS Network

- `_summarize_ip_whois` in `network/router/helpers/devices.py`: `reduced`,
  cognitiva/ciclomatica 27/20→9/8; costruzione risposta, intervallo e campi
  testuali sotto soglia. File cognitiva 57→55, Error 2→0, Warning 2→1.
  Resta serializer LOC 55 invariato. 141 test prima/dopo, full-file 100%,
  10000 confronti equivalenti. Evidenze in `NETWORK_WHOIS_RESPONSE_2026-11-17.md`.

## 2026-11-17 — Nomi entita RDAP Network

- `_extract_rdap_entity_names` in `network/router/helpers/devices.py`: `reduced`,
  cognitiva/ciclomatica 24/15→2/3. Helper entita 9/8 e predicato 5/6 sotto
  soglia; file cognitiva 65→57, Error 3→2, Warning 3→2. Resta debito WHOIS
  e serializer, invariato. 105 test prima/dopo, full-file 100%; evidenze in
  `NETWORK_RDAP_NAMES_2026-11-17.md`.

## 2026-11-17 — Fallback nomi endpoint firewall Network

- `_resolve_firewall_event_endpoint_labels` in `network/router/helpers/endpoints.py`:
  `reduced`, cognitiva/ciclomatica 18/15→8/7. Helper condiviso 5/5 sotto
  soglia; file cognitiva 36→31 e ciclomatica 34→31, Error 1→0, Warning 2→1.
  Resta `_extract_event_traffic` cyc 12, fuori slice. 36 test prima/dopo
  full-file 100%, 11 API PASS e letture ORM verificate. Evidenze in
  `NETWORK_ENDPOINT_LABELS_2026-11-17.md`.

## 2026-11-17 — Separatori WKT Catasto

- `_split_top_level` in `catasto/services/geometry_serialization.py`: `closed`,
  cognitiva 17→13 e nesting 4→3. File cognitiva 67→63, Warning 2→0;
  ciclomatica, LOC e numero di callable invariati. Nessuna violation residua
  nel file. 28 test full-file 100% prima/dopo; due test API aggiuntivi PASS.
  Evidenze in `GEOMETRY_SPLITTER_2026-11-17.md`.

## 2026-11-17 — Raggruppamento avvisi per pagatore

- `reassign_candidates` in `ruolo/services/payer_assignments.py`: `reduced`,
  cognitive/cyclomatic 18/11→13/9. Helper gruppi 3/3 sotto soglia;
  cognitiva file 52→50, Warning 4→2, nessun debito trasferito.
- Residuo fuori slice: `assign`, cyclomatic 11 e parametri 6 (due Warning).
  Nessuna nuova iterazione aperta. Evidenze in `PAYER_GROUPING_2026-11-17.md`.

## Dati da aggiungere dopo la Fase 1

| Percorso | Max cognitive | Max cyclomatic | Densita | Violazioni | Churn 90d | Rischio | Priorita |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| - | - | - | - | - | - | - | - |

## Regole di selezione

1. Il candidato deve essere misurato dal motore corrente.
2. LOC da sole non determinano la priorita.
3. Preferire una slice con test esistenti e comportamento osservabile.
4. Evitare come primo intervento un dominio fiscale/catastale critico se manca
   caratterizzazione.
5. Considerare churn e difetti storici.
6. Un file dichiarativo puo diventare eccezione stretta, non un refactoring
   artificiale.
7. Ogni goal sposta una sola riga in `in_progress`.

## Stati

- `candidate`: da misurare;
- `ready`: invarianti e test individuati;
- `in_progress`: un solo goal attivo;
- `reduced`: metriche ridotte, debito residuo presente;
- `closed`: sotto soglia o responsabilita adeguatamente separate;
- `blocked`: serve decisione o test mancante;
- `exception-review`: possibile codice dichiarativo da valutare.
- `reorganized`: ownership migliorata senza dichiarare una riduzione di complessita callable.
