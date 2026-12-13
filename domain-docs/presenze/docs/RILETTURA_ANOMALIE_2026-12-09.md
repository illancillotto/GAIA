# Rilettura INAZ delle sole anomalie (9/12/2026)

Rileggere da INAZ un mese intero per circa 200 persone richiede ore. A mese chiuso
cambia solo ciò che è ancora sbagliato, quindi la rilettura può limitarsi a chi ha
giornate rosse (`blocking`) o gialle (`in_analysis`).

## Sincronizzazione automatica

- Nel mese corrente le sincronizzazioni delle 06, 12 e 18 rileggono tutti, come prima.
- Dal giorno 1 al 10 il mese precedente viene riletto solo per le persone con
  anomalie in quel mese. I job sono a shard (`target_scope=month_anomalies_shard`,
  `trigger=auto`) e saltano chi è già in coda per lo stesso periodo.
- Se l'elenco delle anomalie non si può calcolare, il mese precedente viene riletto
  per tutti, come prima.

## Comando dalla console GATE

Il pulsante "Rileggi anomalie" delle giornaliere invia la pending action
`sync_month_anomalies` con `target_id` e `payload.month` uguali al mese (`AAAA-MM`).

- GATE la accetta da super admin e HR e, dal 10/12/2026, dai console admin per
  le proprie squadre. Senza `payload.employee_codes` GAIA la applica solo se
  l'autore (`gaia_user_id`) vede tutto il personale.
- Le squadre di un console admin sono quelle create in GATE, che GAIA non vede:
  GATE manda in `payload.employee_codes` le matricole del suo perimetro nel mese
  e GAIA rilegge solo chi, fra loro, ha anomalie. In questo caso basta un autore
  abilitato al modulo Presenze; un elenco vuoto non mette in coda nulla.
- GAIA mette in coda i job a shard con priorità 0 (`trigger=gate_month_anomalies`)
  e risponde `ack` con `month`, `people` e `jobs`. Con nessuna persona da rileggere
  l'`ack` ha `people=0` e `jobs=0`.
- Le giornaliere aggiornate arrivano a GATE con la pubblicazione successiva, che
  copre il mese corrente e il precedente.

Le persone con anomalie sono quelle che GATE riceve con stato `blocking` o
`in_analysis` (`build_presenze_giornaliere_push_payload`). Codice:
`backend/app/modules/presenze/services/anomaly_reread.py`.
