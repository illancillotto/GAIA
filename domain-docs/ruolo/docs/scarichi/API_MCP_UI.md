# API, MCP e interfaccia

Prefisso `/ruolo/scarichi`. Importi e superfici sono testo decimale.
Errori: 404 non trovato, 409 stato non compatibile, 403 permesso mancante.

| Permesso | Ruolo minimo | Operazioni |
| --- | --- | --- |
| `ruolo.scarichi.view` | viewer | Letture e download |
| `ruolo.scarichi.manage` | reviewer | Annualità, copia, indici, superfici, contribuenti, importazione, importi già richiesti, calcolo, simulazione, bozze |
| `ruolo.scarichi.approve` | admin | Importo e atti, verifica, autorizzazione, approvazione, rollback, definitivo, protocollo, annullamento |

| Metodo e percorso | Uso |
| --- | --- |
| `GET, POST /years` | Elenco e creazione |
| `GET, PATCH /years/{year}` | Dettaglio; importo, atti, testi (`notice_text` per i Comuni, `notice_text_ente`, `notice_text_privato`, `payment_text`), chiusura, `scope` (`all` o `private`) |
| `PUT /years/{year}/clearance` | Autorizza o revoca l'emissione |
| `POST /years/{year}/copy`, `/verify`, `/simulate` | Copia selettiva, verifica, simulazione |
| `PUT /years/{year}/indexes`, `/payers/{cf}` | Indici e contribuenti |
| `PUT /years/{year}/classification` | `category` (`comune`, `ente`, `privato`) per più contribuenti, con motivo (approve); vale anche negli altri anni aperti dove il contribuente non è classificato o aveva la stessa classe |
| `GET, POST /years/{year}/areas`, `PUT …/areas/{id}` | Superfici |
| `GET /years/{year}/audit` | Storico |
| `POST /years/{year}/imports` | Caricamento in anteprima (massimo 20 MB) |
| `GET /imports/{id}`, `/anomalies.csv`; `POST …/confirm`, `/rollback` | Importazione |
| `POST /runs` | Calcolo di più anni, errori isolati |
| `GET /runs/{id}`, `/export.csv`, `/payers/{cf}`, `/compare/{altro}?threshold=` | Consultazione e confronto |
| `POST /runs/{id}/approve` | Approvazione |
| `GET /matrix`, `/subjects/{uuid}` | Posizioni pluriennali |
| `GET /requested/template.xlsx` | Modello degli importi già richiesti |
| `POST /requested/preview` | Anteprima del file senza scritture (massimo 20 MB) |
| `POST /requested/confirm` | Stesso file più `sha256` dell'anteprima; registra tutto o niente |
| `GET, POST /notices`, `POST /notices/archive`, `GET …/{id}/pdf` | Avvisi e ZIP dei soli PDF (`scarichi_<CF>_<nome>_<anni>_<stato>_<numero>.pdf`, nome in ASCII al massimo di 40 caratteri). L'elenco porta per ogni avviso `review`: classe, recapiti, indirizzo stampato e `checks` (`code`, `level` high/medium/info, `label`, `message`), calcolati in sola lettura da `checks.py` |
| `POST /notices/refresh-drafts` | Ridisegna tutte le bozze con grafica e testi attuali; risponde `refreshed`. I definitivi non cambiano |
| `POST /wizard/texts` | Procedura guidata: salva i tre testi dell'avviso e il testo del pagamento su tutti gli anni `years` (motivo fisso nel registro) e ridisegna le bozze; risponde `years` e `refreshed`. Permesso di approvazione |
| `POST /wizard/preview` | PDF di un contribuente reale della classe `category` con il testo non ancora salvato (`notice_text`, `payment_text`); non salva nulla |
| `POST /notices/plan` | Anteprima delle bozze per gli anni scelti (`years`, `layout`): per contribuente i soli anni dovuti, stato `new`/`existing`/`conflict` e anni esclusi; non crea nulla |
| `POST /notices/{id}/finalize`, `/cancel`; `PUT …/protocol` | Ciclo dell'avviso |
| `GET /notices/{id}/documents.zip`, `POST /notices/documents.zip` | ZIP dell'avviso con i suoi allegati, o di più avvisi con una cartella ciascuno: vedi [INVII.md](INVII.md#api) |
| Allegati, destinatari, intestazione, PEC, PEC aggiuntive, Poste | Vedi [INVII.md](INVII.md#api), [Intestazione della bozza](INVII.md#intestazione-della-bozza-eredi-coobbligati-nuovo-intestatario) e [PEC aggiuntive](INVII.md#pec-aggiuntive) |
| Copie per destinatario dei definitivi (`/notices/{id}/modifica`) | Vedi [Copie per destinatario](INVII.md#copie-per-destinatario-degli-avvisi-definitivi); UI `notice-recipient-copy.tsx` e `notice-copy-row.tsx`, componenti condivisi con i solleciti in `components/ruolo/notice-recipient/` |

## Annualità a soli privati

Con `scope = private` la simulazione restituisce `charged` (quanto si richiede) e
`unclassified` (contribuenti senza classificazione). Il calcolo risponde 409 finché
qualcuno non è classificato, e salva solo i privati; `inputs.uncharged` e
`uncharged` nel dettaglio del riparto riportano la quota dei pubblici (Comuni ed enti). L'impronta dei
dati include la classificazione: cambiarla rende il riparto da ricalcolare.

Simulazione, dettaglio dell'anno (`payer_rows`) e dettaglio del riparto riportano la
`category` di ogni contribuente (`null` se da classificare). `private` resta allineato
(`true` solo per `privato`).

## Importi già richiesti

Ogni riga dell'anteprima ha un esito: `valid`, `equal`, `conflict` o `rejected`,
con numero di riga e motivo. La conferma blocca gli anni in ordine crescente,
ripete i controlli e risponde 409 se trova scarti, conflitti o un file diverso.
Scrive un evento di storico per ogni contribuente modificato. Il file non viene
conservato e non crea anni o contribuenti.

## MCP

`list_drainage_years` e `get_drainage_position` leggono le API con i permessi
dell'utente. Nessuno strumento scrive, approva o genera avvisi.

## Interfaccia

- **Pratiche** (vista iniziale, `practices.tsx`): elenchi *Da inviare*, *Inviate* e, se servono,
  *Annullate e sostituite*. Posto, passo successivo ed esito di ogni avviso li decide `practice.ts`
  da `GET /notices` e `GET /dispatch`; il server resta l'unico a permettere o rifiutare un comando.
- **Prepara nuovi avvisi** (`wizard.tsx`): tre passaggi (anni, testo, controlla e conferma). È
  l'unico punto dell'interfaccia che modifica i testi e crea le bozze.
- **Riparto e dati** (`data-management.tsx`):
  - **Riparto**: un riquadro per anno dal 2021 al 2026 con cifra,
    anteprima immediata, calcolo e approvazione; dettaglio dei soggetti e classificazione
    Comune, ente o privato. Vedi [GUIDA_OPERATIVA.md](GUIDA_OPERATIVA.md#dashboard-del-riparto).
  - **Annualità** (solo con `ruolo.scarichi.approve`; filtro di interfaccia, i permessi
    delle API non cambiano): riepilogo con avvisi inviati e da inviare, calcolo multiplo,
    dettaglio con dati e atti, importazione, superfici, contribuenti, indici, riparti, storico e
    **Invii** (allegati e destinatari, con le PEC aggiuntive: aggiunta e ritiro con motivo);
  - **Posizioni pluriennali** (solo con `ruolo.scarichi.approve`): contribuenti per anni in
    consultazione e caricamento degli importi già richiesti.
- **Comunicazione** (`/ruolo/scarichi/comunicazioni/{id}`): verifica, approvazione
  e accodamento della singola PEC o email.
