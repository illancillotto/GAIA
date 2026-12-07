# GAIA MCPs

## Riepiloghi di produzione

Il connettore OAuth puo usare `GAIA_MCP_CONNECTOR_SOURCE=production-summaries`
per pubblicare riepiloghi aggregati, con le autorizzazioni GAIA rivalidate a
ogni richiesta. Il valore predefinito `synthetic` mantiene il catalogo di
collaudo. Il cambio di sorgente richiede un nuovo consenso OAuth. I grant e
l'audit del modo produzione vengono salvati nella sottodirectory
`production-summaries` dei rispettivi volumi.

| Tool | Permesso | Risultato |
| --- | --- | --- |
| `get_utenze_summary` | `utenze.read` | Conteggio dei soggetti registrati in Utenze, per stato |
| `get_catasto_summary` | `catasto.read` | Particelle correnti non soppresse, superficie registrata e distretti attivi |
| `get_ruolo_summary` | `ruolo.read` | Annualita esplicita, somma degli importi importati, copertura e stati del Registro Avvisi |

Le query operano in una transazione PostgreSQL in sola lettura e l'audit
conserva solo metadati. I risultati contengono numeri aggregati, senza
nominativi, identificativi individuali, documenti o righe di dettaglio.
Il riepilogo Ruolo distingue l'importo importato dal saldo e indica quanti
avvisi non hanno un perfezionamento rappresentato nel Registro Avvisi. Il
conteggio dei soggetti considera solo i collegamenti anagrafici esistenti.
Una copertura incompleta del registro non dimostra una mancata notifica.

Per il rilascio, pubblicare la pagina di consenso aggiornata e attivare il
modo produzione sul connettore CED. Il nome e l'URL del server Desktop
restano gli stessi. Dopo il cambio, rinnovare il login OAuth e verificare
`tools/list` e `get_ruolo_summary` per un'annualita nota. Per ripristinare il
catalogo di collaudo, rimuovere l'override di sorgente.

**Stato operativo corrente:** `CURRENT_STATUS_2026-10-06.md`.
Release separata avviata solo su loopback con OAuth disattivato, immagine
dedicata aggiornata e dati sintetici: `LAN_ISOLATED_RELEASE_2026-10-06.md`.
Server `192.168.1.110` / `gaia.lan`; certificato server firmato, verificato
e copiato sul CED, ma HTTPS/gateway non attivati. Il checkout server contiene
hotfix da preservare; client OAuth e collaudo tool calling restano pendenti.
Le chiusure e riverifiche datate sotto sono evidenze storiche, non rilascio.

Installer della nuova CA GAIA e download nella pagina di login:
`CLIENT_CA_INSTALLERS.md`. EXE Windows amd64/ARM64 e guida Linux/macOS
generati localmente; asset pubblici da includere nella prossima build
frontend. Nessun deploy o trust reale installato automaticamente.

Gateway HTTP/HTTPS corrente: `HTTP_HTTPS_GATEWAY.md`. Override Compose TLS
opzionale, redirect HTTP `308` delle route MCP all'origin HTTPS canonico,
suite persistente `make test-mcp-gateway`. Nessuna attivazione o prova client
cloud effettuata; OAuth conserva i propri URL HTTPS e i client preregistrati.
Verifica finale e limiti dei gate globali:
`GATEWAY_FINAL_VALIDATION_2026-10-05.md`.

Chiusura locale del 2026-10-03: `FINAL_CLOSURE_2026-10-03.md`. Suite MCP/coverage e build
pulita anche nel checkout passate; ratchet globale e rilascio Claude restano
pendenti. Il connettore e ancora disattivato, nessun deploy.

Riverifica locale del 2026-10-03: `RECHECK_2026-10-03.md`. Suite MCP completa al 100%,
build isolata, browser preview, proxy HTTPS di test e gpt-reserve live sintetico
verificati. Il limite build in-place e risolto nella chiusura sopra; connettore
disattivato, nessun deploy o prova Claude live. Audit precedente e matrice:
`CONNECTOR_FINAL_REVIEW_2026-10-03.md`.

## Runtime v1 implementato

Docs e Data MCP sono implementati nel package Wiki, con server stdio/HTTP,
autorizzazione GAIA, corpus congelato, replica sintetica e integrazione agente.
Avvio, contratti, limiti, audit e verifiche: `RUNTIME_AND_VALIDATION.md`.
Test completi: `make test-mcp`; valutazione offline: `make mcp-evaluate`.
Audit finale, matrice funzionalita/test e stato dei gate:
`FINAL_DEVELOPMENT_REVIEW.md`.
Inventario dei freeze tesi e del worktree Wiki mainline, componenti ancora
separati e cinque modifiche pendenti: `CHECKOUT_INVENTORY_2026-10-01.md`.

Recupero selettivo implementato: harness riproducibile Static RAG vs MCP,
scoring strutturato e preview sintetica `/wiki/mcp`, senza modificare i freeze.
Piano/progress/matrice test: `SYNTHETIC_RECOVERY_PLAN.md`.
Evidenze finali e limiti: `SYNTHETIC_RECOVERY_REPORT.md`.
Verifiche successive al commit, pilot ampliato e browser con provider reale:
`POST_COMMIT_VALIDATION_2026-10-01.md`. I report precedenti restano storici;
il gate globale corrente non e verde.
Piano offline: `make mcp-comparison-plan`; prova esterna esplicita:
`make mcp-comparison-live` (solo database sintetico verificato).

Dal 2026-10-01 il gateway `/wiki/mcp/*` usa `gpt-reserve` tramite codex-lb
esclusivamente sulla replica sintetica Data. Docs e escluso lato server dal
catalogo, dai token e dalle invocazioni dell'agente esterno; il server Docs
separato e la chat Wiki legacy restano disponibili. Nessun documento reale
deve essere inviato al modello esterno.

Questa directory raccoglie la documentazione tecnica dei Model Context Protocol (MCP) utilizzati dalla nuova architettura agentica di **GAIA Wiki**.

## Obiettivo

GAIA Wiki ospita l'agente principale della tesi. L'agente costruisce dinamicamente il contesto selezionando fonti eterogenee e invocando strumenti distinti.

Gli MCP non devono diventare agenti autonomi né decidere il routing globale. Devono esporre capability deterministiche, controllabili e misurabili.

## MCP previsti

### `data/` — GAIA Data MCP

Accesso read-only ai dati strutturati.

Perimetro core della tesi:
- Catasto
- Utenze
- Ruolo

Il dominio Operazioni viene analizzato come estensione opzionale e non deve entrare automaticamente nella replica sintetica.

### `docs/` — GAIA Docs MCP

Accesso alla documentazione interna di GAIA tramite un corpus controllato ricavato principalmente da:
- `docs/`
- `domain-docs/`

Il corpus sperimentale non deve coincidere con l'intero indice della Wiki esistente.

## Separazione delle responsabilità

Il diagramma seguente descrive il disegno sperimentale delle fonti. Nel runtime
esterno attuale e abilitato soltanto il ramo Data; Docs richiede un client
interno separato. NAS e Trasparenza non sono tool dell'agente MCP v1.

```text
Utente
  |
  v
GAIA Wiki UI
  |
  v
Agente principale della tesi
  |
  +--> GAIA Docs MCP ------> documentazione interna GAIA
  |
  +--> GAIA Data MCP ------> replica sintetica Catasto/Utenze/Ruolo
  |
  +--> NAS tool/MCP --------> archivio Synology
  |
  +--> Trasparenza tool ----> HyperSIC / Amministrazione Trasparente
```

L'agente principale decide quale fonte interrogare, in quale ordine, con quale budget, se iterare e come assemblare il contesto finale.

## Regole comuni

1. Nessun MCP deve eseguire routing globale fra fonti.
2. Nessun MCP deve chiamare autonomamente un LLM per decidere quale altra fonte usare.
3. Gli output devono includere provenance.
4. Tutti i tool devono avere limiti di output.
5. Tutte le invocazioni devono essere osservabili e misurabili.
6. Il Data MCP è read-only.
7. I dati reali dei consorziati non devono essere usati nei test cloud.
8. La replica sintetica deve essere riproducibile tramite seed.
9. Il corpus Docs usato negli esperimenti deve essere congelato e versionato.
10. Le modifiche che cambiano il comportamento sperimentale devono essere tracciate.
Stato sviluppo live 2026-10-07: `LIVE_READS_2026-10-07.md` descrive il
catalogo stdio separato con 17 letture GAIA autorizzate, opt-in, audit e
limiti. Nessun deploy o invio di dati reali a client esterni. NAS,
Trasparenza e batch con side effect restano esclusi.
Verifica finale del ciclo live: `FINAL_VALIDATION_2026-10-07.md` e
`PROGRESS.md`. Matrice capability/comportamenti/test, gate realmente
eseguiti, residui e distinzione dal rilascio operativo. Stato globale FAIL:
lint legacy e ratchet nelle modifiche concorrenti non MCP.
