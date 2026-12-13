SELECT DISTINCT TOP 100 r.kint AS rapporto
FROM UserhrCBO.rapp_lavoro_ris r
JOIN UserhrCBO.rapp_contratti rc ON r.kint = rc.kpar
JOIN UserhrCBO.contratti c ON c.kint = rc.karr
WHERE r.kint > {ultimo} AND r.tipodip_ris = 'N' AND c.codice = '3'
  AND r.dini < '{fine}' AND (r.dend IS NULL OR r.dend >= '{inizio}')
  AND rc.dini < '{fine}' AND (rc.dend IS NULL OR rc.dend >= '{inizio}')
  AND (r.dend IS NULL OR rc.dini <= r.dend)
  AND (rc.dend IS NULL OR rc.dend >= r.dini)
ORDER BY r.kint
