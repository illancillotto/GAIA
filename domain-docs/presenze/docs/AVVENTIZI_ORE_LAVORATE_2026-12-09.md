# Avventizi pagati a ora: avviso arancione INAZ — 9 dicembre 2026

Gli avventizi sono pagati per le ore lavorate. Sopra le 3 ore, i minuti che
mancano rispetto all'orario previsto non cambiano la paga e non devono
bloccare la giornata. GAIA applica la stessa regola di GATE (branch
`feat/presenze-avventizi-avviso-inaz` nei due repository).

## Quando la giornata è accettata

Tutte le condizioni devono valere:

- periodo contrattuale `avventizio` sulla data;
- giorno non speciale, senza causali o minuti giustificati, salvo permessi
  orari (`P. ORD`, `PERMBO`, `EXFEST_HH`) tutti approvati e con fascia oraria;
- unica diagnostica INAZ `OREM`, oppure INAZ regolare con GAIA bloccante;
- timbrature complete, per più di 180 minuti;
- minuti riconosciuti da GAIA oltre 180 e al massimo 60 in meno del lavoro
  timbrato, contato fino all'orario previsto;
- stato GAIA `ok`, oppure `blocking` con minuti mancanti.

Restano segnalate le timbrature incomplete, le altre anomalie INAZ, le
richieste non approvate, i cambi timbratura e le giornate fino a 3 ore.

## Cosa cambia

- La risposta delle Giornaliere aggiunge `avventizio_hours_label`
  («Personale avventizio · ore lavorate H:MM su H:MM») e
  `avventizio_inaz_anomaly`. Minuti, `operational_status` e payload verso
  GATE restano invariati.
- Il frontend mostra queste giornate come quadrate, nelle Giornaliere e
  nell'Export. Se INAZ le marca anomale, la cella è arancione e il dettaglio
  mostra «Su INAZ la giornata è in anomalia».
- I casi da rivedere della dashboard non le includono più.

Caso di riferimento: 7 novembre 2026, timbrature 06:50–11:27 e Banca Ore
autorizzata 11:30–13:30.

Implementazione: `backend/app/modules/presenze/services/avventizio_hours_notice.py`,
`frontend/src/lib/presenze-avventizio-hours.ts`,
`frontend/src/app/presenze/giornaliere/gaia-day-status.tsx`.
