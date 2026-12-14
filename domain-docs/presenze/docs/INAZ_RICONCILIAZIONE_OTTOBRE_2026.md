# Riconciliazione INAZ query ↔ scraper — ottobre 2026

## Perché

GAIA legge INAZ in due modi:

- **scraper** (`presenze-scraper` nel `presenze-worker`): apre il cartellino di
  ogni collaboratore e popola `presenze_daily_records`, `presenze_daily_punches`
  e `presenze_event_summaries`. Da qui partono giornaliere e anomalie per GaTe;
- **query HR** (`inaz_hr_query_worker`): esegue SELECT in sola lettura tramite
  la funzione «Esegui SQL» (ComSql) del portale con l'account HR del vault.

L'obiettivo è dismettere lo scraper un gruppo di campi alla volta. Prima bisogna
dimostrare che le tabelle INAZ lette via SQL restituiscono gli stessi valori
già validati in GAIA. Ottobre 2026 è il mese di riferimento: è chiuso e la
campagna del 28 ottobre ha verificato 5.704 giornaliere contro gli artefatti
dello scraper ([INAZ_RIPRESA_2026-10-28.md](INAZ_RIPRESA_2026-10-28.md)).

Questa riconciliazione copre organico, giornate, stato, orario e i minuti
giornalieri. Timbrature, terminali, richieste, anomalie e saldi non hanno ancora
query: sono i passi successivi (vedi in fondo).

## Copertura attuale dei due percorsi

| Dato | Scraper | Query | Tabelle INAZ |
|---|---|---|---|
| Organico, matricola, qualifica, avventizi | parziale | sì | `rapp_lavoro_ris`, `ris_umane`, `rapp_qualifica`, `qual`, `rapp_contratti`, `contratti` |
| Stato giornata, orario programmato/effettivo | sì | sì (orario come chiave, decodificata con `pr_orari`) | `pr_rapp_giornortp`, `pr_orari` |
| Minuti teo/ord/assenza/giustificati/maggiorazione/MPE/STR/trasferta | sì (colonne `Cau00…Cau06` del cartellino) | da riconciliare | `pr_rapp_riepgio`, `pr_causali` |
| Timbrature E/U, terminale | sì | no | candidate `pr_rapp_badge` → `pr_badge_timbrature`, `pr_terminali` |
| Timbrature inserite a posteriori | indiretto | no | candidate `wwpr_rapp_timbric`, `pr_rapp_tv_timbratureorig` |
| Richieste e autorizzazioni | sì | no | candidate `wf_instances`, `sk_richiesta` |
| Anomalie del giorno | sì | no | tabella giornaliera da individuare (`pr_anomaliegiornata` è il catalogo) |
| Saldi ferie/permessi/banca ore | sì | sì | `ev_rapp_spettanzeist`, `ev_rapp_varspett`, `ev_rapp_movimenti`, `ev_conta` |

Nella pipeline GAIA lo scraper esegue solo letture: le scritture su INAZ
(giustificazioni, richieste) esistono solo nella CLI personale `inaz-scraper`.

## Cosa fa il comando

```bash
docker exec gaia-presenze-worker \
  python -m app.modules.presenze.services.inaz_hr_reconciliation --month 2026-10
```

1. Login con la credenziale HR del vault, come `inaz_hr_query_worker --month`
   (stesso lock, stessa gestione di password scaduta, MFA e CAPTCHA).
2. Legge da INAZ per il mese: `rapporti`, `giornate`, `movimenti` (le stesse
   query dell'acquisizione mensile) e i cataloghi `orari` e `causali`.
3. Legge da GAIA le giornaliere del mese con il collaboratore di riferimento.
4. Confronta e salva `hr-riconciliazione-2026-10.json` in `INAZ_HR_STATE_DIR`
   (`/var/lib/gaia/inaz-query-hr`, file 0600, sostituzione atomica).
5. Stampa solo conteggi aggregati, senza matricole né nomi.

Non scrive nel database GAIA e non pubblica nulla su GaTe. Si può ripetere.
Non avviarlo alle 06:00 Europe/Rome: il timer `gaia-inaz-hr-month` userebbe lo
stesso lock e uno dei due terminerebbe.

### Prerequisiti

- Immagine del worker con questo modulo (branch `feat/inaz-riconciliazione-ottobre`).
- Policy ComSql del tenant con `pr_orari` in aggiunta alle tabelle già richieste
  dall'acquisizione mensile. `pr_causali` è già presente. Le due query nuove
  leggono solo `kint`, `codice`, `descr` e, per le causali, `codinaz`.
- Credenziale HR attiva (pulsante **Test** in Elaborazioni → Impostazioni →
  Presenze INAZ).

Le colonne di `pr_orari` e `pr_causali` vengono dal dizionario di
`inaz-admin-scraper`, ma non sono mai state lette sul tenant. Se l'intestazione
restituita non coincide, il comando si interrompe senza scrivere il report
(stesso controllo dello schema dell'acquisizione mensile).

## Query

### INAZ (ComSql, pagine da 100 righe per chiave crescente)

Le query stanno in `backend/app/modules/presenze/services/inaz_hr_sql/`, un
file per catalogo. Ognuna legge `SELECT TOP 100 ... WHERE kint > {ultimo}
ORDER BY kint`: il modulo `inaz_hr_month` ripete la query con l'ultima chiave
letta finché la pagina torna vuota. `{inizio}` e `{fine}` sono il primo giorno
del mese e del mese successivo (fine esclusa); `{anno}` e `{mese}` il mese
richiesto. Le colonne sono rinominate in italiano e i nomi sono quelli di
`CATALOGS` in `inaz_hr_month.py`.

| File | Tabelle INAZ | Filtro | Uso nel confronto |
|---|---|---|---|
| `rapporti.sql` | `rapp_lavoro_ris`, `ris_umane`, `rapp_qualifica`, `qual` | rapporti attivi nel mese, con le qualifiche valide nel mese | identità (kint, matricola) |
| `avventizi.sql` | `rapp_lavoro_ris`, `rapp_contratti`, `contratti` | operai (`tipodip_ris = 'N'`) con contratto `3` nel mese | elenco avventizi |
| `giornate.sql` | `pr_rapp_giornortp` | giornate del mese (stato, orario programmato ed effettivo) | stato e orario |
| `movimenti.sql` | `pr_rapp_riepgio`, `pr_causali` | quantità giornaliere del mese | minuti per causale |
| `orari.sql` | `pr_orari` | catalogo | codice orario |
| `causali.sql` | `pr_causali` | catalogo | profilo causali |
| `timbrature.sql` | `pr_rapp_timbrature` | timbrature del mese | timbrature |
| `anomalie.sql` | `pr_rapp_giornortp_stato`, `pr_rapp_giornortp`, `pr_anomaliegiornata` | anomalie delle giornate del mese, con `nascondiss` | anomalie |
| `spettanze.sql` | `ev_rapp_spettanzeist` | riga di dicembre degli anni precedenti e riga del mese richiesto | saldi istituti |
| `variazioni_spettanza.sql` | `ev_rapp_varspett` | variazioni con inizio (`dini`) prima della fine del mese | saldi istituti |
| `contatori.sql` | `ev_rapp_movimenti` | movimenti con data operazione prima della fine del mese | saldi contatori |
| `conti.sql` | `ev_conta` | catalogo contatori | nome del contatore (banca ore, ferie congelate) |

Ogni tabella deve essere nella policy del portale; senza, la preview ComSql
rifiuta la query. Le regole di calcolo dei saldi sono nella sezione
[Saldi](#saldi--10-dicembre-2026).

### GAIA (PostgreSQL)

Il modulo usa SQLAlchemy. Per una verifica manuale, la query equivalente è:

```sql
SELECT c.id AS collaboratore, c.kint, c.employee_code AS matricola,
       c.company_code AS azienda, c.is_active AS attivo,
       r.work_date AS giorno, r.stato, r.schedule_code AS orario,
       r.teo_minutes, r.ordinary_minutes, r.absence_minutes,
       r.justified_minutes, r.maggiorazione_minutes, r.mpe_minutes,
       r.straordinario_minutes, r.trasferta_minutes
FROM presenze_collaborators c
LEFT JOIN presenze_daily_records r
  ON r.collaborator_id = c.id
 AND r.work_date >= DATE '2026-10-01' AND r.work_date < DATE '2026-11-01'
ORDER BY c.employee_code, r.work_date;
```

## Regole di confronto

**Identità.** Il confronto è INAZ con INAZ: `presenze_collaborators.kint` e
`employee_code` arrivano dallo scraper (chiave `Kint=` della lista collaboratori
e codice dipendente). Un collaboratore è collegato al rapporto:

1. per `kint` uguale a `rapp_lavoro_ris.kint`;
2. altrimenti per `employee_code` uguale a `codice_dipendente`, solo se il codice
   corrisponde a un unico rapporto del mese.

Codici con più rapporti restano `multipla`, codici assenti `assente`. Un `kint`
in contrasto con la matricola finisce in `conflitti_kint_matricola`. Il mapping
verso gli utenti GAIA (`application_user_id`) non viene letto né modificato.

**Giornate.** La chiave è (rapporto, giorno). Le date INAZ sono accettate nei
formati `AAAA-MM-GG`, con ora, `GG/MM/AAAA` e `AAAAMMGG`. Una data non
riconosciuta produce una chiave separata, visibile tra i giorni `solo_inaz`.

**Stato.** Gli stati INAZ sono codici e quelli GAIA testi del cartellino. Il
report costruisce la tabella di corrispondenza: per ogni stato INAZ, lo stato
GAIA prevalente e la sua quota.

**Orario.** `schedule_code` GAIA è confrontato con il codice dell'orario
effettivo, del programmato e con le chiavi grezze. Un giorno può coincidere con
più colonne; quelli senza alcuna coincidenza sono contati in `nessuno`, con un
campione di 20 casi.

**Minuti.** Le quantità di `pr_rapp_riepgio` sono già in minuti
(`um_riepgio = 1` su tutto ottobre); il divisore è il teorico del giorno e serve
solo per convertire in giorni. Per ogni giorno condiviso si confronta il campo
GAIA con la quantità INAZ, con tolleranza di 1 minuto. I giorni in cui entrambi
valgono zero non contano; ogni altro giorno vale +1 se coincide e -1 se no.
Per ogni campo il report contiene:

- `singole`: le tre causali che da sole ottengono il punteggio più alto;
- `somma`: una formula costruita a passi. A ogni passo si aggiunge o si
  sottrae la causale che migliora di più il punteggio; ci si ferma quando nessuna
  lo migliora, oppure dopo 6 termini. A parità si preferisce l'addizione e poi
  l'ordine alfabetico.

La ricerca a passi trova somme in cui ogni giorno è spiegato da una causale
diversa (ad esempio ferie un giorno e malattia un altro), oppure una differenza
come `ORETEO - ORD`. Non trova una somma in cui nessuna causale, da sola,
migliora il punteggio: due causali che si sommano nello stesso giorno senza
che una delle due coincida già.

**Timbrature.** La query `timbrature.sql` legge `pr_rapp_timbrature` del mese.
Per rapporto e giorno, tra letture consecutive con lo stesso verso a meno di
5 minuti si tiene la prima, come il cartellino. Ogni lettura rimasta cerca in
GAIA un'entrata (`E`) o un'uscita (`U`) allo stesso minuto, con 1 minuto di
tolleranza; se non la trova, si prova il verso di `versoassegnato`. Le
giornate senza giornaliera GAIA si contano a parte. Il report conserva un
campione di 20 giorni diversi con i minuti di INAZ e di GAIA.

**Anomalie.** La query `anomalie.sql` legge `pr_rapp_giornortp_stato` con la
data della giornata e il flag `nascondiss` del catalogo. I codici nascosti nel
self-service si contano a parte; gli altri si confrontano per giornata e codice
con le anomalie salvate dallo scraper in `raw_payload_json`, con dalle/alle
vuoti letti come 00:00. Il report conserva un campione di 20 giornate diverse.

**Profilo causali.** Per ogni causale: descrizione, righe, distribuzione di
`unita`, `divisore` e `forzatura`. Serve a capire le unità e le rettifiche
manuali prima di fissare una conversione.

## Lettura del report

| Sezione | Contenuto | Atteso per procedere |
|---|---|---|
| `identita.collegamenti` | conteggio per `kint`, `matricola`, `multipla`, `assente` | `multipla` e `assente` spiegati uno per uno |
| `identita.conflitti_kint_matricola` | kint e matricola puntano a rapporti diversi | vuoto |
| `identita.rapporti_senza_collaboratore` | rapporti INAZ del mese senza collaboratore GAIA | tutti fuori perimetro (es. dirigenti, cessati a inizio mese) |
| `identita.attivi_senza_giornaliere` | collaboratori attivi senza giornaliere di ottobre, con rapporto e giornate INAZ | spiega i 12 codici non restituiti il 28/10 |
| `giornate.solo_inaz` / `solo_gaia` | giorni presenti da una sola parte | spiegati, idealmente 0 |
| `giornate.giornaliere_gaia_non_collegate` | giornaliere GAIA di collaboratori non collegati | 0 dopo aver risolto l'identità |
| `giornate.stati` | corrispondenza stato INAZ → GAIA | quota ≥ 0,99 per ogni stato frequente |
| `giornate.orario` | coincidenze per colonna | `effettivo` ≥ 99% dei giorni condivisi |
| `campi.<campo>.somma` | formula di causali con uguali, diversi e quota | quota ≥ 0,98 su molti giorni |
| `timbrature.quota` | timbrature uguali sul totale confrontato | ≥ 0,99 |
| `timbrature.timbrature` | uguali, `verso_assegnato`, `mancanti_in_gaia_<tipo>`, `solo_gaia` | mancanti e solo GAIA vicini a zero |
| `timbrature.giorni_inaz_senza_giornaliera` | giorni INAZ con timbrature e senza giornaliera GAIA, per rapporto collegato o no | `collegato` = 0 |
| `anomalie.codici` | per codice: in entrambi, solo GAIA (risolte dopo lo scraper), solo INAZ | solo INAZ vicino a zero |
| `anomalie.intervalli` | dalle/alle uguali o diversi nei codici in entrambi | diversi vicino a zero |
| `anomalie.nascoste_self_service` | codici che il cartellino self-service non mostra (STRNA, ECCEV) | informativo |
| `causali` | unità, divisori, forzature | unità coerente con la conversione scelta |

Soglie e decisioni vanno confermate da chi gestisce le Presenze: sono proposte,
non regole di sistema.

## Verifica con il cartellino

Il confronto con GAIA dimostra l'equivalenza con lo scraper, non la correttezza
dei valori. Per ogni campo promosso:

1. scegliere 2 rapporti operai, 2 impiegati e 1 avventizio;
2. per ciascuno, 5 giorni: almeno uno con ferie o permesso, uno con straordinario
   e tutti i giorni elencati nei campioni di differenza;
3. registrare valore del cartellino INAZ elaborato, valore della query nella
   stessa unità, valore GAIA, differenza e spiegazione;
4. conservare l'esito nell'area privata HR, non in questo repository.

## Limiti noti

- Lo scraper ha aggiornato ottobre fino al 10 novembre (il primo slot include il
  mese precedente fino al giorno 10). La query legge INAZ oggi: rettifiche
  successive compaiono come differenze e vanno spiegate con la data di modifica
  sul portale.
- `giornortp` e `riepgio` contengono i valori elaborati da INAZ, come il
  cartellino. Le timbrature grezze possono precederli.
- Le corrispondenze trovate sono statistiche. Una causale con quota alta ma
  supporto basso non basta.
- Le colonne di `pr_orari` e `pr_causali` non sono ancora verificate sul tenant.

## Esito su ottobre — 9 dicembre 2026

Rilascio: overlay del solo `presenze-worker` sopra l'immagine attiva
`gaia-verso-presenze-worker:d958fbf8`, immagine `gaia-ricon-presenze-worker:d23ef506`.
È stato acquisito il lock condiviso `gaia-rollout.lock`, la configurazione
Compose è risultata identica salvo l'immagine e il container è tornato healthy.
Rollback: `python3 release.py` in
`/mnt/gaia-archive/gaia/inaz-riconciliazione-d23ef506-20261209/` (rollback
automatico solo in `apply`; per tornare indietro a mano rieseguire
`docker compose up` con i file Compose elencati in `plan.json` e senza l'overlay).
Nella stessa directory c'è la copia della policy prima dell'aggiunta di `pr_orari`.

Esecuzione alle 15:57 Europe/Rome in 78 secondi, report in
`hr-riconciliazione-2026-10.json`. Il timer `gaia-inaz-hr-month` non risulta
installato come unità systemd. I file `hr-personale` di novembre e dicembre
risultano comunque aggiornati alle 06:02.

### Identità

| Voce | Valore |
|---|---|
| Rapporti INAZ del mese | 265 |
| Collaboratori GAIA | 198 |
| Collegati per `kint` | 186, nessun conflitto con la matricola |
| Collaboratori senza rapporto né matricola nel mese | 12 |
| Attivi senza giornaliere di ottobre | 13, di cui 12 senza rapporto INAZ nel mese |
| Rapporti INAZ senza collaboratore GAIA | 79 (33 impiegati, 31 collaboratori, 11 altri, 2 dirigenti, 2 operai; 37 con giornate) |

I 12 codici che lo scraper non aveva restituito il 28/10 corrispondono a
collaboratori senza rapporto attivo in ottobre: non sono un errore di
acquisizione. Lo scraper vede solo i 196 codici configurati, mentre le query
vedono tutto l'organico. Va deciso se il perimetro GaTe deve restare quello
attuale.

### Giornate, stato e orario

| Voce | Valore |
|---|---|
| Giorni presenti in entrambi | 5.734 |
| Solo INAZ | 1.178, quasi tutti dei 79 rapporti senza collaboratore (1.147) |
| Solo GAIA | 1 |
| Orario effettivo uguale a `schedule_code` | 5.734 su 5.734 (100%) |

| Stato INAZ | Giorni | GAIA prevalente | Quota |
|---|---|---|---|
| `1` | 5.465 | Giornata regolare | 93,6% (328 «Giornata anomala») |
| `2` | 234 | Giornata anomala | 98,7% |
| `3` | 35 | Giornata anomala | 80% |

`statogiornata` non coincide con l'esito del cartellino: «Giornata anomala»
dipende anche dalle anomalie del giorno, che le query non leggono ancora.

### Minuti

`um_riepgio` vale sempre `1` e le quantità sono già in minuti. Il divisore è il
teorico giornaliero (385, 420, 580…) e serve a convertire in giorni.
`quantita_su_divisore_in_minuti` non è quindi una lettura valida.

| Campo GAIA | Giorni con valore | Migliore | Quota | Lettura |
|---|---|---|---|---|
| `teo_minutes` | 4.430 | ORETEO | 99,9% | corrispondenza confermata |
| `ordinary_minutes` | 3.717 | ORD | 96,5% | buona, le differenze vanno spiegate |
| `absence_minutes` | 4.412 | ORETEO | 93,8% | il campo GAIA coincide quasi sempre con il teorico: da verificare cosa contenga la colonna `Cau02` del cartellino |
| `justified_minutes` | 542 | nessuna causale singola | — | somma di causali di assenza (FERIE, MAL, P. ORD, PSERV…) |
| `mpe_minutes` | 3.121 | MPR | 72,1% | parziale, possibile combinazione MPR/EXT |
| `straordinario_minutes` | 3 | — | — | GAIA quasi vuoto, INAZ ha 319 righe STRd |
| `maggiorazione_minutes`, `trasferta_minutes` | 0 | — | — | GAIA vuoto nel mese |

Questi primi risultati usavano ancora le conversioni e contavano le
coincidenze zero con zero. Rieseguito alle 17:50 con il calcolo corretto
(overlay `312a174a`: solo minuti, zero con zero esclusi, somme di causali):

| Campo GAIA | Giorni con valore | Formula trovata | Uguali | Diversi | Quota |
|---|---:|---|---:|---:|---:|
| `teo_minutes` | 4.430 | `ORETEO` | 4.426 | 4 | 0,999 |
| `ordinary_minutes` | 3.717 | `ORD` | 3.706 | 136 | 0,965 |
| `absence_minutes` | 4.412 | `ORETEO` | 4.155 | 275 | 0,938 |
| `justified_minutes` | 542 | `MAL + FERIE + PSERV + P. ORD + ASPNR + EXFEST` | 481 | 209 | 0,697 |
| `mpe_minutes` | 3.121 | `MPR + EXT + *STR25` | 2.867 | 386 | 0,881 |
| `straordinario_minutes` | 3 | nessuna | 0 | 3 | — |
| `maggiorazione_minutes`, `trasferta_minutes` | 0 | nessuna | — | — | — |

`absence_minutes` coincide con il teorico nel 94% dei giorni: in GAIA quel
campo contiene probabilmente un'altra colonna del cartellino, non l'assenza. Va
verificato sul parser dello scraper prima di cercare causali. Per
`justified_minutes` le singole causali coprono un giorno ciascuna (malattia,
ferie, permessi); il 30% di giorni diversi indica causali sommate nello stesso
giorno, che la ricerca a passi non trova, oppure giustificativi che GAIA non
somma.

### Primo esito per la dismissione

Possono già passare a query, dopo il controllo a campione sul cartellino:
organico, orario effettivo e programmato, ore teoriche (ORETEO) e ore ordinarie
(ORD). Prima vanno chiariti assenza, giustificati, maggior presenza e
straordinari. Timbrature, richieste, anomalie e saldi restano sullo scraper.

## Timbrature, richieste, anomalie e saldi: tabelle candidate

Lo scraper legge queste informazioni dal cartellino (`Cartellino_Giorno.aspx`
e griglie `#TblAnom`, `#TblRich`) e dal riepilogo eventi. Il dizionario
`inaz-admin-scraper` indica le tabelle candidate qui sotto; per molte non
conosce le colonne.

| Dato GAIA | Campi usati | Tabelle candidate | Colonne già note |
|---|---|---|---|
| Timbrature (`presenze_daily_punches`) | ora, verso E/U, sequenza | `pr_rapp_badge` (rapporto → badge, con validità) e `pr_badge_timbrature` | `pr_badge_timbrature`: `kpadre`, `data`, `orario`, `verso`, `kterminali`, `coddaterminale`, `progressivo`, `tipotimbratura_org` |
| | | `pr_rapp_timbrature`, `pr_rapp_iterm_timbrature`, `pr_rapp_timbrature_nonvalide` | nessuna |
| Terminale | etichetta | `pr_terminali`, `pr_codterminali` | nessuna |
| Timbrature inserite a posteriori | tipo e nota | `wwpr_rapp_timbric`, `pr_rapp_timbric`, `pr_rapp_tv_timbratureorig`, `wwinstances_timb` | `wwpr_rapp_timbric`: `data`, `orario`, `verso`, `tipotimbric`, `notetimb_ric` |
| Richieste | tipo/codice evento, stato (FRU, ACC, RIF), autorizzato da | `wf_instances`, `wf_workflow`, `wf_workflowstate`, `sk_richiesta`, `ev_eventi` | `wf_instances`: `codworkflow`, `statorichiesta`, `ris_richiesta`, `richiestada`, `dini`, `dend`, `tabella`, `kinttabella`… |
| Anomalie del giorno | codice-descrizione (OREM, TIMB…) | `pr_anomaliegiornata` (catalogo), `wwpr_anomaliegiornata`, altre colonne di `pr_rapp_giornortp` | catalogo: `anomaliegiornata`, `descr` |
| Cambi orario richiesti | orario programmato/effettivo/richiesto | `wwpr_rapp_giornoric` | `codice_prg`, `codice_eff`, `codice_ric`, `stato_ric_cambiora` |
| Saldi (`presenze_event_summaries`) | spettante, fruito, residuo precedente, saldo, autorizzato, pianificato, richiesto | `ev_rapp_spettanzeist`, `ev_rapp_varfruiti`, `ev_rapp_varspett`, `ev_rapp_movimenti`, `ev_gestresidui`, `ev_rapp_conta`, `ev_conta` | `ev_rapp_varspett`: `kpadre`, `keventi`, `qtahh`, `segno`, `dini`, `dend`… |

### Sonda delle colonne

Il validatore SQL del connettore accetta `SELECT TOP 0 * FROM UserhrCBO.<tabella>`:
restituisce l'intestazione senza righe e quindi senza dati personali. La sonda
`probe_columns.py` interroga così le 36 tabelle sopra e salva l'esito in
`hr-sonda-colonne.json` nella directory privata. Per eseguirla:

1. aggiungere le tabelle a `select.tables` della policy, dopo averne fatto una
   copia;
2. `docker exec -i gaia-presenze-worker python - < probe_columns.py`, con lo script riportato sotto;
3. per ogni gruppo scegliere la tabella, scrivere la query del mese e
   aggiungerla alla riconciliazione, confrontando con le tabelle GAIA
   corrispondenti (`presenze_daily_punches`, campi `request_*`, anomalie in
   `raw_payload_json`, `presenze_event_summaries`).

```python
"""Sonda una tantum: colonne delle tabelle INAZ candidate (nessuna riga di dati).

Esecuzione nel worker, con le tabelle già aggiunte alla policy ComSql:
  docker exec -i gaia-presenze-worker python - < probe_columns.py
Scrive /var/lib/gaia/inaz-query-hr/hr-sonda-colonne.json (0600) e stampa solo
nomi di tabelle e colonne.
"""

import json
import os

from app.modules.presenze.services.inaz_hr_query_worker import execute_command, run_monthly

GROUPS = {
    "timbrature": [
        "pr_rapp_timbrature", "pr_rapp_badge", "pr_badge", "pr_badge_timbrature",
        "pr_terminali", "pr_codterminali", "pr_rapp_timbric", "wwpr_rapp_timbric",
        "pr_rapp_tv_timbratureorig", "pr_rapp_timbrature_nonvalide",
        "pr_rapp_iterm_timbrature", "pr_timbrature_riconsidera", "pr_arrtimbrature",
        "wwinstances_timb",
    ],
    "richieste": [
        "wf_instances", "wf_workflow", "wf_workflowstate", "sk_richiesta",
        "sk_richiesta_par", "ev_eventi", "ev_eventival",
    ],
    "anomalie": [
        "pr_anomaliegiornata", "wwpr_anomaliegiornata", "pr_rapp_giornortp",
        "wwpr_rapp_giornoric",
    ],
    "saldi": [
        "ev_conta", "ev_rapp_conta", "ev_rapp_spettanzeist", "ev_rapp_varfruiti",
        "ev_rapp_varspett", "ev_rapp_movimenti", "ev_gestresidui", "ev_rapp_evencau",
        "ev_rapp_eventi", "ev_istituti", "ev_codspettistituti",
    ],
}
OUT = "/var/lib/gaia/inaz-query-hr/hr-sonda-colonne.json"


async def probe(service, table):
    try:
        plan = service.preview({"sql": f"SELECT TOP 0 * FROM UserhrCBO.{table}"})
        result = await service.execute(plan["plan_id"], "select")
    except Exception as exc:  # noqa: BLE001 - ogni tabella resta indipendente
        return {"errore": type(exc).__name__, "dettaglio": str(exc)[:200]}
    columns = [c.lower().removesuffix("clear") for c in result["columns"]]
    return {"colonne": columns, "righe": len(result["rows"])}


async def collect(service):
    report = {}
    for group, tables in GROUPS.items():
        report[group] = {table: await probe(service, table) for table in tables}
    fd = os.open(OUT, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as handle:
        json.dump(report, handle, ensure_ascii=False, indent=1)
    for group, tables in report.items():
        print("##", group)
        for table, found in tables.items():
            print(table, found.get("colonne") or found)


raise SystemExit(execute_command(lambda: run_monthly(collect)))
```

Una tabella con più di 64 colonne viene rifiutata dal limite del connettore.
Se ComSql non restituisce l'intestazione con zero righe, la sonda registra
l'errore: in quel caso servirà `TOP 1`, che legge una riga di dati personali e va
autorizzato.

### Esito della riconciliazione completa — 9 dicembre 2026, ore 22

Overlay `gaia-ricon-presenze-worker:333179c2`, costruito sopra
`gaia-asm2-presenze-worker:8e518d4f` (PR #59). Campi e giornate invariati
rispetto all'esecuzione delle 17:50.

**Timbrature.** Quota 0,989: 8.455 uguali, 7 riconosciute con
`versoassegnato`, 54 mancanti in GAIA (44 da terminale, 10 `SW`), 33 solo GAIA;
425 doppioni scartati. Giornate: 3.834 uguali, 62 diverse. Le 33 solo GAIA
(erano 3 contando a mano) sono letture che la regola dei 5 minuti scarta e che
il cartellino invece mostra: la regola va rifinita guardando il campione.
Giornate INAZ con timbrature senza giornaliera GAIA: 658 di rapporti non
collegati, 20 di rapporti collegati.

**Anomalie.** OREM 241 in entrambi, 315 solo GAIA, 1 solo INAZ; TMBU 30, 76, 2;
TMBE 19, 32, 2. Intervalli uguali 283 su 290. Nascoste nel self-service: STRNA
837, ECCEV 4. Giornate INAZ con anomalie senza giornaliera GAIA: 121, tutte di
rapporti non collegati.

### Esito della sonda — 9 dicembre 2026

La policy è stata estesa alle 36 tabelle (copia in
`portal-policy.json.before-sonda-20261209`). ComSql restituisce l'intestazione
anche con `TOP 0`: 35 tabelle hanno risposto. `ev_rapp_eventi` è rifiutata dal
connettore (`Invalid columns`, probabilmente oltre 64 colonne o nomi non
validi). Il validatore accetta anche `COUNT(*)` con `GROUP BY` e `JOIN`, quindi
le verifiche si fanno per aggregati, senza righe personali.

**Timbrature.** La tabella giusta è `pr_rapp_timbrature`: `kpadre` è il
rapporto (`rapp_lavoro_ris.kint`), con `data`, `orario`, `verso`,
`versoassegnato`, `tipotimbratura`, `kterminali`, `coddaterminale`,
`progressivo`. Non serve passare dal badge. Ottobre: 11.315 timbrature; tipo
`TR` (terminale) 10.707, `SW` 560, `IT` (app) 44, `MM` 4; verso `T` 2.
`pr_rapp_timbrature_nonvalide` è vuota per ottobre. `wwpr_rapp_timbric` ha le
richieste di timbratura (`FATTO` 664, `INS` 25, `CANC` 1), collegate con
`krichiesta`. `pr_rapp_iterm_timbrature` ha le 44 timbrature da app, con
coordinate: non vanno lette.

Confronto per rapporto con `presenze_daily_punches` (entrate più uscite):
211 rapporti INAZ con timbrature, 179 in GAIA, tutti in comune. Uguali 50, GAIA
con meno timbrature 126, GAIA con più 3; totale 8.941 INAZ contro 8.495 GAIA
(−5%). Il prossimo confronto va fatto per giorno, separando `SW`, `IT` e le
timbrature inserite a posteriori.

**Timbrature giorno per giorno.** `orario` è in minuti dalla mezzanotte
(intero, 455 = 7:35). Per ogni rapporto e giorno, ogni timbratura INAZ cerca in
GAIA un'entrata (verso `E`) o un'uscita (`U`) allo stesso minuto, con 1 minuto
di tolleranza:

| Esito | Timbrature |
|---|---:|
| uguale al minuto | 8.470 (94,7%) |
| doppione con lo stesso verso, GAIA tiene la prima | 420 |
| doppione, GAIA tiene la seconda | 3 |
| mancante in GAIA | 42 (33 da terminale, 9 `SW`) |
| verso diverso (2 coincidono con `versoassegnato`) | 6 |
| in GAIA ma non in INAZ | 3 |

I giorni con almeno una timbratura sono 3.888 in entrambi: 3.512 identici, 376
diversi. I doppioni distano dal gemello 0–4 minuti in 417 casi su 423, mai più
di 9. La regola che riproduce il cartellino è quindi: **tra timbrature
consecutive con lo stesso verso a meno di 5 minuti, tenere la prima**. Con
questa regola le differenze residue sono 54 timbrature su 8.941 (0,6%): le 51 sopra più i 3 casi in cui GAIA tiene la seconda.

Dei 678 giorni INAZ con timbrature senza giornaliera GAIA, 658 sono di rapporti
non collegati a un collaboratore GAIA. 20 sono di rapporti collegati: giorni che
lo scraper non ha acquisito. `versoassegnato` è vuoto in 441 timbrature e
opposto a `verso` in 25: va letto anch'esso, perché indica il verso corretto da
INAZ.

 (`tabella = rapp_lavoro_ris`, `kinttabella` è il
rapporto) ha 2.264 richieste con inizio in ottobre, per workflow:
`ZZ_TIMBRALIVELLI` 654, `ZZ_EVENTIALIVELLI` 798, `CAUT` 435,
`ZZ_STRAORDINARI` 366, `TRASF` 10, `ZZ_ANNULLAEVENTI` 1. `statorichiesta` è
una chiave di `wf_workflowstate` (`codice`, `descrizione`). Il dettaglio di
ogni evento è in `ev_rapp_evencau`: `stato_evento_dett` (FRU 1.764, NFR 132,
ANN 46, ACC 35, RIC 5, STO 5), `dalle/alle`, `qta_prev/qta_eff`, `kcausali`,
`keventi`. Gli stati coincidono con quelli che lo scraper legge.

**Anomalie.** Sono salvate in `pr_rapp_giornortp_stato`, una tabella che il
dizionario non conosceva, trovata il 9 dicembre leggendo `INFORMATION_SCHEMA`
(policy estesa a `information_schema.tables` e `columns`, copia precedente in
`portal-policy.json.before-information-schema-20261209`). Colonne: `kint`,
`kpadre` (la giornata, `pr_rapp_giornortp.kint`), `progressivo`,
`anomaliagiornata` (codice del catalogo `pr_anomaliegiornata`), `dalle`, `alle`
(minuti, vuoti quando il cartellino mostra 00:00), `datareale`.

```sql
SELECT TOP 100 s.kint AS id_riga, g.kpadre AS rapporto, g.data AS giorno,
       s.anomaliagiornata AS codice, s.dalle AS dalle, s.alle AS alle
FROM UserhrCBO.pr_rapp_giornortp_stato s
JOIN UserhrCBO.pr_rapp_giornortp g ON g.kint = s.kpadre
JOIN UserhrCBO.pr_anomaliegiornata a ON a.anomaliegiornata = s.anomaliagiornata
WHERE s.kint > {ultimo} AND g.data >= '{inizio}' AND g.data < '{fine}'
  AND a.nascondiss = 'NO'
ORDER BY s.kint
```

Ottobre in INAZ: 1.229 anomalie su 1.161 giornate (STRNA 806, OREM 362, TMBU 33,
TMBE 24, ECCEV 4). STRNA ed ECCEV hanno `nascondiss = SI`: il self-service, cioè
il cartellino che legge lo scraper, non le mostra, e infatti GAIA non ne ha.
Il filtro `a.nascondiss = 'NO'` dà quello che vede lo scraper; senza filtro la
query dà in più gli straordinari non autorizzati.

Confronto con GAIA per giornata e codice:

| Codice | In entrambi | Solo GAIA | Solo INAZ |
|---|---:|---:|---:|
| OREM | 241 | 315 | 1 |
| TMBU | 30 | 76 | 2 |
| TMBE | 19 | 32 | 2 |

Gli intervalli dalle/alle dei codici in entrambi coincidono in 283 casi su 290
(i 7 diversi sono OREM). Le anomalie solo GAIA sono quelle risolte dopo la
lettura dello scraper: la query legge lo stato attuale, lo scraper una foto.
Lo stesso si vede ricostruendo le anomalie: OREM coincide con la causale `ASS`
di `pr_rapp_svilgio` (229 intervalli uguali su 236) e le TMBE/TMBU solo GAIA
hanno quasi tutte (98 su 106) una richiesta di timbratura in
`wwpr_rapp_timbric`. 156 giornate INAZ con anomalie non hanno giornaliera GAIA
(rapporti non collegati o giorni non acquisiti).

Il catalogo del database contiene 1.513 tabelle e viste (`UserhrCBO` 1.092
tabelle e 386 viste, `DDS` 27, `DWH` 8): il dizionario di
`inaz-admin-scraper` ne conosce circa la metà. Prima di dichiarare assente un
dato va cercato in `INFORMATION_SCHEMA`.

**Saldi.** `ev_rapp_spettanzeist` ha una riga per rapporto, istituto e mese,
con `spettbase`, `spettagg`, `fruito`, `saldo` e i campi di maturazione.
Ottobre: circa 232 rapporti per istituto su `CPO`, `CPS`, `CXFEHH`, `FER`,
`XFE`. GAIA ha 3.807 riepiloghi eventi che coprono ottobre. I movimenti sono
in `ev_rapp_movimenti` (`kconta`, `quantitaacca`, `scarcar`). Il catalogo ha anche `ev_riepilogoeventi`
(`krapp_lavoro_ris`, `dataelab`, `datarif`, `keventi`, `um`, `fruibile`, `fruito`,
`residuoap`, `saldo`, `richiesto`, `accettato`, `pianificato`, `totale`,
`maturato`, `rateo`, `fruitomese`), ma è vuota: INAZ calcola il riepilogo al
momento. Vedi la sezione «Saldi» sotto.

Le query aggregate usate sono nello script `check_october.py`, conservato fuori
dal repository; i conteggi sopra sono il suo output.

## Saldi — 10 dicembre 2026

GAIA salva per ogni collaboratore e periodo i riepiloghi eventi letti dal
self-service (`presenze_event_summaries`, valori grezzi in
`raw_payload_json.values`). Vale sempre saldo = residuo anno precedente +
spettante − fruito e totale = saldo − richiesto. Le unità sono giorni
(`"26,000"`) o ore (`"hh:mm"` oppure `"38"`); le colonne `*_minutes` non sono
affidabili per i giorni, quindi il confronto usa i valori grezzi.

Il codice evento GAIA degli istituti è la chiave di `ev_istituti`
(10001 FER, 10003 XFE, 10010 CXFEHH, 10011 CPO, 10012 CPS). Banca ore e ferie
congelate non hanno codice in GAIA: la descrizione corrisponde a
`ev_conta.descr`.

| Valore GAIA | INAZ |
|---|---|
| spettante istituto | `spettbase + spettagg + spettalt − decurtaz` della riga anno/mese, più le variazioni `ev_rapp_varspett` dell'anno con inizio entro il mese (`qtagg` giorni, altrimenti `qtahh` minuti, segno `segno`; per le ex festività le variazioni `FX` entrano una per festività) |
| fruito istituto | `fruito` della riga anno/mese |
| residuo istituto | somma sugli anni precedenti (righe di dicembre) di spettante + variazioni − fruito; zero per CPO e CPS, che si azzerano a fine anno (evento `AZZPORD`) |
| contatori | `ev_rapp_movimenti`: `scarcar` C carico, F fruito, R richiesto; quantità in minuti se `um_hgn` = 2. Un contatore con carichi di causale R (riporto) si somma sul solo anno: residuo = carichi R, spettante = altri carichi, fruito = F. Gli altri (ferie congelate) sono cumulativi |

`ev_rapp_riportoist`, `ev_rapp_recuperoist` (aggiunte alla policy il 10/12) ed
`ev_gestresidui` sono vuote. La regola di azzeramento dei permessi è una
costante nel codice; la configurazione INAZ dei riporti sarebbe in
`ev_spettanzeist_rip`, non ancora nella policy.

Gli eventi che non sono istituti né contatori (congedi `MA8`, permessi
sindacali `PSIEST`/`PSIRSA`, trasformazioni `TRASF*`, `RicBOFT`, malattia)
sono contati per codice e non confrontati. La descrizione GAIA del congedo di
paternità contiene il nome del familiare: report e output non riportano mai le
descrizioni degli eventi.

Esito (prova sul worker, 10 dicembre), voci uguali / confrontate:

| Voce | Ottobre residuo | spettante | fruito | saldo | Dicembre residuo | spettante | fruito | saldo |
|---|---|---|---|---|---|---|---|---|
| Ferie 10001 | 126/129 | 118/129 | 83/129 | 74/129 | 120/123 | 121/123 | 121/123 | 117/123 |
| Ex festività 10003 | 127/128 | 126/128 | 116/128 | 113/128 | 121/122 | 122/122 | 122/122 | 121/122 |
| Ex fest./ferie ore 10010 | 182/185 | 178/185 | 170/185 | 169/185 | 165/168 | 168/168 | 167/168 | 165/168 |
| Permesso ordinario 10011 | 185/185 | 181/185 | 117/185 | 115/185 | 168/168 | 168/168 | 168/168 | 168/168 |
| Permesso straordinario 10012 | 185/185 | 179/185 | 169/185 | 164/185 | 168/168 | 167/168 | 168/168 | 167/168 |
| Banca ore | 185/185 | 182/185 | 168/185 | 166/185 | 170/170 | 169/170 | 170/170 | 169/170 |
| Ferie congelate | 10/10 | 10/10 | 10/10 | 10/10 | 9/9 | 9/9 | 9/9 | 9/9 |

Dicembre confronta l'import GAIA del 9 dicembre con INAZ al 10: le query
riproducono il riepilogo eventi. A ottobre il fruito differisce perché GAIA
conserva il riepilogo come lo scraper l'ha letto durante il mese, mentre la
riga INAZ di ottobre comprende anche le assenze inserite dopo.

## Prossimi passi

Fatti: riconciliazione di ottobre, timbrature, anomalie e saldi nel confronto
mensile (vedi sopra). Restano:

1. Fissare la tabella causale → campo GAIA con la verifica sul cartellino.
2. Sostituire la costante di azzeramento dei permessi con
   `ev_spettanzeist_rip`, se entra nella policy.
3. Costruire il payload dello scraper (`ParsedCollaboratorPayload`) dalle query (avviato: `inaz_hr_day_compare`, vedi INAZ_HR_QUERY_WORKER.md)
   in modalità ombra, con un report giornaliero delle differenze.
4. Passare a query un gruppo di campi alla volta; ridurre lo scraper a un
   controllo giornaliero e poi spegnerlo.

## Collaudo del codice

```bash
cd backend
python -m pytest -q tests/test_inaz_hr_reconciliation.py tests/test_inaz_hr_month.py \
  tests/test_inaz_hr_causal_fit.py tests/test_inaz_hr_punch_match.py \
  tests/test_inaz_hr_anomaly_match.py tests/test_inaz_hr_balance_match.py \
  --cov=app.modules.presenze.services.inaz_hr_reconciliation \
  --cov=app.modules.presenze.services.inaz_hr_month \
  --cov=app.modules.presenze.services.inaz_hr_causal_fit \
  --cov=app.modules.presenze.services.inaz_hr_punch_match \
  --cov=app.modules.presenze.services.inaz_hr_anomaly_match \
  --cov=app.modules.presenze.services.inaz_hr_balance_match --cov-branch
```

I test usano SQLite in memoria e un servizio ComSql simulato: nessun contatto con INAZ.
Coverage statement e branch al 100% sui moduli elencati.
