SELECT TOP 100 e.kint AS id_evento, e.kpadre AS rapporto, e.kevento AS id_tipo_evento,
       ev.codice AS codice, ev.descr AS descrizione, e.stato_evento AS stato,
       e.data_inizio AS inizio, e.data_fine AS fine,
       e.fascia_dalle AS dalle, e.fascia_alle AS alle, w.chiusurastato AS approvazione
FROM UserhrCBO.ev_rapp_eventi e
JOIN UserhrCBO.ev_eventi ev ON ev.kint = e.kevento
LEFT JOIN UserhrCBO.wf_instances w ON w.kint = e.krichiesta
WHERE e.kint > {ultimo}
  AND e.data_inizio < '{fine}' AND e.data_fine >= '{inizio}'
ORDER BY e.kint
