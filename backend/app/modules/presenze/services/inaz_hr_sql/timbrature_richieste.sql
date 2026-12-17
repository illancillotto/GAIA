SELECT TOP 100 t.kint AS id_riga, t.krapp_lavoro_ris AS rapporto, t.data AS giorno,
       t.orario AS ora, t.verso AS verso, t.tipotimbric AS tipo
FROM UserhrCBO.wwpr_rapp_timbric t
JOIN UserhrCBO.wf_instances w ON w.kint = t.krichiesta
WHERE t.kint > {ultimo}
  AND t.data >= '{inizio}' AND t.data < '{fine}'
  AND ((t.tipotimbric = 'INS' AND w.chiusurastato IN ('ACC', 'RIC'))
    OR (t.tipotimbric = 'CANC' AND w.chiusurastato = 'ACC'))
ORDER BY t.kint
