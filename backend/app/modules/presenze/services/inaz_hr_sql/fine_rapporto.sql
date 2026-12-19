SELECT TOP 100 r.kint AS rapporto, r.codice_azienda AS azienda, r.codice_dipendente AS matricola,
       r.dend AS fine_rapporto
FROM UserhrCBO.rapp_lavoro_ris r
WHERE r.kint > {ultimo} AND r.dini < '{fine}'
  AND (r.dend IS NULL OR r.dend >= '{inizio}')
ORDER BY r.kint
