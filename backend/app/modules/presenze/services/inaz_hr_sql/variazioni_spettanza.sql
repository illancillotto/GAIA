SELECT TOP 100 v.kint AS id_riga, v.kpadre AS rapporto, v.kistituti AS istituto,
       CONVERT(char(8), v.dini, 112) AS inizio, v.segno AS segno, v.qtahh AS minuti, v.qtagg AS giorni
FROM UserhrCBO.ev_rapp_varspett v
WHERE v.kint > {ultimo}
  AND v.dini < '{fine}'
ORDER BY v.kint
