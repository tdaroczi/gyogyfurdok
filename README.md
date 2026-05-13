# Gyógyfürdők térkép

Magyarországi gyógyfürdők térképes, szűrhető adatbázisa.

## Adatfrissítés

Az elsődleges forrásfájl:

```bash
data/furdok_kesz.csv
```

A publikált alkalmazás által használt strukturált adat:

```bash
data/baths.json
```

Új CSV betöltése után futtasd:

```bash
npm run import:baths
```

Ez újragenerálja:

```bash
data/baths.json
data/import-report.json
```

## Helyi kipróbálás

```bash
npm run serve
```

Majd böngészőben:

```text
http://localhost:8000
```

## Netlify

Az oldal statikus appként működik. Netlify deploy akkor indul, amikor a GitHubra commit és push kerül.
