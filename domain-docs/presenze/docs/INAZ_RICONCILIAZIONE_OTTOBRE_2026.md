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
| Saldi ferie/permessi/banca ore | sì | no | candidate famiglia `ev_rapp_*`, `ev_conta` |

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

Già in uso: `rapporti.sql`, `giornate.sql`, `movimenti.sql` in
`backend/app/modules/presenze/services/inaz_hr_sql/`. Nuove:

```sql
-- orari.sql
SELECT TOP 100 o.kint AS id_orario, o.codice AS codice, o.descr AS descrizione
FROM UserhrCBO.pr_orari o
WHERE o.kint > {ultimo}
ORDER BY o.kint

-- causali.sql
SELECT TOP 100 c.kint AS id_causale, c.codice AS codice, c.descr AS descrizione,
       c.codinaz AS codice_inaz
FROM UserhrCBO.pr_causali c
WHERE c.kint > {ultimo}
ORDER BY c.kint
```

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

**Minuti.** Per ogni campo GAIA e ogni causale, il report somma per giorno le
quantità della causale e prova tre letture: `quantita`, `ore_in_minuti`
(×60) e `quantita_su_divisore_in_minuti` (÷divisore ×60, quando c'è un
divisore). Il supporto è l'unione dei giorni con il campo GAIA diverso da zero e
dei giorni con la causale. Un giorno è uguale se la differenza è al massimo
1 minuto. Il report conserva i tre candidati migliori per quota.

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
| `campi.<campo>.candidati` | causale e conversione migliori | quota ≥ 0,98 su supporto significativo |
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

Per i campi con pochi o zero valori GAIA, le quote dei candidati derivano da
coincidenze zero con zero e non vanno considerate. Il calcolo va corretto
escludendole, e va aggiunto il confronto con somme di causali.

### Primo esito per la dismissione

Possono già passare a query, dopo il controllo a campione sul cartellino:
organico, orario effettivo e programmato, ore teoriche (ORETEO) e ore ordinarie
(ORD). Prima vanno chiariti assenza, giustificati, maggior presenza e
straordinari. Timbrature, richieste, anomalie e saldi restano sullo scraper.

## Prossimi passi

1. Eseguire il comando su ottobre, leggere il report e risolvere identità e
   giorni mancanti.
2. Fissare la tabella causale → campo GAIA con la verifica sul cartellino.
3. Esplorare con `SELECT TOP` le tabelle di timbrature, terminali, richieste,
   anomalie e saldi, aggiungendole alla policy una alla volta.
4. Costruire il payload dello scraper (`ParsedCollaboratorPayload`) dalle query
   in modalità ombra, con un report giornaliero delle differenze.
5. Passare a query un gruppo di campi alla volta; ridurre lo scraper a un
   controllo giornaliero e poi spegnerlo.

## Collaudo del codice

```bash
cd backend
python -m pytest -q tests/test_inaz_hr_reconciliation.py tests/test_inaz_hr_month.py \
  --cov=app.modules.presenze.services.inaz_hr_reconciliation \
  --cov=app.modules.presenze.services.inaz_hr_month --cov-branch
```

I test usano SQLite in memoria e un servizio ComSql simulato: nessun contatto con INAZ.
Coverage statement e branch al 100% sui due moduli.
