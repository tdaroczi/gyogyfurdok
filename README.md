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

A fiókos naplóval együtt Node.js 22.12 vagy újabb verzió szükséges.

```bash
npm ci
npm run dev:diary
```

Nyisd meg a http://127.0.0.1:8083/ címet. A helyi próba a Netlify Blobs fájlalapú emulátorát használja és indításkor új tesztmappát kap. Ugyanaz a helyi tároló újra megnyitható a `DIARY_TEST_DIR` megadásával. A szerveroldali fiók- és naplótesztek az `npm test` paranccsal futnak.

Csak a térkép statikus ellenőrzéséhez továbbra is használható az alábbi parancs.

```bash
npm run serve
```

Majd böngészőben:

```text
http://localhost:8000
```

## Netlify

A térkép statikus oldal, a személyes naplót Netlify Function és Netlify Blobs szolgálja ki. A nyilvános fájlok a `dist` könyvtárba kerülnek. A közzétett és az előnézeti naplók külön tárolóba írnak. A saját fiókhoz a létrehozáskor megjelenő belépőkódot meg kell őrizni.

A bükfürdői vízösszetétel és napijegyár hivatalos forrása és az ellenőrzések dátuma a `js/bath-details.js` fájlban és a fürdő adatlapján található.
