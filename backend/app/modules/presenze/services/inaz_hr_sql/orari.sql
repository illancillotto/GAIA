SELECT TOP 100 o.kint AS id_orario, o.codice AS codice, o.descr AS descrizione
FROM UserhrCBO.pr_orari o
WHERE o.kint > {ultimo}
ORDER BY o.kint
