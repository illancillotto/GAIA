SELECT TOP 100 s.kint AS id_riga, g.kpadre AS rapporto, g.data AS giorno,
       s.anomaliagiornata AS codice, s.dalle AS dalle, s.alle AS alle,
       a.nascondiss AS nascosta_self_service
FROM UserhrCBO.pr_rapp_giornortp_stato s
JOIN UserhrCBO.pr_rapp_giornortp g ON g.kint = s.kpadre
LEFT JOIN UserhrCBO.pr_anomaliegiornata a ON a.anomaliegiornata = s.anomaliagiornata
WHERE s.kint > {ultimo}
  AND g.data >= '{inizio}' AND g.data < '{fine}'
ORDER BY s.kint
