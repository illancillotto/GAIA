SELECT TOP 100 t.kint AS id_riga, t.kpadre AS rapporto, t.data AS giorno, t.orario AS minuto,
       t.verso AS verso, t.versoassegnato AS verso_assegnato, t.tipotimbratura AS tipo
FROM UserhrCBO.pr_rapp_timbrature t
WHERE t.kint > {ultimo}
  AND t.data >= '{inizio}' AND t.data < '{fine}'
ORDER BY t.kint
