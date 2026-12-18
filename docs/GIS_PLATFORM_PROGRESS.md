# GAIA GIS Platform Progress

> Ultimo aggiornamento: 2026-08-27.
> Branch corrente: `main`.

## Stato Sintetico

La fondazione backend della piattaforma GIS e completata. Le milestone M1, M2,
M3, M4, M5, M6, M7, M8, M9, M10, M11, M12, M13, M14, M15, M16, M17, M18,
M19 e M20 sono implementate con:

Lo stato milestone non equivale ancora a validazione con utenti finali. La
verifica runtime del 2026-08-26 rileva `8` layer attivi, `0` annotazioni, `0`
change request, `0` import, `16` export e `32` voci audit. Catalogo, viewer,
amministrazione, strumenti e scheduler sono operativi; restano da validare i
workflow guidati con utenti non tecnici e dati Rete ufficiali.

Nel deploy locale PostGIS, Martin, QGIS Server read-only e NAS SFTP sono
disponibili. Lo scheduler export e attivo in un runner singleton dedicato. La
tabella `network.rete_condotte` esiste con geometria `MULTILINESTRING` SRID
`4326`, vincoli e indici, ma non contiene ancora dati ufficiali.

- commit `5405713 feat(gis): add governed catalog operations`;
- commit `a6edcb1 feat(gis): complete layer permission governance`;
- modulo `backend/app/modules/gis`;
- migration `20260713_0900_gis_platform_governance`;
- router `/gis`;
- bootstrap catalogo Catasto read-only;
- filtri catalogo backend;
- patch metadata admin-only;
- activate/deactivate layer con audit;
- pagina frontend read-only `/gis/catalogo`;
- revoke permission;
- validazione ruoli principal;
- policy user-over-role;
- audit `permission.granted`, `permission.updated`, `permission.revoked`;
- pannello permessi admin in `/gis/catalogo`;
- lifecycle annotazioni `open`, `in_review`, `closed`, `rejected`;
- filtri annotazioni per `status` e `feature_id`;
- update annotazioni e transizioni `in-review`, `close`, `reject`;
- audit `annotation.created`, `annotation.updated`, `annotation.in_review`,
  `annotation.closed`, `annotation.rejected`;
- pannello annotazioni in `/gis/catalogo`;
- stati change request `submitted`, `needs_changes`, `approved`, `rejected`,
  `applied`;
- payload change request formalizzati per attribute, geometry, create e delete;
- update/resubmit draft, request-changes, approve, reject, apply no-op Catasto
  e apply reale su layer non Catasto con opt-in controlled edit;
- validator pluggable per layer, dominio o workspace;
- audit `change_request.submitted`, `change_request.updated`,
  `change_request.needs_changes`, `change_request.approved`,
  `change_request.rejected`, `change_request.applied`;
- pannello change request in `/gis/catalogo`;
- export shapefile ZIP reale con manifest JSON e checksum SHA-256;
- publish atomico su path NAS/local;
- stati export `completed` e `failed`;
- audit `export.requested`, `export.completed`, `export.failed`;
- governance QGIS Desktop con endpoint admin-only `/gis/qgis/governance`;
- policy SQL per schema `gis_qgis`, ruoli DB read-only/edit controllato e view
  pubblicabili;
- runbook operativo `docs/GIS_QGIS_DESKTOP_RUNBOOK.md`;
- decision record OGC `docs/GIS_OGC_DECISION_RECORD.md`;
- scelta M7: nessun runtime OGC default, POC QGIS Server read-only se serve
  pubblicazione standard;
- integrazione M8 del dominio Riordino nel catalogo centrale tramite registry
  read-only `riordino_gis_links`;
- guard export shapefile per limitare la generazione ZIP ai soli layer PostGIS
  geometrici;
- dashboard M9 `GET /gis/catalog/dashboard` con metriche catalogo e health
  issue deterministiche;
- pannello `Health catalogo GIS` in `/gis/catalogo`;
- scheduler M10 opt-in per export shapefile NAS;
- retention M10 sui soli export `trigger=scheduled`;
- `latest_exports` nel dashboard e nella UI catalogo;
- integrazione frontend post-M10 del modulo `GIS Platform` nella home e nel
  module switcher/sidebar come modulo autonomo `gis`;
- refinement visuale home del 2026-07-29: la card `GIS Platform` usa una
  gradient verde ad alto contrasto e la headline hero `GAIA` riprende il verde
  base `#123826` per coerenza cromatica con il modulo GIS;
- flag nativo M11 `application_users.module_gis`, esposto da API auth/admin,
  gestibile dalla pagina `Utenti GAIA` e backfillato dalla migration per gli
  utenti gia abilitati al modulo Catasto;
- UX guidata M12 del catalogo `/gis/catalogo`, con spiegazione di layer,
  workspace, source ufficiale, permesso effettivo, import shapefile e apertura
  QGIS Desktop in progetto unico;
- workflow shapefile M12 documentato come percorso guidato: ZIP con `.shp`,
  `.shx`, `.dbf`, `.prj`, validazione, staging PostGIS, anteprima, scelta
  workspace/dominio e pubblicazione governata;
- percorso QGIS Desktop M12 documentato come progetto `.qgz` unico con layer
  visibili, connessione PostGIS governata, stili/gruppi e pacchetto offline solo
  quando il PC non raggiunge il database;
- backend import shapefile M13 con tabella `gis_shapefile_imports`, upload ZIP
  admin-only, validazione componenti `.shp/.shx/.dbf/.prj`, SRID esplicito o
  inferito da autorita EPSG nel `.prj`, encoding automatico `.cpg`/`utf-8`,
  feature count, geometry type, bbox, schema campi, checksum SHA-256, staging
  table non distruttiva e audit;
- endpoint M13 `POST /gis/imports/shapefile`, `GET /gis/imports/{import_id}`,
  `POST /gis/imports/{import_id}/validate` e
  `POST /gis/imports/{import_id}/reject`;
- UI M13 su `/gis/catalogo` collegata agli endpoint import per upload ZIP,
  validazione staging, visualizzazione report sintetico e reject cleanup;
- publish M14 di import shapefile validati verso il catalogo GIS come layer
  staging read-only `source_type=postgis_staging`, con `published_layer_id`,
  `published_at`, permesso viewer read-only, audit e blocco di conflitti su
  workspace/nome target;
- guard M14 che impedisce a import rigettati o non validati di essere pubblicati
  e impedisce il reject dopo publish;
- UI M14 su `/gis/catalogo` con azione `Pubblica nel catalogo`, refresh del
  catalogo e indicazione del layer creato;
- metadata M14 di sicurezza per i layer importati:
  `qgis.mode=not_published`, `qgis.editable=false`, `tiles.published=false` ed
  `export.shapefile=false`;
- preview M15 dello staging import con endpoint read-only
  `GET /gis/imports/{import_id}/preview`, paginazione `limit/offset`, attributi
  DBF, geometria GeoJSON testuale, SRID, feature sequence, bbox e schema campi;
- UI M15 su `/gis/catalogo` con azione `Vedi anteprima staging`, modal
  `Anteprima staging`, campione attributi/geometria e gestione errori dedicata;
- refinement UX import shapefile su `/gis/catalogo`: selezione ZIP con proposta
  automatica di workspace, dominio, nome/titolo layer e target ufficiale quando
  il nome file corrisponde a un layer PostGIS, SRID automatico da `.prj` se
  contiene EPSG, encoding vuoto come autodetect `.cpg`/`utf-8`, preview staging
  caricata automaticamente e aperta in modal dopo la validazione;
- download M16 del progetto QGIS unico con endpoint `GET /gis/qgis/project`,
  archivio `.qgz` contenente `gaia-gis-platform.qgs`, `manifest.json` e
  `README_QGIS.txt`;
- filtro M16 sui soli layer attivi, visibili, PostGIS, geometrici e non marcati
  `qgis.mode=not_published`, con esclusione di staging import e registry
  applicativi;
- UI M16 su `/gis/catalogo` con CTA reale `Scarica progetto QGIS`, stato
  download, errore governato e spiegazione del servizio PostGIS `gaia_gis`;
- change request M17 da import shapefile verso layer ufficiali con endpoint
  `POST /gis/imports/{import_id}/change-requests`, batch `limit/offset`,
  deduplica `import_id` + `feature_seq`, skip feature senza geometria e audit;
- UI M17 su `/gis/catalogo` con pannello `Impatta un layer ufficiale?`,
  selezione layer PostGIS editabile, batch/offset, motivazione e riepilogo
  richieste create/gia presenti/saltate;
- onboarding M18 del dominio geometrico non Catasto `rete`/`network` con layer
  `rete_condotte`, metadata QGIS `controlled_edit`, permesso viewer read-only e
  permesso operator editor;
- POC OGC M19 read-only con endpoint `GET /gis/ogc/poc`, elenco layer visibili
  pubblicabili come WMS/WFS read-only, WFS-T disabilitato, snippet QGIS
  Server/proxy e pannello UI `POC OGC read-only`;
- test e coverage 100% sul perimetro GIS backend e sui runtime frontend del
  catalogo, permessi, annotazioni, change request, export, QGIS governance e
  dashboard health/scheduling, navigazione home/sidebar, UX catalogo M12 e
  import shapefile M13/M14/M15, progetto QGIS M16, change request da import
  M17, onboarding Rete M18, POC OGC M19 e apply controlled edit M20.

Restano fuori dal commit GIS e non sono parte del perimetro:

- `domain-docs/presenze/docs/PRESENZE_VALIDAZIONE_REFERENTI_CAPI_SQUADRA.md`;
- `domain-docs/presenze/docs/PRESENZE_VALIDAZIONE_REFERENTI_CAPI_SQUADRA_BREVE.html`.

## Avanzamento Per Milestone

| Milestone | Stato | Note |
| --- | --- | --- |
| M0 Fondazione Backend | completato | Catalogo, permessi, annotazioni, change request, export metadata, audit e bootstrap Catasto. |
| M1 Catalogo Operativo | completato | Filtri, patch metadata admin-only, toggle active, audit e UI `/gis/catalogo`. |
| M2 Permessi Layer Completi | completato | Revoke/delete, validazione ruoli, precedenza user-over-role, audit e UI admin. |
| M3 Annotazioni Governate | completato | Lifecycle note, filtri, update, transizioni stato, audit e UI `/gis/catalogo`. |
| M4 Change Request Workflow | completato | Stati estesi, update/resubmit, request changes, approve/reject/apply no-op, diff e validator pluggable. |
| M5 Export NAS Reale | completato | ZIP shapefile, manifest, checksum SHA-256, publish atomico, status completed/failed e audit. |
| M6 Governance QGIS Desktop | completato | Endpoint policy SQL, ruoli DB reader/editor, view read-only, runbook QGIS. |
| M7 Decisione OGC | completato | Decision record: no runtime OGC default, POC QGIS Server read-only, GeoServer come opzione multi-dominio. |
| M8 Integrazione Multi-Dominio | completato | Riordino registrato come registry read-only non geometrico, escluso da QGIS/export shapefile. |
| M9 Dashboard Stato Catalogo | completato | Endpoint `/gis/catalog/dashboard` e pannello health in `/gis/catalogo`. |
| M10 Scheduling E Retention Export NAS | completato | Scheduler opt-in, retention scheduled-only e ultimi export nel dashboard. |
| M11 Accesso Modulo GIS Nativo | completato | `module_gis` backend/frontend, migration con backfill Catasto legacy e admin UI. |
| M12 UX Import Shapefile E QGIS Desktop | completato | Catalogo piu guidato, schede import shapefile, progetto QGIS unico e spiegazioni utente. |
| M13 Import Shapefile Governato | completato | Upload ZIP da UI, validazione pyshp, staging table, audit e reject cleanup. |
| M14 Publish Import Validato | completato | Publish admin-only da import validato a layer catalogo staging read-only, audit, idempotenza e refresh UI. |
| M15 Preview Staging Import | completato | Endpoint/UI preview read-only con campione attributi DBF, geometria GeoJSON, SRID e paginazione. |
| M16 Progetto QGIS Unico | completato | Endpoint/UI download `.qgz` filtrato da permessi, PostGIS pubblicabili e policy `qgis.mode`. |
| M17 Change Request Da Import | completato | Endpoint/UI per creare change request `feature_create` da staging import verso layer ufficiali PostGIS. |
| M18 Onboarding Geometrico Non Catasto | completato | Layer `rete_condotte` registrato come PostGIS controlled edit con operator editor e governance QGIS. |
| M19 POC OGC Read-Only | completato | Endpoint/UI piano POC QGIS Server read-only con WMS/WFS senza WFS-T e snippet proxy. |
| M20 Apply Controlled Edit Non Catasto | completato | Change request approvate applicate realmente su layer PostGIS non Catasto con opt-in controlled edit; Catasto resta no-op. |

## Completato

- Creato schema dati GIS:
  - `gis_layers`;
  - `gis_layer_permissions`;
  - `gis_annotations`;
  - `gis_change_requests`;
  - `gis_layer_exports`;
  - `gis_audit_logs`.
- Implementate API MVP:
  - `GET /gis/layers`;
  - `POST /gis/layers`;
  - `GET /gis/layers/{layer_id}`;
  - `GET /gis/workspaces/{workspace}/layers`;
  - `GET/POST /gis/layers/{layer_id}/annotations`;
  - `GET/POST /gis/layers/{layer_id}/permissions`;
  - `POST /gis/layers/{layer_id}/change-requests`;
  - `GET /gis/change-requests`;
  - `POST /gis/change-requests/{change_request_id}/approve`;
  - `POST /gis/layers/{layer_id}/export-shapefile`.
- Implementate API M1:
  - `GET /gis/layers` con filtri `workspace`, `domain_module`, `source_type`, `official_source`, `is_active`;
  - `PATCH /gis/layers/{layer_id}/metadata`;
  - `POST /gis/layers/{layer_id}/activate`;
  - `POST /gis/layers/{layer_id}/deactivate`.
- Implementata UI M1:
  - `/gis/catalogo`;
  - redirect `/gis`;
  - navigazione `GIS Platform` separata da `Catasto / GIS`;
  - card home `GIS Platform` e voce nel module switcher filtrate come modulo
    `gis`, non come Catasto;
  - accesso frontend basato sul modulo nativo `gis`, non piu su Catasto;
  - client frontend `frontend/src/lib/api/gis.ts`.
- Implementata governance accesso M11:
  - colonna `application_users.module_gis`;
  - migration `20260714_1100_add_gis_module_flag` con backfill `module_gis`
    per utenti che avevano gia `module_catasto`;
  - `enabled_modules` include `gis` per utenti abilitati e super admin;
  - API auth/admin e pagina `Utenti GAIA` espongono il toggle `GIS Platform`.
- Implementata UX catalogo M12:
  - hero guidata e schede "come usare questa pagina";
  - glossario operativo per layer, workspace, source ufficiale e permesso
    effettivo;
  - scheda `Import shapefile` con componenti ZIP obbligatori e pipeline
    governata fino a staging PostGIS e pubblicazione catalogo;
  - scheda `QGIS Desktop in un colpo` con progetto `.qgz` unico, connessione
    PostGIS governata e pacchetto offline come eccezione;
  - copy esplicita sui filtri e sulle fact card layer;
  - nessuna simulazione di upload o download QGIS finche gli endpoint dedicati
    non sono implementati.
- Implementato backend import shapefile M13:
  - migration `20260714_1700_gis_shapefile_imports`;
  - modello `GisShapefileImport`;
  - validazione ZIP sicura contro path traversal;
  - requisito di un solo shapefile per ZIP con `.shp`, `.shx`, `.dbf`, `.prj`;
  - lettura pyshp di feature, campi, bbox, geometry type e record;
  - staging table dinamica non distruttiva in SQLite/test o schema
    `gis_staging` su PostgreSQL;
  - endpoint get, validate idempotente e reject con drop staging;
  - audit `shapefile_import.uploaded`, `shapefile_import.validated`,
    `shapefile_import.rejected`;
  - ordinamento dashboard `latest_exports` stabilizzato su `completed_at`.
- Implementata UI import shapefile M13:
  - form `/gis/catalogo` per ZIP, workspace, dominio, nome/titolo layer, SRID,
    fonte ufficiale ed encoding;
  - upload multipart verso `POST /gis/imports/shapefile`;
  - visualizzazione stato `validated/rejected`, feature count, geometry type,
    staging table e checksum;
  - azione `Rigetta import` collegata a cleanup staging.
- Implementato publish import shapefile M14:
  - migration `20260715_0900_gis_shapefile_import_publish`;
  - campi `published_layer_id` e `published_at` su `gis_shapefile_imports`;
  - status import `published`;
  - endpoint `POST /gis/imports/{import_id}/publish`;
  - publish consentito solo ad admin GIS/applicativi e solo per import
    `validated`;
  - idempotenza se l'import e gia `published`;
  - `409` per import rigettati, non validati o target layer gia esistente;
  - creazione layer catalogo `postgis_staging` read-only collegato alla staging
    table, non pubblicabile in QGIS governance e non esportabile come shapefile;
  - permesso default `viewer` read-only;
  - audit `shapefile_import.published` e
    `layer.created_from_shapefile_import`.
- Implementata UI publish shapefile M14:
  - client `publishGisShapefileImport`;
  - pulsante `Pubblica nel catalogo` sugli import validati;
  - refresh catalogo dopo publish;
  - visualizzazione `Layer catalogo creato`;
  - reject nascosto per import `published`.
- Implementata preview staging import M15:
  - endpoint `GET /gis/imports/{import_id}/preview?limit=&offset=`;
  - accesso read-only per admin GIS o uploader autorizzato;
  - `409` per import non validati/rejected o staging table non disponibile;
  - response con `feature_seq`, attributi JSON, geometria GeoJSON, geometry type,
    SRID, bbox, campi, contatori e `has_more`;
  - client frontend `previewGisShapefileImport`;
  - pulsante UI `Vedi anteprima staging`;
  - modal anteprima su `/gis/catalogo` con campione attributi/geometria e reset
    dopo reject.
- Implementato progetto QGIS unico M16:
  - endpoint `GET /gis/qgis/project`;
  - generazione `.qgz` in memoria con `gaia-gis-platform.qgs`,
    `manifest.json` e `README_QGIS.txt`;
  - inclusione dei soli layer attivi, visibili, `source_type=postgis`,
    geometrici e non marcati `qgis.mode=not_published`;
  - esclusione di `postgis_staging`, registry applicativi e layer non
    pubblicabili;
  - datasource QGIS tramite servizio client `gaia_gis`;
  - client frontend `downloadGisQgisProject`;
  - pulsante UI `Scarica progetto QGIS` con stato download, errore governato e
    messaggio quando non esistono layer pubblicabili.
- Implementata change request da import M17:
  - endpoint `POST /gis/imports/{import_id}/change-requests`;
  - request con `target_layer_id`, `limit`, `offset` e `justification`;
  - response con conteggi create/esistenti/saltate e `has_more`;
  - creazione change request `feature_create` con payload `geometry`,
    `properties` e `source_import`;
  - deduplica per `import_id` + `feature_seq`;
  - target limitato a layer ufficiali PostGIS geometrici con `can_edit`;
  - UI `Impatta un layer ufficiale?` in `/gis/catalogo`;
  - nessuna modifica diretta ai layer ufficiali.
- Implementato onboarding geometrico non Catasto M18:
  - workspace `rete`, domain module `network`;
  - layer `rete_condotte` da PostGIS `network.rete_condotte`;
  - metadata `qgis.mode=controlled_edit`, `qgis.editable=true` e
    `qgis.edit_policy=controlled`;
  - metadata export shapefile abilitato come backup versionato;
  - permesso default `viewer` read-only;
  - permesso role `operator` come GIS `editor`;
  - QGIS governance con grant editor su layer non Catasto controllato.
- Implementato POC OGC read-only M19:
  - endpoint `GET /gis/ogc/poc`;
  - response con server raccomandato `qgis_server`, proxy `/gis/ogc/` e policy
    `gaia_auth_or_vpn_required`;
  - layer OGC derivati dai layer visibili e pubblicabili;
  - WMS/WFS read-only e `wfs_transactional=false`;
  - snippet `qgis_server_env`, `reverse_proxy` e `rollout_note`;
  - pannello UI `POC OGC read-only` in `/gis/catalogo`.
- Implementate API M2:
  - `DELETE /gis/layers/{layer_id}/permissions/{permission_id}`;
  - validazione principal `role` contro ruoli applicativi GAIA;
  - policy `user` override su permesso `role`;
  - audit `permission.granted`, `permission.updated`, `permission.revoked`.
- Implementata UI M2:
  - pannello `Gestisci permessi` su `/gis/catalogo` per layer con `can_manage`;
  - grant/update/revoke per principal `role` e `user`;
  - affordance read-only per utenti senza `can_manage`.
- Implementate API M3:
  - `GET /gis/layers/{layer_id}/annotations?status=&feature_id=`;
  - `PATCH /gis/layers/{layer_id}/annotations/{annotation_id}`;
  - `POST /gis/layers/{layer_id}/annotations/{annotation_id}/in-review`;
  - `POST /gis/layers/{layer_id}/annotations/{annotation_id}/close`;
  - `POST /gis/layers/{layer_id}/annotations/{annotation_id}/reject`;
  - audit lifecycle annotazioni.
- Implementata UI M3:
  - pannello `Annotazioni` su `/gis/catalogo` per layer con `can_view`;
  - filtri `status` e `feature_id`;
  - create/update note per layer con `can_annotate`;
  - transizioni `in_review`, `closed`, `rejected` secondo capability layer;
  - gestione read-only quando manca `can_annotate`.
- Implementate API M4:
  - `GET /gis/change-requests?status=&layer_id=`;
  - `POST /gis/layers/{layer_id}/change-requests`;
  - `PATCH /gis/change-requests/{change_request_id}`;
  - `POST /gis/change-requests/{change_request_id}/request-changes`;
  - `POST /gis/change-requests/{change_request_id}/approve`;
  - `POST /gis/change-requests/{change_request_id}/reject`;
  - `POST /gis/change-requests/{change_request_id}/apply`;
  - validazioni payload per `attribute_update`, `geometry_update`,
    `feature_create`, `feature_delete`;
  - apply Catasto no-op auditato.
- Implementata UI M4:
  - pannello `Change request` su `/gis/catalogo` per layer con `can_view`;
  - filtro status e scope layer;
  - form JSON submit/update per `can_edit`;
  - diff payload leggibile;
  - note revisione e azioni approver per `can_approve`;
  - gestione read-only quando manca `can_edit`.
- Implementato M5 export:
  - runner `app.modules.gis.exporter`;
  - generazione ZIP shapefile con `.shp`, `.shx`, `.dbf`, `.cpg` e manifest;
  - manifest con sorgente PostGIS, mapping campi DBF, SRID, geometry type,
    metadata e row count;
  - checksum SHA-256 calcolato dal file pubblicato;
  - publish atomico tramite file temporaneo e replace finale;
  - stati `completed` e `failed` su `gis_layer_exports`;
  - failure reason in `metadata.error`;
  - audit `export.requested`, `export.completed`, `export.failed`.
- Implementata governance QGIS M6:
  - endpoint `GET /gis/qgis/governance` admin-only;
  - generatore SQL `app.modules.gis.qgis_governance`;
  - schema `gis_qgis`;
  - ruoli gruppo NOLOGIN `gaia_gis_qgis_reader`, `gaia_gis_qgis_editor`,
    `gaia_gis_qgis_admin`;
  - view read-only per layer PostGIS attivi;
  - Catasto sempre read-only;
  - grant edit solo per layer non Catasto con opt-in metadata
    `qgis.editable=true` e `qgis.edit_policy=controlled`;
  - runbook `docs/GIS_QGIS_DESKTOP_RUNBOOK.md`.
- Implementata decisione OGC M7:
  - decision record `docs/GIS_OGC_DECISION_RECORD.md`;
  - confronto QGIS Server vs GeoServer;
  - raccomandazione POC QGIS Server read-only se serve WMS/WFS;
  - GeoServer come opzione per governance OGC multi-dominio piu granulare;
  - piano sicurezza/proxy/auth;
  - piano rollout se il POC passa;
  - WFS-T/write OGC esclusi dalla baseline.
- Implementata integrazione multi-dominio M8:
  - bootstrap unico `ensure_gis_platform_catalog`;
  - registry Riordino `riordino_gis_links` registrato in workspace `riordino`;
  - `source_type=domain_registry`, `official_source=riordino`;
  - metadata read-only con `qgis.mode=not_published` e
    `export.shapefile=false`;
  - default role `viewer` read-only idempotente e riparabile;
  - export shapefile bloccato per registry non geometrici;
  - QGIS governance limitata ai soli layer `source_type=postgis`.
- Implementato dashboard stato catalogo M9:
  - endpoint `GET /gis/catalog/dashboard`;
  - metriche totali, attivi/inattivi, workspace, source type, official source;
  - conteggi QGIS publishable ed export shapefile;
  - health status `ok`, `warning`, `critical`;
  - issue deterministiche su permessi, PostGIS, QGIS edit policy e registry;
  - UI `Health catalogo GIS` in `/gis/catalogo`.
- Implementato scheduling/retention export M10:
  - settings `GIS_EXPORT_SCHEDULER_*`, `GIS_EXPORT_RETENTION_COUNT`,
    `GIS_EXPORT_MAX_LAYERS_PER_RUN`;
  - scheduler `gis_shapefile_export_schedule` disabilitato di default;
  - runner `run_scheduled_shapefile_exports`;
  - audit `export.scheduled` e `export.retention_applied`;
  - retention per layer sui soli export scheduled;
  - blocco `latest_exports` in `/gis/catalog/dashboard` e `/gis/catalogo`.
- Registrati layer Catasto PostGIS/Martin nel catalogo centrale:
  - `cat_particelle_current`;
  - `cat_distretti`;
  - `cat_distretti_boundaries`;
  - `cat_delivery_points_current`;
  - `cat_irrigation_canals_current`;
  - `cat_dui_2026_current`.
- Garantita separazione:
  - `/gis` governa catalogo e workflow trasversali;
  - `/catasto/gis` resta console GIS Catasto.
- Graphify aggiornato:
  - `make graphify-backend`;
  - `make graphify-catasto-docs`;
  - `make graphify-frontend`;
  - `make graphify-docs`.

## Verifiche Eseguite

Backend GIS:

```bash
cd backend
.venv/bin/python -m pytest tests/test_gis_platform_api.py tests/test_gis_export_scheduler.py tests/test_bootstrap_admin.py tests/test_main_lifespan_scheduler.py --cov=app.modules.gis --cov=app.main --cov-report=term-missing --cov-fail-under=100 -q
```

Esito:

- `45 passed`;
- coverage `100%`.

Backend config M10:

```bash
cd backend
.venv/bin/python -m pytest tests/test_config.py --cov=app.core.config --cov-report=term-missing --cov-fail-under=100 -q
```

Esito:

- `5 passed`;
- coverage `100%` su `app.core.config`.

Backend M13:

```bash
cd backend
.venv/bin/python -m pytest tests/test_gis_platform_api.py -q
.venv/bin/python -m pytest tests/test_gis_platform_api.py tests/test_gis_export_scheduler.py tests/test_bootstrap_admin.py tests/test_main_lifespan_scheduler.py --cov=app.modules.gis --cov=app.main --cov-report=term-missing --cov-fail-under=100 -q
.venv/bin/python -m pytest tests/test_app_metadata.py tests/test_alembic.py -q
.venv/bin/alembic heads
```

Esito:

- GIS API: `31 passed`;
- coverage backend GIS/main: `48 passed`, `100%`;
- metadata/alembic: `11 passed`;
- head Alembic: `20260714_1700`.

Backend M14:

```bash
cd backend
.venv/bin/python -m pytest tests/test_gis_platform_api.py tests/test_gis_export_scheduler.py tests/test_bootstrap_admin.py tests/test_main_lifespan_scheduler.py --cov=app.modules.gis --cov=app.main --cov-report=term-missing --cov-fail-under=100 -q
.venv/bin/python -m pytest tests/test_app_metadata.py tests/test_alembic.py -q
.venv/bin/alembic heads
```

Esito:

- coverage backend GIS/main: `51 passed`, `100%`;
- metadata/alembic: `11 passed`;
- head Alembic: `20260715_0900`.

Backend M15:

```bash
cd backend
.venv/bin/python -m pytest tests/test_gis_platform_api.py tests/test_gis_export_scheduler.py tests/test_bootstrap_admin.py tests/test_main_lifespan_scheduler.py --cov=app.modules.gis --cov=app.main --cov-report=term-missing --cov-fail-under=100 -q
```

Esito:

- coverage backend GIS/main: `52 passed`, `100%`;
- nessuna nuova migration, head Alembic invariata `20260715_0900`.

Frontend M10:

```bash
cd frontend
npm run test:unit -- --run tests/unit/gis-api-client.test.ts tests/unit/gis-catalog-page.test.tsx
npm run typecheck
VITEST_COVERAGE_INCLUDE=src/lib/api/gis.ts,src/app/gis/catalogo/page.tsx npm run test:coverage -- --run tests/unit/gis-api-client.test.ts tests/unit/gis-catalog-page.test.tsx
```

Esito:

- `23 passed`.
- typecheck pulito;
- coverage frontend runtime GIS modificati: `100%`.

Frontend M12:

```bash
cd frontend
npm run test:unit -- --run tests/unit/gis-catalog-page.test.tsx
npm run typecheck
VITEST_COVERAGE_INCLUDE=src/app/gis/catalogo/page.tsx npm run test:coverage -- --run tests/unit/gis-catalog-page.test.tsx
```

Esito:

- unit mirato: `15 passed`;
- typecheck pulito;
- coverage `100%` su `frontend/src/app/gis/catalogo/page.tsx`.

Frontend M13:

```bash
cd frontend
npm run test:unit -- --run tests/unit/gis-api-client.test.ts tests/unit/gis-catalog-page.test.tsx
npm run typecheck
VITEST_COVERAGE_INCLUDE=src/lib/api/gis.ts,src/app/gis/catalogo/page.tsx npm run test:coverage -- --run tests/unit/gis-api-client.test.ts tests/unit/gis-catalog-page.test.tsx
```

Esito:

- unit mirati: `27 passed`;
- typecheck pulito;
- coverage `100%` su `frontend/src/lib/api/gis.ts` e
  `frontend/src/app/gis/catalogo/page.tsx`.

Frontend M14:

```bash
cd frontend
npm run test:unit -- --run tests/unit/gis-api-client.test.ts tests/unit/gis-catalog-page.test.tsx
npm run typecheck
VITEST_COVERAGE_INCLUDE=src/lib/api/gis.ts,src/app/gis/catalogo/page.tsx npm run test:coverage -- --run tests/unit/gis-api-client.test.ts tests/unit/gis-catalog-page.test.tsx
```

Esito:

- unit mirati: `28 passed`;
- typecheck pulito;
- coverage `100%` su `frontend/src/lib/api/gis.ts` e
  `frontend/src/app/gis/catalogo/page.tsx`.

Frontend M15:

```bash
cd frontend
npm run test:unit -- --run tests/unit/gis-api-client.test.ts tests/unit/gis-catalog-page.test.tsx
npm run typecheck
VITEST_COVERAGE_INCLUDE=src/lib/api/gis.ts,src/app/gis/catalogo/page.tsx npm run test:coverage -- --run tests/unit/gis-api-client.test.ts tests/unit/gis-catalog-page.test.tsx
```

Esito:

- unit mirati: `28 passed`;
- typecheck pulito;
- coverage `100%` su `frontend/src/lib/api/gis.ts` e
  `frontend/src/app/gis/catalogo/page.tsx`.

Graphify M10:

```bash
make graphify-backend
make graphify-frontend
make graphify-docs
```

Esito:

- backend graph aggiornato: `6053` nodi, `14386` edge;
- frontend graph aggiornato: `4170` nodi, `10582` edge;
- domain-docs graph aggiornato: `746` nodi, `1074` edge, `0` file
  riestratti.

Graphify M12:

```bash
make graphify-frontend
make graphify-docs
```

Esito:

- frontend graph aggiornato: `4181` nodi, `10602` edge, `159` communities;
- domain-docs graph aggiornato: `765` nodi, `1103` edge, `60` communities,
  `0` file riestratti.

Graphify M13:

```bash
make graphify-backend
make graphify-docs
```

Esito:

- backend graph aggiornato: `6075` nodi, `14445` edge, `378` communities;
- frontend graph aggiornato: `4191` nodi, `10627` edge, `174` communities;
- domain-docs graph aggiornato: `765` nodi, `1104` edge, `56` communities,
  `0` file riestratti.

Graphify M14:

```bash
make graphify-backend
make graphify-frontend
make graphify-docs
```

- backend graph aggiornato: `6077` nodi, `14454` edge, `392` communities;
- frontend graph aggiornato: `4192` nodi, `10631` edge, `159` communities;
- domain-docs graph aggiornato: `765` nodi, `1104` edge, `63` communities,
  `0` file riestratti.

Graphify M15:

```bash
make graphify-backend
make graphify-frontend
make graphify-docs
```

- backend graph aggiornato: `6081` nodi, `14466` edge, `383` communities;
- frontend graph aggiornato: `4195` nodi, `10639` edge, `173` communities;
- domain-docs graph aggiornato: `765` nodi, `1103` edge, `60` communities,
  `0` file riestratti.

Graphify M8:

```bash
make graphify-backend
make graphify-docs
```

Esito:

- backend graph aggiornato: `6019` nodi, `14305` edge;
- domain-docs graph aggiornato: `734` nodi, `1023` edge, `3` file
  riestratti.

Backend M1:

```bash
cd backend
.venv/bin/python -m pytest tests/test_gis_platform_api.py --cov=app.modules.gis --cov-report=term-missing --cov-fail-under=100 -q
```

Esito:

- `13 passed`;
- coverage `100%` su `app.modules.gis`.

Frontend M1:

```bash
cd frontend
npm run test:unit -- --run tests/unit/gis-api-client.test.ts tests/unit/gis-catalog-page.test.tsx tests/unit/gis-navigation.test.tsx tests/unit/presence-route-meta.test.ts tests/unit/app-shell.test.tsx
npm run typecheck
VITEST_COVERAGE_INCLUDE=src/lib/api/gis.ts,src/app/gis/catalogo/page.tsx npm run test:coverage -- --run tests/unit/gis-api-client.test.ts tests/unit/gis-catalog-page.test.tsx
npm test
```

Esito:

- unit mirati: `5 passed`, `17 passed`;
- typecheck pulito;
- coverage frontend nuovi runtime catalogo: `100%`.
- smoke frontend: `18 passed`.

Backend M2:

```bash
cd backend
.venv/bin/python -m pytest tests/test_gis_platform_api.py --cov=app.modules.gis --cov-report=term-missing --cov-fail-under=100 -q
```

Esito:

- `14 passed`;
- coverage `100%` su `app.modules.gis`.

Frontend M2:

```bash
cd frontend
npm run test:unit -- --run tests/unit/gis-api-client.test.ts tests/unit/gis-catalog-page.test.tsx tests/unit/gis-navigation.test.tsx tests/unit/presence-route-meta.test.ts tests/unit/app-shell.test.tsx
npm run typecheck
VITEST_COVERAGE_INCLUDE=src/lib/api/gis.ts,src/app/gis/catalogo/page.tsx npm run test:coverage -- --run tests/unit/gis-api-client.test.ts tests/unit/gis-catalog-page.test.tsx
```

Esito:

- unit mirati: `5 passed`, `21 passed`;
- typecheck pulito;
- coverage frontend runtime catalogo/permessi: `100%`.
- smoke frontend: `18 passed`;
- lint frontend: exit `0`, con warning pre-esistenti in file non toccati.

Backend M3:

```bash
cd backend
.venv/bin/python -m pytest tests/test_gis_platform_api.py --cov=app.modules.gis --cov-report=term-missing --cov-fail-under=100 -q
```

Esito:

- `15 passed`;
- coverage `100%` su `app.modules.gis`.

Frontend M3:

```bash
cd frontend
npm run test:unit -- --run tests/unit/gis-api-client.test.ts tests/unit/gis-catalog-page.test.tsx
npm run typecheck
VITEST_COVERAGE_INCLUDE=src/lib/api/gis.ts,src/app/gis/catalogo/page.tsx npm run test:coverage -- --run tests/unit/gis-api-client.test.ts tests/unit/gis-catalog-page.test.tsx
```

Esito:

- unit mirati: `18 passed`;
- typecheck pulito;
- coverage frontend runtime catalogo/annotazioni: `100%` statement, branch,
  function e line.

Backend M4:

```bash
cd backend
.venv/bin/python -m pytest tests/test_gis_platform_api.py --cov=app.modules.gis --cov-report=term-missing --cov-fail-under=100 -q
```

Esito:

- `16 passed`;
- coverage `100%` su `app.modules.gis`.

Frontend M4:

```bash
cd frontend
npm run test:unit -- --run tests/unit/gis-api-client.test.ts tests/unit/gis-catalog-page.test.tsx
npm run typecheck
VITEST_COVERAGE_INCLUDE=src/lib/api/gis.ts,src/app/gis/catalogo/page.tsx npm run test:coverage -- --run tests/unit/gis-api-client.test.ts tests/unit/gis-catalog-page.test.tsx
```

Esito:

- unit mirati: `21 passed`;
- typecheck pulito;
- coverage frontend runtime catalogo/change request: `100%` statement, branch,
  function e line.

Backend M5:

```bash
cd backend
.venv/bin/python -m pytest tests/test_gis_platform_api.py --cov=app.modules.gis --cov-report=term-missing --cov-fail-under=100 -q
```

Esito:

- `19 passed`;
- coverage `100%` su `app.modules.gis`, incluso `app.modules.gis.exporter`.

Backend M6:

```bash
cd backend
.venv/bin/python -m pytest tests/test_gis_platform_api.py --cov=app.modules.gis --cov-report=term-missing --cov-fail-under=100 -q
```

Esito:

- `20 passed`;
- coverage `100%` su `app.modules.gis`, incluso
  `app.modules.gis.qgis_governance`.

Regression leggera:

```bash
cd backend
.venv/bin/python -m pytest tests/test_app_metadata.py tests/test_alembic.py -q
.venv/bin/alembic heads
```

Esito:

- `11 passed`;
- head Alembic: `20260713_0900`.

Graphify M6:

```bash
make graphify-backend
make graphify-frontend
make graphify-docs
```

Esito:

- completati.

Docs M7:

```bash
make graphify-docs
```

Esito:

- completato.

Backend M20:

```bash
cd backend
.venv/bin/python -m pytest tests/test_gis_platform_api.py -q
.venv/bin/python -m pytest tests/test_gis_platform_api.py tests/test_gis_export_scheduler.py tests/test_bootstrap_admin.py tests/test_main_lifespan_scheduler.py --cov=app.modules.gis --cov=app.main --cov-report=term-missing --cov-fail-under=100 -q
```

Esito:

- file GIS: `44 passed`;
- coverage backend GIS/main: `61 passed`, `100%`.

Frontend M20:

```bash
cd frontend
npm run test:unit -- tests/unit/gis-catalog-page.test.tsx
npm run typecheck
VITEST_COVERAGE_INCLUDE=src/app/gis/catalogo/page.tsx npm run test:coverage -- --run tests/unit/gis-catalog-page.test.tsx
```

Esito:

- unit catalogo GIS: `25 passed`;
- typecheck pulito;
- coverage catalogo GIS: `100%` statement, branch, function e line.

Regression M20:

```bash
cd backend
.venv/bin/python -m pytest tests/test_app_metadata.py tests/test_alembic.py -q
.venv/bin/alembic heads
```

Esito:

- `11 passed`;
- head Alembic: `20260715_0900`.

Graphify M20:

```bash
make graphify-backend
make graphify-frontend
make graphify-docs
```

Esito:

- backend aggiornato;
- frontend senza cambi topology;
- docs completato su corpus `domain-docs` con cache semantica.

## Semplificazione UX Catalogo 2026-07-15

La pagina `/gis/catalogo` e stata riorganizzata per utenti non tecnici, senza
rimuovere funzionalita:

- hero riscritto in linguaggio piano ("Catalogo delle mappe") con metriche di
  sintesi rinominate;
- guida rapida in quattro card dentro `details` richiudibile;
- ricerca catalogo subito sotto la guida: filtri principali `Workspace`,
  `Dominio`, `Stato` con descrizione inline; `Source` e `Ufficiale` spostati in
  `Filtri tecnici (facoltativi)`;
- schede layer con badge `Permesso effettivo: puoi ...` e metadati tecnici in
  `details` "Dettagli tecnici (per operatori GIS)";
- pannelli per layer rinominati `Note` e `Richieste di modifica`, con frase
  introduttiva sul workflow di approvazione;
- import shapefile e QGIS Desktop raggruppati nella sezione richiudibile
  `Strumenti per utenti esperti`;
- pannello `Health catalogo GIS` spostato in coda con testi semplificati;
- etichette italiane per stati annotazioni, change request e import shapefile;
  i valori enum verso le API restano invariati;
- rimossi il pulsante disabilitato `Permessi read-only` e il link circolare
  `Usa catalogo layer`.

Verifiche:

- suite unit frontend completa: `67 file / 482 test passed`;
- coverage `100%` statement, branch, function e line su
  `frontend/src/app/gis/catalogo/page.tsx`;
- typecheck e ESLint puliti;
- fix collaterale al mock fetch di `wiki-conversations-page.test.tsx` (headers
  mancanti dopo il refactor del client request);
- Graphify aggiornato con `make graphify-frontend` e `make graphify-docs`.

## Catalogo Essenziale 2026-08-25

Prima slice UX completata su `/gis/catalogo`, senza modifiche ad API o workflow:

- ricerca locale immediata per titolo, descrizione, workspace e dominio;
- categorie selezionabili `Tutte`, `Catasto`, `Rete` e `Riordino`;
- conteggio risultati accessibile con `role=status` e `aria-live`;
- filtri di dominio, stato, source e fonte ufficiale raccolti nell'area avanzata;
- CTA primaria verso `/gis/catalogo/{layer_id}` per i layer PostGIS geometrici;
  i registry non geometrici usano `/catasto/gis`, `/network` o `/riordino`;
- avvertenza esplicita per i registry Riordino non geometrici;
- schede layer piu compatte, con azioni operative in evidenza;
- distinzione esplicita fra health del catalogo e disponibilita runtime dei
  servizi GIS.

Verifiche della slice:

- `28` test unit catalogo passati;
- coverage `100%` statement, branch, function e line sui due runtime modificati;
- typecheck e lint mirato puliti;
- quality ratchet `BLOCKED`: `ambiguous_identity` sul simbolo
  `Program<anonymous>` di `page.tsx`, con `61` candidati, impedisce un confronto
  affidabile. Non sono state aggiornate baseline o eccezioni per assorbire il
  problema.

Debito residuo, in ordine:

1. validazione assistita con utenti non tecnici e dati operativi reali;
2. import dei dati ufficiali nel layer `network.rete_condotte`;
3. ripristino del quality ratchet GIS contro una baseline non ambigua;
4. decisione sull'esposizione OGC esterna con autenticazione o vincolo VPN.

## Hardening Runtime GIS 2026-08-25

- `module_gis` e applicato come confine API a tutto il router `/gis`; il test
  dedicato verifica `403 Module access denied` per un utente attivo senza flag;
- migration `20260825_1200` crea `network.rete_condotte`, senza inserire dati
  sintetici nel layer operativo;
- il NAS GIS usa trasporto SFTP atomico sul root verificato
  `/volume1/Settore Catasto/ARCHIVIO/Backups/GAIA/gis`;
- il probe NAS esegue realmente create, write, read e delete di un marker;
- uno smoke Shapefile di `rete_condotte` ha prodotto uno ZIP valido da `910`
  byte con checksum remoto corrispondente e cleanup completato;
- QGIS Server `3.40.10` genera il progetto dal catalogo al deploy e usa il
  ruolo `gaia_gis_qgis_server`, con soli `CONNECT`, `USAGE` e `SELECT` sui
  layer pubblicabili;
- `GetCapabilities` WMS/WFS risponde `200`, pubblica `7` layer e include
  `Condotte irrigue`; una richiesta WFS-T viene respinta con `400` e `No
  capabilities to do WFS changes`;
- lo scheduler export GIS e registrato dal solo container
  `platform-scheduler`, insieme agli altri trigger periodici GAIA; i worker API
  non registrano copie concorrenti del job.

Verifiche della slice runtime:

- `82` test backend GIS passati;
- coverage `100%` sui `1.617` statement runtime verificati;
- ruolo QGIS: `SELECT=true`, `INSERT/UPDATE/DELETE=false` su
  `network.rete_condotte`;
- PostGIS, Martin, QGIS Server e NAS riportano stato runtime `ok`;
- Alembic riallineato su un solo head merge `20260825_1300`.

## Workspace Operativi E Runtime Health 2026-08-25

La terza slice separa le responsabilita prima concentrate nel catalogo:

- `/gis/catalogo` per ricerca, schede, note e change request;
- `/gis/catalogo/{layer_id}` per il viewer MapLibre/Martin e il dettaglio
  contestuale della mappa;
- `/gis/strumenti` per import shapefile guidati, coda persistente, anteprima,
  publish/reject, progetto QGIS e piano OGC;
- `/gis/amministrazione` («Chi vede le mappe»: elenco persone e spunte); dal
  2026-12-17 le impostazioni avanzate di `/gis/strumenti` servono per creazione layer, metadata, lifecycle, export,
  permessi, governance QGIS e consultazione audit;
- `GET /gis/imports`, `GET /gis/exports`, `GET /gis/audit` e
  `GET /gis/runtime-health` per continuita operativa e monitoraggio reale.

Il runtime health verifica PostGIS, Martin, QGIS Server e NAS, espone lo stato
dello scheduler export e la freschezza disponibile. Non sostituisce il health
catalogo, che resta dedicato a configurazione, metadati e permessi.

Verifiche deploy e audit:

- build Next.js di produzione e typecheck passati;
- test mirati passati: `6/6` dettaglio, `14/14` catalogo e `7/7` viewer, con
  coverage `100%` sui runtime modificati;
- container backend, frontend e nginx healthy;
- audit desktop e mobile `390x844` senza overflow orizzontale;
- Lighthouse autenticato desktop e mobile finale: `100` nella categoria
  accessibilita e nessun audit accessibilita fallito. Sul viewport mobile
  `390x844` non risultano target GIS visibili sotto `44px`.

## Navigazione Dettaglio Mappa 2026-09-04

La route `/gis/catalogo/{layer_id}` espone ora un pulsante secondario persistente
`Torna al catalogo` sopra il viewer. Il comando punta direttamente a
`/gis/catalogo`, resta disponibile negli stati di caricamento ed errore e
sostituisce i precedenti link testuali contestuali, meno riconoscibili come
azione di ritorno.

Verifiche:

- suite unit GIS Platform: `15/15` file e `112/112` test passati; il test
  mirato del dettaglio copre `6/6` scenari;
- coverage del runtime `layer-detail-workspace.tsx`: `37/37` statement,
  `38/38` branch, `15/15` funzioni e `33/33` linee (`100%`);
- typecheck ed ESLint mirato passati;
- quality ratchet contro `origin/main`: nessun finding e nessuna nuova
  violation; baseline invariata;
- grafi aggiornati con `make graphify-frontend` e
  `make graphify-platform-docs`.

## Workflow Guidati E Conferme 2026-08-25

Seconda slice UX implementata su `/gis/catalogo`:

- nuovo endpoint `GET /gis/layers/{layer_id}/features` con ricerca e
  paginazione, disponibile solo ad annotatori/editor e solo per layer PostGIS;
- attributi completi riservati agli editor, geometria GeoJSON e label
  configurabili tramite metadata `feature_selector.label_fields`;
- wizard note in tre passaggi: elemento, descrizione, riepilogo e conferma;
- wizard richieste di modifica per attributi, geometrie, creazione ed
  eliminazione, senza Feature ID o JSON manuali;
- conferma esplicita con riepilogo conseguenze per revoca permessi, publish e
  reject import e apply delle change request;
- feedback persistente nella sessione con `role=status` e `aria-live`, errori
  principali con `role=alert`;
- dialog condivisa responsive con focus iniziale sicuro, focus trap, chiusura
  tramite Escape e ripristino del focus al comando di origine;
- modale preview import migrata sulla dialog accessibile condivisa.

Verifiche:

- `61` test frontend GIS passati;
- coverage frontend `100%` statement, branch, function e line sui sei runtime
  GIS modificati;
- suite backend GIS passata con coverage `100%` su router, schemi e servizi;
- typecheck ed ESLint mirato frontend puliti;
- quality ratchet contro `main` senza baseline aggiornata: il confronto si
  arresta con `ambiguous_fingerprint` sul simbolo scanner
  `Program<anonymous>` del nuovo componente JSX. Non sono state aggiunte
  eccezioni e la baseline non e stata rigenerata per assorbire l'ambiguita.

## Chiusura Audit E Resilienza Export 2026-08-26

L'audit autenticato finale e stato eseguito riutilizzando un dispositivo admin
gia registrato, senza disattivare sessioni esistenti. Il limite admin resta a
`7` dispositivi attivi e un ottavo identificativo viene respinto con `403`; il
limite dedicato ai `super_admin` e `20` dispositivi attivi.

- smoke API `200` per layer, dashboard, import, export, audit e runtime health;
- audit Playwright su `1440x1000` e `390x844` per catalogo, dettaglio viewer,
  strumenti e amministrazione: nessun overflow orizzontale, errore console,
  page error o richiesta GIS fallita;
- ricerca catalogo verificata da `8` a `1` risultato, categoria `Rete` e CTA
  verso un layer PostGIS realmente leggibile;
- target mobile GIS portati a un minimo di `44px` anche su viewport strette,
  inclusi controlli MapLibre e link di attribuzione;
- Lighthouse autenticato accessibilita `100/100` sia mobile sia desktop;
- build Next.js produzione, typecheck e `109/109` test frontend GIS passati;
- coverage frontend completa sull'albero `src/app/gis` e sul client API:
  `1.330/1.330` statement, `953/953` branch, `460/460` funzioni e
  `1.216/1.216` linee, tutte al `100%`.

La pipeline export e stata rinforzata dopo aver osservato il primo ciclo reale:

- cursore PostgreSQL streaming con batch da `1.000` righe e parallelismo
  disabilitato soltanto nella transazione di estrazione;
- `/dev/shm` del container PostGIS portato da `64MB` a `2GB`;
- publish SFTP atomico con due retry limitati agli errori del connettore NAS;
- troncamento DBF calcolato sui `254` byte UTF-8, senza tagliare sequenze
  multibyte e senza warning pyshp ripetitivi;
- runtime health NAS in `warning` quando l'ultimo ciclo pianificato contiene
  export falliti, anche se il probe corrente di lettura/scrittura passa;
- export reale del layer particelle completato con `283.469` record, checksum e
  publish SFTP in `52s`;
- ciclo scheduler finale completato su `7/7` layer, `0` falliti; PostGIS,
  Martin, QGIS Server e NAS riportano `ok`, scheduler attivo.

Verifiche backend: suite GIS `87` test passati, `2.489/2.489` statement e
coverage `100%`; autenticazione `26/26` test e `203/203` statement al `100%`,
incluso il limite admin a sette dispositivi; quality tooling `39/39`;
`git diff --check` e compose config passati. Graphify backend aggiornato a
`7.452` nodi, `18.246` archi e `422` community; il grafo frontend non presenta
variazioni topologiche. Graphify `docs/` aggiornato a `1.177` nodi,
`2.630` archi e `91` community. Nel perimetro export/health le violation scendono da
`8` a `4` e
`export_layer_to_shapefile_zip` passa da cyclomatic/cognitive/LOC
`12/16/51` a `7/7/48`. Baseline ed eccezioni restano invariate.

## Quality Hotspot GIS-H8 2026-08-27

Refactoring behavior-preserving di `GisToolsWorkspace` su `/gis/strumenti`.
Nessuna modifica a route, payload `@/lib/api/gis`, autenticazione o UI percepita.

- `tools-workspace.tsx` resta il composer pubblico `GisToolsWorkspace({ token })`;
- helper puri in `tools-workspace-helpers.ts` per nome tecnico, SRID, payload
  upload e ciclo paginato delle change request;
- hook `useGisToolsWorkspace` per catalogo, upload, preview, publish/reject;
- pannelli presentazionali per hero, form ZIP, anteprima e azioni.

Metrica obiettivo: cyclomatic `60 -> 2`, cognitive `72 -> 1`, LOC `226 -> 17`.
Le tre violation error-level del callable sono rimosse. Residuo: warning LOC
`68` sull'hook, sotto la soglia error `80`.

Verifiche 2026-08-27:

- `12` test mirati e `15` file GIS con `111` test passati;
- coverage `100%` sui quattro runtime (`170/170` statement, `102/102` branch,
  `60/60` funzioni, `154/154` linee);
- typecheck e lint mirato frontend puliti;
- quality ratchet contro `main`: `findings: []`; baseline ed eccezioni invariate;
- Graphify frontend `5.359` nodi / `13.271` archi; platform docs `1.198` nodi /
  `2.669` archi.
- smoke e2e Playwright `tests/e2e/gis-strumenti.spec.ts` `1 passed`: upload ZIP,
  SRID, preview, publish/reject con conferma, paginazione change request e
  piano OGC. Login mockato (`module_gis`) per evitare il tetto dispositivi.

### Ordine strumenti tecnici 2026-09-04

Nel composer `/gis/strumenti`, `GisQgisTools` e stato spostato subito sotto
l'hero e prima di feedback, upload, import e centro attivita. Contenuti,
permessi, stato e chiamate API restano invariati.

Verifiche: `12/12` test mirati passati; coverage di `tools-workspace.tsx` al
`100%` (`5/5` statement, `2/2` branch, `1/1` funzioni, `5/5` linee); typecheck
ed ESLint mirato passati. Il test verifica esplicitamente che il blocco QGIS
preceda il titolo `1. Carica una nuova fonte`.

## Blocco Dati Ufficiali Rete Condotte 2026-08-31

Stato: `BLOCKED_SOURCE_MISSING`. Nessun caricamento e stato eseguito.

La fonte ufficiale del tracciato non e disponibile nel checkout ne nei
filesystem accessibili allo stack locale. La ricerca ha verificato:

- nessun `.shp`, `.shx`, `.dbf`, `.prj`, `.cpg`, `.gpkg`, `.qgs` o `.qgz`
  relativo alle condotte in repository, `docs/`, `domain-docs/` o `reports/`;
- nessun asset condotte sotto `/data` nel container backend; il mount
  `/volume1` non e presente sul filesystem locale perche il NAS GIS e
  configurato via SFTP;
- il solo progetto `/srv/qgis/gaia-gis-platform.qgs` e un artefatto generato:
  referenzia `network.rete_condotte`, ma non contiene il dato sorgente;
- `network.rete_condotte` esiste nel PostGIS locale ma contiene `0` righe;
  catalogo e target dichiarano `MULTILINESTRING`, SRID `4326`;
- lo ZIP da `910` byte citato nello smoke del 2026-08-25 e un export del layer
  vuoto, non evidenza di un tracciato ufficiale importabile.

Non sono quindi dimostrabili nome e percorso del file ufficiale, proprietario
del dato, data/revisione, checksum, schema attributi e SRID della sorgente. Lo
SRID `4326` della tabella target non autorizza a presumere che il file sorgente
sia nello stesso sistema di riferimento. Non vanno create geometrie, convertiti
layer RAS o caricati dati sintetici per superare il blocco.

Percorso governato scelto, da usare solo dopo la consegna della fonte: import
shapefile GIS Platform, staging M13-M15, change request `feature_create` M17
verso il layer ufficiale `rete_condotte`, approvazione e apply M20. Non viene
introdotto un job di dominio Network alternativo.

Gate obbligatori prima della prima change request:

- evidenza scritta di fonte ufficiale, proprietario, revisione e percorso
  controllato NAS/QGIS, con checksum del pacchetto consegnato;
- `.prj` o metadato autorevole che confermi `EPSG:4326`; nessuna assegnazione o
  trasformazione implicita dello SRID;
- geometrie valide e non vuote, normalizzate come `MULTILINESTRING`;
- mapping revisionato verso `codice`, `descrizione`, `materiale`,
  `diametro_mm`, `stato`, `note`; `codice` non nullo e univoco,
  `diametro_mm >= 0` e geometria non nulla;
- conteggio totale, conteggio scarti/duplicati e bbox campione coerente con il
  comprensorio, approvati prima dell'apply;
- change request approvate e applicate a batch, senza abilitare nuovo
  rollback/versioning applicativo.

Smoke sospesi finche il gate fonte non e chiuso:

- catalogo GIS del layer e conteggio PostGIS non nullo; tile non richieste
  perche M18 dichiara `tiles.published=false`;
- `POST /gis/interroga` su coordinate ufficiali di un tratto atteso, con
  risultato `rete_condotte=ok` e codice coerente;
- progetto QGIS rigenerato con `Condotte irrigue` e verifica visuale del
  campione sul comprensorio.

Il blocco si chiude solo quando il responsabile del dato fornisce il pacchetto
ufficiale e le evidenze sopra elencate. Fino ad allora il comportamento `empty`
dell'interrogazione e corretto e non deve essere mascherato.

## Decisioni Aperte

- Se servono ruoli LOGIN QGIS personali o per postazione.
- Se il layer Rete `rete_condotte` deve aggiungere rollback/versioning
  applicativo oltre agli snapshot audit M20.
- Se il collegamento backend-QGIS Server debba usare stabilmente la rete Docker
  o una VPN CED nei deploy separati. L'accesso client e chiuso da P15 tramite
  proxy autenticato GAIA; l'esposizione diretta resta vietata.

## Rischi

- L'export NAS reale usa SFTP e pubblicazione atomica sul path configurato; lo
  spazio disponibile e la retention devono comunque essere monitorati. Il
  publish ritenta gli errori transitori, mentre il health segnala i fallimenti
  dell'ultimo ciclo finche un ciclo successivo non si chiude senza errori.
- Lo scheduler export GIS resta disabilitato nei file esempio e va attivato in
  ogni ambiente solo dopo lo smoke NAS; sul server locale lo smoke e passato e
  il runner singleton e attivo.
- Le change request Catasto arrivano fino a `applied`, ma l'apply resta no-op
  auditato: non modifica le tabelle ufficiali finche il dominio non abilita una
  policy esplicita. I layer non Catasto con opt-in controlled edit possono
  invece scrivere su PostGIS tramite M20.
- La policy QGIS Desktop genera SQL ma non lo applica automaticamente. Il
  bootstrap QGIS Server gestisce invece soltanto il proprio ruolo LOGIN
  read-only; ruoli editor e account personali restano operazioni controllate.
- I registry non geometrici, come `riordino_gis_links`, sono visibili nel
  catalogo ma non sono pubblicabili come QGIS layer ne esportabili come
  shapefile.
- M14 pubblica nel catalogo solo layer staging read-only: non ufficializza dati
  di dominio, non abilita QGIS governance, non abilita export shapefile e non
  sostituisce le change request per modifiche a layer ufficiali.
- M15 legge la staging table per preview: se lo staging viene rimosso fuori dal
  workflow, l'endpoint risponde `409` e non tenta ricostruzioni implicite.
- M16 genera il progetto QGIS con datasource PostgreSQL esplicito; il server
  configura host/porta/database raggiungibili dai client, che inseriscono le
  credenziali personali dedicate senza `pg_service.conf` locale.
- M17 crea change request `feature_create` da staging import: con M20 l'apply
  puo scrivere solo se il layer ufficiale target e non Catasto e ha opt-in
  controlled edit.
- M18 dispone ora della tabella fisica Rete, ma i dati ufficiali devono ancora
  essere importati e validati; rollback automatico resta un'attivita dominio.
- M19 dispone di un runtime QGIS Server interno read-only. P15 aggiunge il
  proxy autenticato per GetCapabilities, GetMap e GetFeature, filtrato su
  `layer_id`, `can_view` e policy QGIS. WFS-T resta rifiutato con `400`.
- M20 applica modifiche reali su PostGIS opt-in: prima di abilitarlo su nuovi
  layer servono backup, permessi DB coerenti e una procedura di rollback basata
  sugli snapshot audit o su versioning dominio.

## Semplificazione Delle Pagine GIS 2026-12-17

- «Chi vede le mappe» mostra subito tutte le persone attive con il numero di mappe
  visibili (`GET /gis/users/maps`, solo amministratori, nessuna migrazione).
- `/catasto/gis` («Mappa del Catasto»): un solo pannello a voci richiudibili, uguale a
  vista normale e a schermo intero; le voci restano montate, quindi filtri e strati
  territoriali non si perdono chiudendole.
- Catalogo: nelle schede restano titolo, descrizione e pulsanti; permessi, gruppo e
  controlli tecnici sono in sezioni chiuse.
- «Strumenti tecnici»: caricamento, storico e, solo su richiesta, permessi avanzati,
  pubblicazione e piano OGC (prima in `/gis/amministrazione`).

## Prossima Azione Raccomandata

Acquisire dal responsabile del dato il pacchetto ufficiale di
`network.rete_condotte`, inclusi `.prj`, revisione, checksum e mapping attributi.
Solo dopo la chiusura del gate fonte eseguire il percorso M17+M20 e gli smoke
documentati sopra. Per il programma complessita, il prossimo hotspot GIS
consigliato e `GisLayerViewer`, senza avviarlo in questa slice. In parallelo va
gestito separatamente il debito concorrente del quality ratchet globale;
baseline ed eccezioni restano invariate.

## Programma Territorio Esterno

Il programma M21-M25, che estende la piattaforma ai layer cartografici esterni
(RAS SITR, Agenzia delle Entrate), alla interrogazione puntuale multi-sorgente e
alla scheda territoriale della particella, e tracciato separatamente in
`docs/GIS_PLATFORM_TERRITORIO_PROGRESS.md`.

Al 2026-08-27 nessuna delle sue milestone e implementata: lo stato e piano
approvato con analisi delle sorgenti completata. Non impatta M1-M20 ne richiede
migration sullo schema catalogo esistente.
