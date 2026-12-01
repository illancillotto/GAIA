SELECT TOP 100 r.kint AS rapporto, r.codice_azienda AS azienda, r.codice_dipendente AS matricola,
       COUNT(rq.kpar) AS periodi_qualifica,
       COUNT(q.codice) AS qualifiche_risolte,
       MIN(q.codice) AS qualifica_min, MAX(q.codice) AS qualifica_max
FROM UserhrCBO.rapp_lavoro_ris r
LEFT JOIN UserhrCBO.rapp_qualifica rq ON rq.kpar = r.kint
  AND rq.dini < '{fine}' AND (rq.dend IS NULL OR rq.dend >= '{inizio}')
  AND (r.dend IS NULL OR rq.dini <= r.dend)
  AND (rq.dend IS NULL OR rq.dend >= r.dini)
LEFT JOIN UserhrCBO.qual q ON q.kint = rq.karr
WHERE r.kint > {ultimo} AND r.dini < '{fine}'
  AND (r.dend IS NULL OR r.dend >= '{inizio}')
GROUP BY r.kint, r.codice_azienda, r.codice_dipendente
ORDER BY r.kint
