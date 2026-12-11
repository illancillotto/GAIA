# Architettura

> Nota repository
> Il modulo Accessi vive dentro il backend monolite modulare GAIA. Nuovo codice backend Accessi va nel namespace `app/modules/accessi/`.
> Il path fisico del backend condiviso e `backend/`.

## 1. Panoramica

### Gestione delegata utenti GAIA: CED

Il ruolo applicativo `ced` accede a `/gaia/users` senza richiedere il modulo
`accessi`. Non eredita i privilegi di Admin o Super Admin: gestisce soltanto
account con ruolo `viewer`, `reviewer`, `hr_manager` o `operator`, mai il proprio
account o account CED/amministrativi. Admin e Super Admin possono assegnare CED;
solo Super Admin puo assegnare `super_admin`, anche attraverso un aggiornamento.

CED puo creare/modificare account standard, inviare inviti, cambiare il loro
stato e assegnare i moduli `inventario`, `dotazioni`, `gis`, `catasto`, `utenze`,
`operazioni`, `riordino`, `ruolo`, `presenze` e `organigramma`. L'elenco e esplicito:
moduli futuri restano esclusi. Le abilitazioni gia presenti a NAS (`accessi`) e
Rete (`rete`) devono restare invariate. CED non accede direttamente a NAS o Rete,
anche in presenza di flag residui sul suo account.

Gli override di sezione, le credenziali QGIS Desktop e l'eliminazione definitiva
restano alle policy amministrative esistenti. Il catalogo e i permessi risolti
sono consultabili; l'elenco API utenti resta consultabile, mentre l'interfaccia
CED presenta solo gli account standard. La policy condivisa backend vive in
`app/modules/accessi/user_management_policy.py`; copre create, update, inviti
e PATCH moduli. Le API NAS e Network negano esplicitamente l'accesso a CED.
I permessi di sezione CED usano il livello base viewer, senza ereditare HR/admin.

Il campo persistito `application_users.role` e una stringa: l'introduzione di
CED non richiede una migrazione o la creazione automatica di account.

Il commit CED non introduce il modulo Dotazioni, le sue colonne o le sue
route: la voce nella whitelist descrive la delega quando il modulo e
disponibile. L'integrazione Dotazioni e un ciclo separato, non un prerequisito
per gestire gli altri moduli standard.

L'architettura adotta una separazione netta tra frontend, backend API, database relazionale e reverse proxy. Il design e pensato per un contesto enterprise interno con esposizione controllata su rete privata o VPN.

## 2. Componenti

### 2.1 Frontend

- Next.js App Router
- interfaccia operator-friendly
- consumo API backend tramite URL configurabile

### 2.2 Backend

- FastAPI come layer API
- moduli predisposti per auth, sync NAS, review, reporting
- SQLAlchemy per accesso dati
- Alembic per versionamento schema

### 2.3 Database

- PostgreSQL come persistenza principale
- volumi dedicati per durabilita dei dati

### 2.4 Reverse Proxy

- Nginx come punto di ingresso
- instradamento `/api/` verso backend
- traffico web verso frontend

## 3. Moduli Backend Predisposti

- `app/api`: router e endpoint
- `app/core`: config, logging, database
- `app/models`: modelli ORM
- `app/schemas`: DTO e payload API
- `app/services`: logica applicativa
- `app/repositories`: accesso ai dati
- `app/jobs`: processi asincroni e sync schedulati

## 4. Flusso Principale

1. il frontend richiama Nginx
2. Nginx instrada il traffico UI al frontend e le API al backend
3. il backend usa PostgreSQL per snapshot, review e metadati NAS
4. il backend puo interrogare il NAS via SSH per costruire payload di sync persistenti
5. i job backend possono riusare la live sync con retry controllato e target scriptabile
6. ogni sync puo essere tracciata in audit trail persistente con esito, tentativi e snapshot associato

## 5. Decisioni Architetturali Iniziali

- bootstrap leggero per ridurre boilerplate non necessario
- documentazione in `domain-docs/accessi/docs/` come fonte primaria
- composizione container-first per facilitare ambienti coerenti
- health endpoint dedicato per monitoraggio base

## Cruscotto operatori e Dotazioni — 2026-10-02

`/gaia/users/operatori-cruscotto` consuma Dotazioni tramite `OperatorAssets`.
La scheda usa solo `detail.operator.gaia_user_id` per le custodie e non
interpreta device di rete assegnati come beni fisicamente in consegna.
Mapping assente ed errori Dotazioni restano locali; dominio e permessi sono
nel modulo canonico. Contratto e verifiche in
`domain-docs/dotazioni/docs/CRUSCOTTO_VALIDATION.md`.

## 6. Evoluzioni Previste

- autenticazione JWT e RBAC
- permission engine con snapshot versionati
- export strutturati
- osservabilita applicativa e metriche
- scheduling e retry della live sync via SSH

## Collegamenti fra Utenti GAIA e Cruscotto operatori — 2026-12-11

Le due pagine restano separate: `/gaia/users` gestisce gli account applicativi,
`/gaia/users/operatori-cruscotto` (etichetta "Cruscotto operatori (Dati
WhiteCompany)") consulta gli operatori WhiteCompany.

- `/gaia/users?userId=<id>` apre la scheda dell'utente, se gestibile da chi naviga.
- `/gaia/users/operatori-cruscotto?operatorId=<uuid>` apre la scheda dell'operatore.
- Il legame usa solo `wc_operator.gaia_user_id`, gia esposto come
  `gate_mobile_console.operator_id`; parametri sconosciuti sono ignorati.
- Il link verso il cruscotto e visibile solo ad `admin` e `super_admin`.

I link sono in `operator-links.tsx` e nella scheda operatore; gli elementi comuni
(ricerca, viste rapide, schede, apertura da URL) in `directory-ui.tsx`.

### Pagina Utenti GAIA (2026-12-11)

`/gaia/users` e un elenco a tutta larghezza con ricerca, filtri per ruolo e
modulo e viste rapide con conteggio (tutti, attivi, inattivi, online ora, attivi
mai entrati). Creazione e modifica si aprono in un pannello laterale.

- **Nuovo utente**: si sceglie tra email di attivazione e password impostata
  dall'amministratore. Non si puo creare un account senza nessuna delle due:
  il backend lo lascerebbe inattivo e senza credenziali note. Se l'email non
  parte, l'utente resta creato e la scheda si apre per reinviarla.
- **Scheda utente**: Profilo, Moduli e permessi, Attivita, Collegamenti. Un solo
  pulsante salva profilo, moduli e permessi di sezione: prima gli override
  (`/admin/users/{id}/permissions`), poi l'utente. Le due chiamate non sono
  atomiche: se la seconda fallisce, i permessi sono gia salvati.
- La chiusura con modifiche in sospeso chiede conferma.
- Le schede restano montate: la password QGIS e mostrata una sola volta e non
  deve andare persa cambiando scheda.

Stato e caricamento sono in `use-users-directory.ts` e `use-user-editor.ts`;
modello, filtri e payload in `user-model.ts`. API e autorizzazioni invariate.

### Pagina Cruscotto operatori (2026-12-11)

Stessa struttura di Utenti GAIA: elenco con ricerca, filtri per ruolo e
collegamento, viste rapide con conteggio (tutti, attivi, disabilitati, da
verificare) e scheda laterale in sola lettura con Riepilogo, Giornaliere, Mezzi,
Dotazioni e Rete. Senza `operatorId` nell'URL non si apre nessuna scheda e non
si carica alcun dettaglio.

"Da verificare" riguarda solo operatori attivi ed elenca: utente GAIA mancante o
inattivo, giornaliere non collegate, navigazione bloccata. L'assenza di
dispositivi di rete o di carta carburante non e un'anomalia: si legge nella
colonna Collegamenti. Un operatore disabilitato si riconosce dallo stato.

I collegamenti usano solo l'identita canonica GAIA. Modello e filtri in
`operatori-cruscotto/operator-model.ts`, caricamento in `use-operators.ts`.
API e autorizzazioni invariate.
