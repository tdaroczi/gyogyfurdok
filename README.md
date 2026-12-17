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

## A fürdőadatok rendszeres ellenőrzése

A térkép az importált katalógust azonosító alapján egészíti ki. Az árak és a nyitvatartás forrása a `data/operations.json`, a bemutatóké a `data/profiles.json`. A `data/reviews.json` a névvel és helyszínnel azonosított Mangrove-értékelések összesítése. A `data/review-links.json` közvetlenül a magyar vendégoldalakhoz vezet.

```bash
npm run check:operations
npm run check:reviews
npm test
npm run build
```

A lekérdezésekhez élő internet, Python 3.9 vagy újabb és Node.js szükséges. A szöveges PDF-ek olvasásához a Poppler `pdftotext` eszközét használjuk. Az árakat és a nyitvatartást hetente, a vendégforrásokat havonta ellenőrzi a projekthez tartozó két Codex-ütemezés. Az eredményeket a fejlesztői előnézeten lehet ellenőrizni.

Az üzemeltetői szabályok a `scripts/check-operations-sources*.json` fájlokban vannak. Változáskor a jegytípust, az időszakot és az érintett fürdőrészt együtt kell a forrásban azonosítani. Képben közölt árlistánál az ellenőrzés a fürdő oldalán található hivatkozást és a már elolvasott fájl tartalmát is vizsgálja. A megváltozott vagy elérhetetlen forrásnál a korábban alátámasztott adat dátummal és figyelmeztetéssel marad olvasható. A bizonytalan órarendből a térkép nem számít nyitva/zárva jelzést. Az árrendezés a külsős felnőtt normál napijegye alapján működik. Több ársávnál a kézzel azonosított normál vagy hétköznapi tarifa számít. Az adatlap az eltérő díjakat is feltünteti.

A Mangrove-összesítés mutatja a bejegyzések számát, a legújabb bejegyzés dátumát, az eredeti forrást és a szerzői hivatkozásokat. Legalább három azonosított pontozás szükséges az összegzéshez. A magyar vendégportálok beszámolóit a saját oldalukon lehet elolvasni. A havi próba külön jelzi a korlátozott automatikus hozzáférést és az elköltözött vendégoldalt.

A már meghirdetett díjakat és ünnepi nyitvatartásokat a forrásszabály `periods` listája tárolja. Minden időszakhoz saját kezdőnap, forrás és ellenőrzési feltételek tartoznak. Az adatlap előre megmutatja a bejelentést, a lista és az árrendezés a budapesti naptár szerinti kezdőnaptól alkalmazza. A külön menetrend vagy díj ellenőrzési hibája az érintett időszakon is látszik.
