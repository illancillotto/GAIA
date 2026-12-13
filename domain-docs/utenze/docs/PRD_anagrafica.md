# GAIA Anagrafica — Gestione Anagrafiche Soggetti del Consorzio
## Product Requirements Document v1.0

> **Regola repository**
> GAIA Anagrafica non introduce un backend separato. Usa il backend monolite modulare condiviso.

> Consorzio di Bonifica dell'Oristanese — Marzo 2026
> Documento interno — uso riservato

---

## 1. Overview del modulo

GAIA Anagrafica è il modulo di gestione delle anagrafiche dei soggetti del Consorzio di Bonifica dell'Oristanese all'interno della piattaforma GAIA. Fornisce un registro centralizzato di tutti i soggetti (persone fisiche e giuridiche) che intrattengono rapporti con il Consorzio, con importazione guidata dall'archivio NAS esistente, classificazione dei documenti allegati e strumenti di ricerca avanzata.

> **Posizione nel sistema**
> GAIA Anagrafica è il quinto modulo della piattaforma. Condivide autenticazione JWT, database PostgreSQL e infrastruttura Docker con gli altri moduli GAIA. Si integra con GAIA Catasto per la correlazione tra soggetti e visure, e con GAIA Accessi per l'associazione utenti-permessi NAS.
>
> Come gli altri moduli GAIA, l'accesso ad Anagrafica dovrà essere integrato anche nel sistema di abilitazione moduli e sezioni già esistente: flag modulo su `application_users`, sezioni bootstrap, sidebar frontend e home dei moduli.

### 1.1 Contesto: Archivio NAS esistente

Il patrimonio documentale da gestire risiede attualmente su NAS Synology all'indirizzo:

```
smb://nas_cbo.local/settore catasto/ARCHIVIO/
```

La struttura dell'archivio è:

```
ARCHIVIO/
├── A/
│   ├── Cognome_Nome_CODFIS/
│   │   ├── documento1.pdf
│   │   └── ...
│   └── ...
├── B/
├── ...
└── Z/
```

Dati di contesto (rilevati a marzo 2026):
- **27 cartelle** di primo livello (lettere A–Z + cartelle speciali come TELERILEVAMENTO)
- **~6.248 cartelle** anagrafica (una per soggetto)
- **~26.012 file** totali (~30k incluse sottocartelle)
- **~9,3 GiB** occupati su volume da 3,9 TiB
- Nomenclatura cartelle soggetto: `Cognome_Nome_CODFIS` o `RagioneSociale_PIVA`
- Contenuto eterogeneo: PDF pratiche, ingiunzioni, estratti debito, relazioni di notifica, GIF, sottocartelle annidate

### 1.2 Obiettivi

- Centralizzare l'anagrafica dei soggetti in un registro strutturato e ricercabile
- Importare progressivamente le cartelle NAS con classificazione automatica e manuale dei documenti
- Classificare e catalogare i ~26.000 file in categorie omogenee
- Collegare ogni soggetto ai propri documenti allegati, con link diretto al file sul NAS
- Integrare con GAIA Catasto per correlare soggetti a visure e pratiche
- Fornire strumenti di ricerca per operatori e responsabili di settore
- Supportare l'operatività quotidiana del Consorzio (pratiche, ingiunzioni, corrispondenza)

### 1.3 Non obiettivi MVP

- OCR automatico del contenuto dei PDF
- Firma digitale dei documenti
- Workflow di approvazione pratiche
- Notifiche push o email automatiche
- Portale self-service per i soggetti esterni
- Sincronizzazione bidirezionale con il NAS
- Scrittura o modifica di file sul NAS

Nota: il modulo è read-only verso il NAS ma può scrivere nel database GAIA e, se abilitato, nello storage locale GAIA per documenti caricati manualmente.

---

## 2. Requisiti funzionali

### 2.1 Anagrafica soggetti

Il nucleo del modulo è il registro dei soggetti. Ogni soggetto ha una scheda completa con dati anagrafici e documentali.

| Requisito | Priorità | Descrizione |
|-----------|----------|-------------|
| RF-ANA-01 | MUST | CRUD completo: creazione, lettura, modifica, disattivazione logica |
| RF-ANA-02 | MUST | Distinzione tra persona fisica e persona giuridica (diverso set di campi) |
| RF-ANA-03 | MUST | Ricerca full-text per cognome, nome, codice fiscale, partita IVA, ragione sociale |
| RF-ANA-04 | MUST | Collegamento a cartella NAS originale (path smb://) per ogni soggetto |
| RF-ANA-05 | MUST | Import automatico da struttura cartelle NAS con parsing nome cartella |
| RF-ANA-06 | MUST | Gestione documenti allegati con classificazione per tipo |
| RF-ANA-07 | SHOULD | Storico modifiche anagrafica interrogabile: audit log operativo e snapshot puntuali dei dati persona |
| RF-ANA-08 | SHOULD | Collegamento a pratiche e visure GAIA Catasto |
| RF-ANA-09 | COULD | Deduplicazione soggetti (stesso CF/PIVA con cartelle diverse) |
| RF-ANA-10 | COULD | Export anagrafica in CSV/XLSX con filtri |
| RF-ANA-11 | SHOULD | Recupero e storicizzazione avvisi di pagamento Capacitas `inCASS` per soggetto, con stato, importi, dettaglio informativo e link PDF |
| RF-ANA-12 | SHOULD | Sincronizzazione puntuale `inCASS` dalla scheda soggetto con monitoraggio automatico del job e refresh degli avvisi al completamento |

### 2.2 Campi anagrafica — Persona Fisica

| Campo | Obbligatorio | Note |
|-------|-------------|------|
| `cognome` | MUST | Estratto dal nome cartella |
| `nome` | MUST | Estratto dal nome cartella |
| `codice_fiscale` | MUST | Estratto dal nome cartella; validazione formato |
| `data_nascita` | SHOULD | Inserimento manuale post-import |
| `comune_nascita` | SHOULD | Inserimento manuale post-import |
| `indirizzo` | SHOULD | Residenza/domicilio |
| `comune_residenza` | SHOULD | |
| `cap` | SHOULD | |
| `email` | COULD | |
| `telefono` | COULD | |
| `note` | COULD | Campo libero |

### 2.3 Campi anagrafica — Persona Giuridica

| Campo | Obbligatorio | Note |
|-------|-------------|------|
| `ragione_sociale` | MUST | Estratta dal nome cartella |
| `partita_iva` | MUST | Estratta dal nome cartella |
| `codice_fiscale` | SHOULD | Può coincidere con P.IVA |
| `forma_giuridica` | SHOULD | Srl, Spa, Soc. Agr. Semplice, ecc. |
| `sede_legale` | SHOULD | |
| `comune_sede` | SHOULD | |
| `cap` | SHOULD | |
| `email_pec` | COULD | |
| `telefono` | COULD | |
| `note` | COULD | |

### 2.4 Gestione documenti

| Requisito | Priorità | Descrizione |
|-----------|----------|-------------|
| RF-DOC-01 | MUST | Catalogazione dei file NAS per soggetto con tipo documento |
| RF-DOC-02 | MUST | Classificazione tipi documento (vedi sezione 2.5) |
| RF-DOC-03 | MUST | Link diretto al file originale su NAS (path smb://) |
| RF-DOC-04 | MUST | Visualizzazione metadati: nome file, dimensione, data modifica, tipo |
| RF-DOC-05 | SHOULD | Upload di nuovi documenti associati al soggetto (solo storage locale GAIA, mai NAS) |
| RF-DOC-06 | SHOULD | Preview PDF inline per file già importati |
| RF-DOC-07 | SHOULD | Ricerca testuale locale nella lista documenti del dettaglio soggetto per nome file, percorso, tipo e origine classificazione |
| RF-DOC-08 | SHOULD | Lista documenti del dettaglio soggetto collassata a 5 elementi con indicazione esplicita dei documenti rimanenti ed espansione on demand |
| RF-DOC-09 | COULD | Download singolo o ZIP di tutti i documenti del soggetto |
| RF-DOC-10 | SHOULD | Classificazione contenutistica assistita dei documenti, separata dal tipo salvato e revisionabile dall'operatore |

### 2.5 Classificazione tipi documento

Sulla base del contenuto osservato nell'archivio NAS:

| Codice | Etichetta | Descrizione |
|--------|-----------|-------------|
| `INGIUNZIONE` | Ingiunzione di pagamento | Atti formali di ingiunzione |
| `NOTIFICA` | Relata di notifica | Relazione di avvenuta notifica |
| `ESTRATTO_DEBITO` | Estratto di debito | Estratto posizione debitoria |
| `PRATICA_INTERNA` | Pratica interna | Documentazione interna (PE, protocolli) |
| `VISURA` | Visura catastale | PDF visure AdE/SISTER |
| `CORRISPONDENZA` | Corrispondenza | Lettere, comunicazioni varie |
| `CONTRATTO` | Contratto/Convenzione | Atti contrattuali |
| `ALTRO` | Altro | Non classificato o inclassificabile |

La classificazione avviene tramite:
1. **Pattern matching automatico** sul nome del file (es. `INGIUNZIONE-*`, `RELATA*`, `Estratto*`)
2. **Revisione manuale** da parte dell'operatore nella scheda soggetto
3. **Classificazione contenutistica assistita** su testo estratto da PDF/EML/testo o fornito da processi futuri OCR/LLM; l'esito resta in campi separati `content_*` e non modifica automaticamente il `doc_type`

### 2.6 Import da NAS

| Requisito | Priorità | Descrizione |
|-----------|----------|-------------|
| RF-IMP-01 | MUST | Connessione al NAS via SMB/SSH per lettura struttura cartelle |
| RF-IMP-02 | MUST | Parsing nome cartella per estrarre dati anagrafici |
| RF-IMP-03 | MUST | Import per lettera (A, B, ... Z) o per batch manuale |
| RF-IMP-04 | MUST | Preview risultati prima del commit |
| RF-IMP-05 | MUST | Log dettagliato errori e warning di parsing |
| RF-IMP-06 | MUST | Idempotenza: re-import di una cartella non crea duplicati |
| RF-IMP-07 | SHOULD | Rilevamento automatico tipo soggetto (PF vs PG) dal nome cartella |
| RF-IMP-08 | SHOULD | Catalogazione automatica dei file con classificazione pattern-based |
| RF-IMP-09 | COULD | Import asincrono con progress bar per batch grandi |

#### Algoritmo di parsing nome cartella

```
Persona Fisica:  Cognome_Nome_CODICEFISCALE
                 → CF = 16 char alfanumerici (regex: [A-Z]{6}[0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z])

Persona Giuridica: RagioneSociale_TipoSocietà_PARTITAIVA  (es. 3M_Societa_Agricola_Semplice_01238060956)
                 → P.IVA = 11 cifre al fondo
                 → Tutto il resto = ragione sociale (underscore → spazio)

Fallback:        Non classificato — richiede revisione manuale
```

---

## 3. Modello dati

### 3.1 Tabelle principali

| Tabella | Descrizione |
|---------|-------------|
| `ana_subjects` | Anagrafica soggetti: `id, subject_type, status, source_system, source_external_id, nas_folder_path, nas_folder_letter, imported_at, created_at, updated_at` |
| `ana_persons` | Dati persona fisica: `subject_id, cognome, nome, codice_fiscale, data_nascita, comune_nascita, indirizzo, comune_residenza, cap, email, telefono, note` |
| `ana_person_snapshots` | Storico puntuale dei dati persona: `id, subject_id, is_capacitas_history, source_system, source_ref, cognome, nome, codice_fiscale, data_nascita, comune_nascita, indirizzo, comune_residenza, cap, email, telefono, note, valid_from, collected_at` |
| `ana_companies` | Dati persona giuridica: `subject_id, ragione_sociale, partita_iva, codice_fiscale, forma_giuridica, sede_legale, comune_sede, cap, email_pec, telefono, note` |
| `ana_payment_notices` | Avvisi di pagamento `inCASS`: `id, subject_id, source_system, source_notice_id, codice_fiscale, partita_iva, display_name, anno, stato_code, stato_label, data_scadenza, data_pagamento, importi, detail_url, detail_info_*, pdf_links_json, raw_*, synced_at` |

Nota operativa `inCASS`: i campi sintetici del row di ricerca Capacitas (`Riscosso`, `Differenza`, `Carico`, `Sgravio`, `Rateizzato`, `Annullato`, `DataPagamento`, `DataScad`, `UltimoInvio`, lista e stato) devono essere normalizzati in `ana_payment_notices` a ogni sync. Dettaglio, partitario e PDF sono payload pesanti e possono essere preservati nelle sync light.
| `ana_documents` | Documenti: `id, subject_id, doc_type, filename, nas_path, file_size_bytes, file_modified_at, classification_source, storage_type, local_path, uploaded_at, notes` |
| `ana_import_jobs` | Job di import NAS: `id, letter, status, started_at, completed_at, total_folders, imported_ok, imported_errors, log_json` |
| `ana_audit_log` | Log modifiche anagrafiche: `id, subject_id, action, changed_by, changed_at, diff_json` |

### 3.2 Enumerazioni

```
SubjectType: PERSON | COMPANY | UNKNOWN
SubjectStatus: ACTIVE | INACTIVE | DUPLICATE
DocType: INGIUNZIONE | NOTIFICA | ESTRATTO_DEBITO | PRATICA_INTERNA | VISURA | CORRISPONDENZA | CONTRATTO | ALTRO
ClassificationSource: AUTO | MANUAL
StorageType: NAS_LINK | LOCAL_UPLOAD
ImportJobStatus: PENDING | RUNNING | COMPLETED | FAILED
```

### 3.3 Indici di performance

- `ana_persons(codice_fiscale)` — unique
- `ana_person_snapshots(subject_id, collected_at)`
- `ana_companies(partita_iva)` — unique
- `ana_subjects(nas_folder_letter, nas_folder_path)`
- `ana_payment_notices(subject_id, anno, data_scadenza, synced_at)`
- `ana_documents(subject_id, doc_type)`
- Full-text search su `cognome || ' ' || nome` e `ragione_sociale` (PostgreSQL `tsvector`)

### 3.4 Integrazione piattaforma GAIA

Per essere coerente con l'architettura reale del repository, il modulo richiede anche questi interventi trasversali:

- aggiunta del flag `module_anagrafica` su `application_users`
- aggiornamento della property `enabled_modules`
- bootstrap sezioni in `backend/app/scripts/bootstrap_sections.py`
- integrazione del modulo nelle sidebar e nella home frontend
- aggiornamento dei tipi API frontend relativi a `CurrentUser` e `ApplicationUser`

### 3.5 Storico anagrafico da Capacitas

Per il dominio Catasto/Capacitas valgono queste regole:

- il primo scrape utile da Capacitas costituisce la baseline iniziale del profilo in `ana_persons`
- ogni record storico remoto Capacitas importato viene salvato anche in `ana_person_snapshots` con `is_capacitas_history = true` e `source_ref = history_id`, cosi GAIA conserva lo storico completo importato
- gli scrape successivi che modificano il profilo corrente scrivono inoltre uno snapshot differenziale in `ana_person_snapshots` con `is_capacitas_history = false`
- il dato corrente mostrato da Catasto deve uscire da `ana_persons`, non dalle tabelle snapshot Capacitas
- le tabelle Capacitas collegate al catasto consortile (`cat_capacitas_intestatari`, `cat_utenza_intestatari`) non sostituiscono l'anagrafica GAIA: la arricchiscono e la collegano al contesto particella/annualita
- per lo storico anagrafico remoto Involture il flusso canonico e `IDXANA -> GET /elaborazioni/capacitas/involture/anagrafica/{idxana}/storico -> history_id -> GET /elaborazioni/capacitas/involture/anagrafica/storico/{history_id}`; il primo endpoint puo restituire lista vuota quando Capacitas segnala assenza di storico
- per il recupero massivo dello storico e disponibile anche il workflow batch:
  - `POST /elaborazioni/capacitas/involture/anagrafica/storico/import`
  - `POST /elaborazioni/capacitas/involture/anagrafica/storico/import-file`
- input supportati dal workflow batch:
  - lista di `subject_id`
  - lista di `idxana`
  - file `.csv` / `.xlsx` con colonne `subject_id` e/o `idxana`
- comportamento del workflow batch:
  - risoluzione `IDXANA` dal soggetto GAIA quando possibile, con fallback su ricerca Capacitas per codice fiscale
  - fetch lista storico per `IDXANA`
  - fetch dettaglio per ogni `history_id`
  - persistenza idempotente dei record in `ana_person_snapshots` con `is_capacitas_history = true`
  - creazione automatica del soggetto persona solo se l'input parte da `idxana` e Capacitas restituisce un codice fiscale valido non ancora censito
- output del workflow batch:
  - report con conteggi `processed`, `imported`, `skipped`, `failed`
  - contatore aggiuntivo `snapshot_records_imported`
  - dettaglio per riga con `resolved_subject_id`, `idxana`, `history_records_total`, `imported_records`, `skipped_records`

### 3.6 Avvisi di pagamento da inCASS

Per il dominio Utenze è disponibile anche il recupero degli avvisi di pagamento tramite l'applicazione Capacitas `inCASS`.

- il flusso batch parte da `Elaborazioni > Capacitas > inCASS avvisi`
- il backend crea job in `capacitas_incass_sync_jobs`
- il perimetro massivo "a ruolo" usa come sorgente i soggetti presenti nel read-model materializzato `ruolo_avvisi`, non il legacy import file `.dmp`
- il worker elabora i soggetti GAIA che espongono un identificativo fiscale utile (`codice_fiscale` o `partita_iva`)
- per ogni soggetto:
  - apre `Ricerca Avvisi`
  - cerca per identificativo fiscale
  - salva gli avvisi trovati in `ana_payment_notices`
  - opzionalmente persiste il dettaglio informativo della modale `I`
  - opzionalmente persiste i link ai PDF esposti nel dettaglio avviso
  - opzionalmente apre `mailingListOpMass.aspx`, recupera rubrica soggetto, recapiti email/PEC e registro spedizioni `registro-PEC`
  - salva il recapito digitale corrente nell'anagrafica GAIA (`ana_persons.email` o `ana_companies.email_pec`)
  - collega le spedizioni degli avvisi a `ana_payment_notices.raw_detail_json.mailing_list`
  - se richiesto, scarica le ricevute PEC da ObjMan e crea documenti in `ana_documents`
- il dettaglio soggetto espone gli avvisi sincronizzati tramite `GET /utenze/subjects/{subject_id}/payment-notices`

API operative collegate:

- `POST /elaborazioni/capacitas/incass/avvisi/jobs`
- `GET /elaborazioni/capacitas/incass/avvisi/jobs`
- `GET /elaborazioni/capacitas/incass/avvisi/jobs/{job_id}`
- `POST /elaborazioni/capacitas/incass/avvisi/jobs/{job_id}/run`
- `DELETE /elaborazioni/capacitas/incass/avvisi/jobs/{job_id}`
- `GET /utenze/subjects/{subject_id}/payment-notices`

#### 3.6.1 Cosa salva GAIA per ogni avviso

I dati persistiti in `ana_payment_notices` sono separati in tre gruppi:

**Dati obbligatori**

Sono i campi minimi che identificano e collegano l'avviso:

- `subject_id`: soggetto GAIA collegato, se risolto
- `source_system`: sorgente (`incass`)
- `source_notice_id`: identificativo avviso esposto dal portale
- `codice_fiscale` / `partita_iva`: identificativo fiscale usato o restituito
- `display_name`: intestatario leggibile
- `stato_code`
- `stato_label`
- `synced_at`

**Dati opzionali funzionali**

Sono i campi utili alla consultazione operativa del soggetto:

- `source_internal_id`
- `anno`
- `data_scadenza`
- `data_pagamento`
- `tipo_anagrafica`
- `ultimo_invio`
- `lista_id`
- `lista_descrizione`
- `indirizzo`
- `cap`
- `citta`
- `provincia`
- `importo_carico`
- `importo_sgravio`
- `importo_riscosso`
- `importo_residuo`
- `importo_riporto`
- `importo_rateizzato`

**Dati spedizione digitale**

Quando il job viene avviato con `include_mailing_list = true`, GAIA aggiunge al JSON dettaglio:

- `raw_detail_json.mailing_list.contacts`: recapiti email/PEC letti da `get-rubrica-recapiti`
- `raw_detail_json.mailing_list.shipments`: righe `registro-PEC`, con avviso, campagna, destinatario, mittente, oggetto, stato e data evento
- `raw_detail_json.mailing_list.receipt_parents_by_shipment_id`: parent ObjMan restituiti da `get-ricevute-pec`
- `raw_detail_json.mailing_list.receipt_documents_by_parent_id`: metadati dei file ricevuta disponibili in ObjMan

Quando `download_mailing_receipts = true`, per ogni documento ObjMan scaricato GAIA salva:

- file locale sotto `UTENZE_DOCUMENT_STORAGE_PATH` o `ANAGRAFICA_DOCUMENT_STORAGE_PATH`
- record `ana_documents` con `doc_type = corrispondenza`, `classification_source = auto`, `storage_type = local_upload`
- copia su NAS in `{nas_folder_path}/capacitas/ricevute/` quando il soggetto ha una cartella NAS configurata
- `importo_annullato`
- `detail_url`
- `detail_info_html`
- `detail_info_text`
- `pdf_links_json`

**Dati raw / tecnici**

Sono salvati per audit, debug e possibili arricchimenti futuri:

- `raw_row_json`: riga grezza della griglia `Ricerca Avvisi`
- `raw_detail_json`: payload grezzo del dettaglio avviso
- `created_at`
- `updated_at`

#### 3.6.2 Cosa salva GAIA per ogni job di sincronizzazione

Ogni run del workspace `Elaborazioni > Capacitas > inCASS avvisi` viene salvato in `capacitas_incass_sync_jobs`.

**Metadati job**

- `id`
- `credential_id`
- `requested_by_user_id`
- `status`
- `mode`
- `started_at`
- `completed_at`
- `created_at`
- `updated_at`
- `error_detail`

**Payload di ingresso**

Salvato in `payload_json`:

- `credential_id`
- `subject_ids`
- `limit`
- `include_details`
- `include_partitario`
- `continue_on_error`
- `throttle_ms`

**Risultato aggregato**

Salvato in `result_json`:

- `processed_subjects`
- `failed_subjects`
- `notices_found`
- `notices_synced`

**Dettaglio per soggetto**

Dentro `result_json.items[]`:

- `subject_id`
- `identifier`
- `display_name`
- `status`
- `notices_found`
- `notices_synced`
- `error`

#### 3.6.3 Dati esposti al frontend Utenze

Nel dettaglio soggetto GAIA il frontend usa `GET /utenze/subjects/{subject_id}/payment-notices` e mostra:

- codice avviso
- anno
- stato avviso
- scadenza
- residuo
- importi principali (`carico`, `riscosso`, `rateizzato`)
- link al dettaglio avviso sul portale
- dettaglio informativo testuale
- elenco PDF disponibili
- data/ora ultima sincronizzazione

La stessa tab `Avvisi di pagamento` integra inoltre i ruoli storicizzati ottenuti da
`GET /ruolo/soggetti/{subject_id}/avvisi`. Le notifiche PEC e le raccomandate sono presentate
dentro il relativo ruolo; non vengono replicate come associazioni dirette del soggetto. Il
legame autorevole e `ruolo_tributi_registered_mails.avviso_id -> ruolo_avvisi.subject_id`.

#### 3.6.4 Legenda stati avviso derivati

GAIA normalizza e salva gli stati leggibili usando la logica funzionale del portale `inCASS`. I valori oggi supportati sono:

- `Pagato`
- `Non pagato`
- `Parzialmente pagato`
- `Annullato`
- `Con esubero`
- `A riporto`
- `Totalmente sgravato`
- `Rateizzato totalmente pagato`
- `Rateizzato senza pagamenti`
- `Rateizzato e pagato in parte`
- `Pagamento tardivo`
- `Pagamento tardivo registrato post-chiusura`

---

## 4. API Endpoints

Il namespace operativo corrente del backend e `/utenze`.
I path `/anagrafica/*` vanno considerati legacy documentali o redirect frontend dove presenti.

| Endpoint | Metodo | Descrizione |
|----------|--------|-------------|
| `/utenze/subjects` | GET | Lista soggetti con filtri, paginazione, full-text search |
| `/utenze/subjects` | POST | Crea nuovo soggetto manualmente |
| `/utenze/subjects/{id}` | GET | Dettaglio soggetto con documenti, audit log, `person_snapshots` per le persone fisiche e azioni operative embedded come verifica ANPR e richiesta visura per soggetto verso il runtime SISTER |
| `/utenze/subjects/{id}` | PUT | Aggiorna dati soggetto |
| `/utenze/subjects/{id}` | DELETE | Disattivazione logica (status = inactive) |
| `/utenze/subjects/{id}/documents` | GET | Lista documenti del soggetto |
| `/utenze/subjects/{id}/documents` | POST | Upload nuovo documento locale |
| `/utenze/documents/{id}` | PATCH | Aggiorna classificazione documento (tipo, note) |
| `/utenze/documents/{id}` | DELETE | Rimuove documento dall'archivio GAIA (non dal NAS) |
| `/utenze/import/preview` | POST | Anteprima import lettera NAS (senza commit) |
| `/utenze/import/run` | POST | Avvia import lettera NAS con commit |
| `/utenze/import/jobs` | GET | Lista job di import con stato e log |
| `/utenze/import/jobs/{id}` | GET | Dettaglio job: log errori, statistiche |
| `/utenze/stats` | GET | Statistiche: totali per tipo, per lettera, documenti non classificati |
| `/utenze/export` | GET | Export CSV/XLSX con filtri |
| `/utenze/search` | GET | Full-text search unificata su tutti i campi chiave |

Tutti gli endpoint devono riutilizzare auth e controllo accessi condivisi del backend esistente. Oltre al controllo di modulo, le sezioni UI/API devono poter essere ricondotte a section key dedicate, coerenti con il bootstrap sezioni GAIA.

---

## 5. Architettura tecnica

### 5.1 Stack tecnologico

| Componente | Tecnologia |
|------------|------------|
| API modulo | FastAPI router `/utenze` — aggiunto al backend esistente |
| Frontend | Next.js — workspace operativo `/utenze`, con alcuni path legacy `/anagrafica` che reindirizzano |
| Connessione NAS | Preferenza al riuso della configurazione NAS già esistente nel backend (`paramiko`/SSH). SMB opzionale solo se introdotto senza duplicare configurazione e credenziali |
| Parsing CF | `python-codicefiscale` o regex custom |
| Full-text search | PostgreSQL `tsvector` + `tsquery` |
| Export | `openpyxl` per XLSX, `csv` stdlib per CSV |
| Database | PostgreSQL — nuove tabelle migrate con Alembic |
| File storage | Volume Docker locale per upload nuovi documenti |

### 5.2 Struttura cartelle

```
backend/app/modules/utenze/
  models.py          # SQLAlchemy models
  schemas.py         # Pydantic schemas
  router.py or routes.py   # Entry surface coerente con il pattern scelto nel repo
  services.py        # Eventuale surface di compatibilità / export servizi
  repositories.py    # Accesso dati
  services/
    import_service.py    # Logica import NAS: connessione, parsing, commit
    parser_service.py    # Parsing nome cartella → dati anagrafici
    classify_service.py  # Classificazione automatica documenti
    export_service.py    # CSV/XLSX export

frontend/src/app/utenze/
  page.tsx                    # Dashboard modulo
  [id]/page.tsx               # Scheda soggetto con documenti
  [id]/document-row.tsx       # Riga documento, comandi e opzioni di tipo
  import/page.tsx             # Workspace import NAS / registro soggetti
  subjects/page.tsx           # Redirect legacy al workspace import
  visure-routing-anomalies/   # Monitor anomalie visure

domain-docs/utenze/docs/
  PRD_anagrafica.md
  PROMPT_CODEX_anagrafica.md
```

Note architetturali operative:

- il router di modulo va incluso in `backend/app/api/router.py`
- i modelli del nuovo modulo vanno registrati nel bootstrap metadata usato da Alembic/ORM (`backend/app/db/base.py`)
- se servono wrapper o redirect legacy, devono essere secondari rispetto al namespace canonico `backend/app/modules/utenze/`

---

## 6. Pagine frontend

| Route | Contenuto |
|-------|-----------|
| `/utenze` | Dashboard: totali soggetti, documenti non classificati, ultimi importati, link rapidi |
| `/utenze/import#utenze-soggetti` | Registro soggetti con ricerca, filtri, ordinamento e accesso rapido alla creazione |
| `/utenze/[id]` | Scheda soggetto: dati anagrafici, lista documenti, audit log, storico snapshot persona, ANPR e integrazioni embedded |
| `/utenze/import` | Workspace import NAS: selezione lettera, preview, conferma, storico job e sezione soggetti |
| `/utenze/subjects` | Redirect legacy al workspace import |

### Comportamento della scheda soggetto

- La scheda si apre in sola lettura. Dopo la conferma di modifica, un campo
  anagrafico opzionale svuotato viene salvato come `null`. Per le persone,
  selezionare «Soggetto deceduto» conserva la data o il comune già presenti.
  Deselezionarlo svuota entrambi i campi.
- Per una visura personale serve il codice fiscale della persona, anche quando
  la scheda contiene dati aziendali. Per un’azienda la richiesta usa prima la
  partita IVA, poi il codice fiscale. Nell’intestazione della pagina il codice
  fiscale ha precedenza. In assenza dell’identificativo richiesto il pulsante
  della visura è disabilitato.
- Nella lista documenti, priorità ed etichetta esplicite prevalgono. In loro
  assenza il frontend cerca i valori della categoria, poi del tipo salvato e
  infine di «Altro da classificare». La riga consente di aprire l’anteprima
  con clic, Invio o spazio. Un documento NAS senza ID resta visibile, ma il
  comando Preview segnala l’identificativo mancante. Analisi del contenuto
  e rimozione richiedono un ID. La rimozione richiede anche modalità modifica
  e conferma con password.
- L’anteprima mostra PDF, immagini, DOCX, fogli di calcolo e testo. Per i fogli
  presenta al massimo tre schede e 25 righe per scheda. Negli altri formati
  offre il download. Appena ricevuto il file, il download è disponibile anche
  durante la conversione e in caso di errore del convertitore.

---

## 7. Flusso import NAS — Dettaglio

```
1. Operatore seleziona lettera (es. "O") nel wizard frontend
2. Backend si connette al NAS via SMB/SSH
3. Lista le sottocartelle di ARCHIVIO/O/
4. Per ogni cartella:
   a. Esegue parser_service.parse_folder_name(folder_name)
   b. Determina SubjectType (PERSON / COMPANY / UNKNOWN)
   c. Estrae campi disponibili (CF, P.IVA, nome, cognome, ragione sociale)
   d. Lista i file presenti nella cartella (e sottocartelle)
   e. Per ogni file: classify_service.classify(filename) → DocType
5. Restituisce preview JSON con risultati attesi, errori, warning
6. Operatore conferma → commit:
   a. Crea/aggiorna record in ana_subjects
   b. Crea record in ana_persons o ana_companies
   c. Crea record in ana_documents (StorageType=NAS_LINK, nas_path=percorso SMB)
   d. Registra ImportJob completato con log
```

---

## 8. Classificazione automatica documenti — Pattern

```python
PATTERNS = {
    "INGIUNZIONE":      [r"(?i)ingiunzione", r"(?i)^ing_", r"(?i)_Ing_"],
    "NOTIFICA":         [r"(?i)relata", r"(?i)notifica"],
    "ESTRATTO_DEBITO":  [r"(?i)estratto.?debito", r"(?i)estrattoDebito"],
    "PRATICA_INTERNA":  [r"(?i)^PE_", r"(?i)prot"],
    "VISURA":           [r"(?i)visura"],
    "CORRISPONDENZA":   [r"(?i)lettera", r"(?i)comunicaz"],
    "CONTRATTO":        [r"(?i)contratto", r"(?i)convenzione"],
}
# Fallback: ALTRO
```

---

## 9. Integrazione con altri moduli GAIA

| Modulo | Integrazione |
|--------|-------------|
| GAIA Catasto | Collegamento `ana_subjects.id` ↔ `catasto_visure_requests` tramite codice fiscale/P.IVA — ricerca incrociata nella scheda soggetto; interrogazione storico remoto Involture tramite endpoint `elaborazioni/capacitas` basati su `IDXANA` e `history_id` |
| GAIA Accessi | Correlazione opzionale `ana_subjects.codice_fiscale` ↔ utente NAS per audit accessi |
| GAIA Inventario | Nessuna integrazione diretta nel MVP |
| GAIA Rete | Nessuna integrazione diretta nel MVP |

Infrastruttura piattaforma:

- `application_users`: nuovo flag `module_anagrafica`
- bootstrap sezioni: nuove key `anagrafica.*`
- frontend globale: aggiunta voce modulo in home, platform sidebar e module sidebar
- tipi API condivisi: aggiornamento DTO utente correnti

---

## 10. Non obiettivi MVP

- OCR automatico del contenuto testuale dei PDF
- Firma digitale o validazione firma nei documenti
- Workflow approvazione pratiche
- Notifiche email automatiche per scadenze
- Portale self-service per soggetti esterni
- Scrittura / modifica di file sul NAS
- Sincronizzazione automatica continua con il NAS (l'import è on-demand)
- Deduplicazione automatica soggetti senza supervisione operatore

Restano consentiti:

- scrittura nel database condiviso GAIA
- upload di documenti nello storage locale GAIA, se previsto dal caso d'uso

---

## 11. Priorità di sviluppo

1. Modello dati e migration Alembic
2. Parser nome cartella NAS + classificazione documenti
3. Connettore NAS con preferenza di riuso della configurazione SSH già presente; SMB solo se necessario e ben integrato
4. API import: preview e commit
5. API CRUD soggetti + documenti
6. Frontend: lista soggetti e ricerca
7. Frontend: scheda soggetto con documenti
8. Frontend: wizard import NAS
9. Integrazione piattaforma GAIA: flag modulo, sezioni, sidebar, DTO utente
10. Frontend: dashboard con statistiche
11. Full-text search PostgreSQL
12. Export CSV/XLSX
13. Integrazione lettura correlazione GAIA Catasto

## Recapiti elettronici tipizzati — novembre 2026

Il registro `ana_electronic_contacts` distingue PEC, email e recapiti non
classificati per lo stesso soggetto canonico, con stato, fonte, versione e
audit. Communications riusa il resolver Utenze per elenco, filtri e fingerprint;
la migrazione non classifica automaticamente i dati legacy. Contratto,
concorrenza e limiti operativi in
[Classificazione recapiti](../../../docs/communications/CONTACT_CLASSIFICATION_2026-11-04.md)
e [rilascio verificato](../../../docs/communications/CONTACT_RELEASE_2026-11-05.md).
