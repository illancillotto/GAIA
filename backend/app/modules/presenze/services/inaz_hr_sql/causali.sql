SELECT TOP 100 c.kint AS id_causale, c.codice AS codice, c.descr AS descrizione,
       c.codinaz AS codice_inaz
FROM UserhrCBO.pr_causali c
WHERE c.kint > {ultimo}
ORDER BY c.kint
