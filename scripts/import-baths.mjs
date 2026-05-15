import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(new URL("..", import.meta.url).pathname);
const SOURCE_PATH = path.join(ROOT, "data", "furdok_kesz.csv");
const OUTPUT_PATH = path.join(ROOT, "data", "baths.json");
const REPORT_PATH = path.join(ROOT, "data", "import-report.json");

const COUNTY_NAMES = new Map([
    ["Borsod-A.-Z.", "Borsod-Abaúj-Zemplén"],
    ["Budapest I.", "Budapest"],
    ["Budapest II.", "Budapest"],
    ["Budapest IX.", "Budapest"],
    ["Budapest XI.", "Budapest"],
    ["Budapest XIV.", "Budapest"],
    ["Csongrád-Cs.", "Csongrád-Csanád"],
    ["Győr-M.-S.", "Győr-Moson-Sopron"],
    ["J.-N.-Szolnok", "Jász-Nagykun-Szolnok"],
    ["K.-Esztergom", "Komárom-Esztergom"],
    ["Szabolcs-Sz.-B.", "Szabolcs-Szatmár-Bereg"]
]);

const MANUAL_OVERRIDES = new Map([
    ["korhaz-rendelointezet-gyogyfurdo", {
        name: "Kiskunfélegyházi Városi Kórház-Rendelőintézet Gyógyfürdő és Rehabilitációs Központ",
        address: "6100 Kiskunfélegyháza, Fadrusz János u. 4.",
        lat: 46.711815,
        lon: 19.837089,
        phone: "+36 76 463 222",
        website: "https://www.kkfhaza-korhaz.hu",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.tudakozo.net/index.php?hid=3890&main=main_details",
            "https://www.openstreetmap.org/search?query=Kiskunf%C3%A9legyh%C3%A1zi%20V%C3%A1rosi%20K%C3%B3rh%C3%A1z%20Fadrusz%20J%C3%A1nos%20u.%204"
        ],
        reviewExemptions: ["openingHours", "price", "rating"],
        lastVerified: "2026-05-15"
    }],
    ["rq-vizi-elmenypark-raba-quelle", {
        name: "RQ Vízi Élménypark és Gyógyfürdő",
        address: "9025 Győr, Palotai Károly tér 1.",
        lat: 47.6891878,
        lon: 17.6269857,
        phone: "+36 96 514 900",
        website: "https://rabaquelle.hu",
        openingHours: "Hétfő: 14:00 - 19:00; Kedd: 14:00 - 19:00; Szerda: 14:00 - 21:00; Csütörtök: 14:00 - 19:00; Péntek: 10:00 - 21:00; Szombat: 10:00 - 19:00; Vasárnap: 10:00 - 19:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://rabaquelle.hu/kapcsolat",
            "https://rabaquelle.hu/nyitvatartas",
            "https://www.openstreetmap.org/search?query=RQ%20V%C3%ADzi%20%C3%89lm%C3%A9nypark%20%C3%A9s%20Gy%C3%B3gyf%C3%BCrd%C5%91%20Palotai%20K%C3%A1roly%20t%C3%A9r%201"
        ],
        lastVerified: "2026-05-15"
    }],
    ["termal-es-elmenyfurdo-lipot", {
        name: "Termál és Élményfürdő Lipót",
        address: "9233 Lipót, Fő u. 84.",
        lat: 47.8633455,
        lon: 17.4549704,
        phone: "+36 96 215 723",
        website: "https://lipotfurdo.hu",
        openingHours: "Hétfő: 09:00 - 20:00; Kedd: 09:00 - 20:00; Szerda: 09:00 - 20:00; Csütörtök: 09:00 - 20:00; Péntek: 09:00 - 20:00; Szombat: 09:00 - 20:00; Vasárnap: 09:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://lipotfurdo.hu/en/elerhetoseg/",
            "https://lipotfurdo.hu/elerhetoseg/"
        ],
        lastVerified: "2026-05-15"
    }],
    ["flexum-thermal-spa", {
        name: "Flexum Thermal Spa",
        address: "9200 Mosonmagyaróvár, Kolbai Károly utca 10.",
        lat: 47.8755055,
        lon: 17.2767986,
        phone: "+36 96 211 533",
        website: "https://flexumthermal.hu",
        openingHours: "Hétfő: 08:00 - 20:00; Kedd: 08:00 - 20:00; Szerda: 08:00 - 20:00; Csütörtök: 08:00 - 20:00; Péntek: 08:00 - 20:00; Szombat: 08:00 - 20:00; Vasárnap: 08:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://flexumthermal.hu/",
            "https://flexumthermal.hu/nyitvatartas/",
            "https://www.openstreetmap.org/search?query=Flexum%20Thermal%20Spa%20Kolbai%20K%C3%A1roly%20utca%2010"
        ],
        lastVerified: "2026-05-15"
    }],
    ["balfi-gyogyfurdokorhaz", {
        name: "Balfi Gyógyfürdőkórház",
        address: "9494 Sopron-Balf, Fürdő sor 8.",
        lat: 47.651031,
        lon: 16.6624863,
        phone: "+36 99 314 060",
        website: "https://www.sopronkorhaz.hu",
        status: "temporarily_closed",
        closedNote: "A gyógyfürdő jelenleg külső vendégeket nem fogad.",
        addressVerified: true,
        coordinatesVerified: true,
        statusVerified: true,
        sourceUrls: [
            "https://www.sopronkorhaz.hu/",
            "https://termalonline.hu/balfi-gyogyfurdo-nyitva-tartas",
            "https://www.openstreetmap.org/search?query=Balfi%20Gy%C3%B3gyf%C3%BCrd%C5%91k%C3%B3rh%C3%A1z%20F%C3%BCrd%C5%91%20sor%208"
        ],
        lastVerified: "2026-05-15"
    }],
    ["bukfurdo-thermal-spa", {
        name: "Bükfürdő Thermal & Spa",
        address: "9740 Bük, Termál krt. 2/a.",
        lat: 47.3808599,
        lon: 16.7814264,
        phone: "+36 94 558 080",
        website: "https://bukfurdo.hu",
        openingHours: "Hétfő: 09:00 - 18:00; Kedd: 09:00 - 18:00; Szerda: 09:00 - 18:00; Csütörtök: 09:00 - 18:00; Péntek: 09:00 - 19:00; Szombat: 09:00 - 20:00; Vasárnap: 09:00 - 19:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://bukfurdo.hu/en/contact",
            "https://bukfurdo.hu/en/opening-hours",
            "https://www.openstreetmap.org/search?query=B%C3%BCkf%C3%BCrd%C5%91%20Thermal%20Spa%20Term%C3%A1l%20krt.%202%2Fa"
        ],
        lastVerified: "2026-05-15"
    }],
    ["vulkan-gyogy-es-elmenyfurdo", {
        name: "Vulkán Gyógy- és Élményfürdő",
        address: "9500 Celldömölk, Sport u. 8.",
        lat: 47.244335,
        lon: 17.146441,
        phone: "+36 95 525 070",
        website: "https://vulkanfurdo.hu",
        openingHours: "Hétfő: 10:00 - 19:00; Kedd: 10:00 - 19:00; Szerda: 10:00 - 19:00; Csütörtök: 10:00 - 19:00; Péntek: 10:00 - 19:00; Szombat: 10:00 - 19:00; Vasárnap: 10:00 - 19:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://vulkanfurdo.hu/kapcsolat/"
        ],
        lastVerified: "2026-05-15"
    }],
    ["sarvari-gyogy-es-wellnessfurdo", {
        name: "Sárvári Gyógy- és Wellnessfürdő",
        address: "9600 Sárvár, Vadkert u. 1.",
        lat: 47.2469365,
        lon: 16.9465447,
        phone: "+36 95 523 600",
        website: "https://sarvarfurdo.hu",
        openingHours: "Hétfő: 09:00 - 21:00; Kedd: 09:00 - 21:00; Szerda: 09:00 - 21:00; Csütörtök: 09:00 - 21:00; Péntek: 09:00 - 21:00; Szombat: 09:00 - 21:00; Vasárnap: 09:00 - 21:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://sarvarfurdo.hu/elerhetosegek",
            "https://sarvarfurdo.hu/nyitvatartas"
        ],
        lastVerified: "2026-05-15"
    }],
    ["st-gotthard-spa-wellness", {
        name: "Szentgotthárd Spa & Wellness",
        address: "9970 Szentgotthárd, Füzesi út 3/A.",
        lat: 46.9554601,
        lon: 16.2789747,
        phone: "+36 30 648 0047",
        website: "https://gotthardfurdo.hu",
        openingHours: "Hétfő: 09:00 - 20:00; Kedd: 09:00 - 20:00; Szerda: 09:00 - 20:00; Csütörtök: 09:00 - 20:00; Péntek: 09:00 - 20:00; Szombat: 09:00 - 20:00; Vasárnap: 09:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://gotthardfurdo.hu/impresszum",
            "https://gotthardfurdo.hu/nyitvatartas",
            "https://www.openstreetmap.org/search?query=Szentgotth%C3%A1rd%20Spa%20Wellness%20F%C3%BCzesi%20%C3%BAt%203%2FA"
        ],
        lastVerified: "2026-05-15"
    }],
    ["hevizi-tofurdo", {
        name: "Hévízi Tófürdő",
        address: "8380 Hévíz, Dr. Schulhof Vilmos sétány 1.",
        lat: 46.7864656,
        lon: 17.1911,
        phone: "+36 30 959 1002",
        website: "https://www.heviz.hu/hu/a-hevizi-to/tofurdo-arak-es-nyitvatartas",
        openingHours: "Hétfő: 09:00 - 18:30; Kedd: 09:00 - 18:30; Szerda: 09:00 - 18:30; Csütörtök: 09:00 - 18:30; Péntek: 09:00 - 18:30; Szombat: 09:00 - 18:30; Vasárnap: 09:00 - 18:30",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.heviz.hu/hu/a-hevizi-to/tofurdo-arak-es-nyitvatartas",
            "https://www.openstreetmap.org/search?query=H%C3%A9v%C3%ADzi%20T%C3%B3f%C3%BCrd%C5%91%20Dr.%20Schulhof%20Vilmos%20s%C3%A9t%C3%A1ny%201"
        ],
        lastVerified: "2026-05-15"
    }],
    ["kehida-termal-gyogyfurdo", {
        name: "Kehida Termál Gyógyfürdő",
        address: "8784 Kehidakustány, Kossuth u. 62.",
        lat: 46.8328683,
        lon: 17.1063473,
        phone: "+36 83 534 500",
        website: "https://kehidatermal.hu",
        openingHours: "Hétfő: 09:00 - 20:00; Kedd: 09:00 - 20:00; Szerda: 09:00 - 20:00; Csütörtök: 09:00 - 20:00; Péntek: 09:00 - 20:00; Szombat: 09:00 - 20:00; Vasárnap: 09:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://kehidatermal.hu/kapcsolat",
            "https://kehidatermal.hu/nyitva-tartas",
            "https://www.openstreetmap.org/search?query=Kehida%20Term%C3%A1l%20Kossuth%20u.%2062"
        ],
        lastVerified: "2026-05-15"
    }],
    ["lenti-termalfurdo-szent-gyorgy", {
        name: "Lenti Termálfürdő és Szent György Energiapark",
        address: "8960 Lenti, Táncsics M. u. 2/A.",
        lat: 46.6195741,
        lon: 16.5335661,
        phone: "+36 92 351 320",
        website: "https://voucher.balanceresort.hu/nyitvatartas",
        openingHours: "Hétfő: 09:00 - 19:00; Kedd: 09:00 - 19:00; Szerda: 09:00 - 19:00; Csütörtök: 09:00 - 19:00; Péntek: 09:00 - 19:00; Szombat: 09:00 - 19:00; Vasárnap: 09:00 - 19:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://voucher.balanceresort.hu/nyitvatartas",
            "https://www.lenti.hu/index.php?aktiv=turista_informacio&nyelv=hu",
            "https://www.openstreetmap.org/search?query=Lenti%20Term%C3%A1lf%C3%BCrd%C5%91%20T%C3%A1ncsics%20M.%20u.%202%2FA"
        ],
        lastVerified: "2026-05-15"
    }],
    ["zalakarosi-furdo-granit", {
        name: "Zalakarosi Fürdő",
        address: "8749 Zalakaros, Termál út 4.",
        lat: 46.548989,
        lon: 17.124127,
        phone: "+36 93 340 420",
        website: "https://zkf.hu",
        openingHours: "Hétfő: 09:00 - 19:00; Kedd: 09:00 - 19:00; Szerda: 09:00 - 19:00; Csütörtök: 09:00 - 19:00; Péntek: 09:00 - 19:00; Szombat: 09:00 - 19:00; Vasárnap: 09:00 - 19:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://zkf.hu/elerhetosegek",
            "https://www.hunguesthotels.hu/hu/hotel/zalakaros/hunguest_hotel_freya/zalakarosi_furdo/zalakarosi_furdo_nyitvatartasa/",
            "https://west-balaton.hu/zalakaros/zalakaros-granit-gyogy-elmeny-strandfurdo"
        ],
        lastVerified: "2026-05-15"
    }],
    ["aquasziget", {
        name: "Aquasziget Esztergom",
        address: "2500 Esztergom, Táncsics Mihály u. 5.",
        lat: 47.7948035,
        lon: 18.7371938,
        phone: "+36 20 473 2404",
        website: "https://aquasziget.hu",
        openingHours: "Hétfő: 09:00 - 20:00; Kedd: 09:00 - 20:00; Szerda: 09:00 - 20:00; Csütörtök: 09:00 - 20:00; Péntek: 09:00 - 20:00; Szombat: 09:00 - 20:00; Vasárnap: 09:00 - 20:00",
        rating: 4.2,
        ratingLabel: "4.2",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://aquasziget.hu",
            "https://aquasziget.hu/en/contact/",
            "https://www.openstreetmap.org/search?query=Aquasziget%20Esztergom%20T%C3%A1ncsics%20Mih%C3%A1ly%20utca%205"
        ],
        lastVerified: "2026-05-15"
    }],
    ["brigetio-gyogyfurdo", {
        name: "Brigetio Gyógyfürdő",
        address: "2900 Komárom, Táncsics Mihály u. 34-36.",
        lat: 47.7443188,
        lon: 18.1301134,
        phone: "+36 34 342 551",
        website: "https://www.komaromfurdo.hu",
        openingHours: "Hétfő: 09:00 - 20:00; Kedd: 09:00 - 20:00; Szerda: 09:00 - 20:00; Csütörtök: 09:00 - 20:00; Péntek: 09:00 - 20:00; Szombat: 09:00 - 20:00; Vasárnap: 09:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.furdoszovetseg.hu/furdok/brigetio-gyogyfurdo/",
            "https://www.nyitvatartas24.hu/uzlet/Kom%25C3%25A1rom-BRIGETIO%2520GY%25C3%2593GYF%25C3%259CRD%25C5%2590%2520KOM%25C3%2581ROM-54621N.html",
            "https://www.openstreetmap.org/search?query=Brigetio%20Gy%C3%B3gyf%C3%BCrd%C5%91%20Kom%C3%A1rom%20T%C3%A1ncsics%20Mih%C3%A1ly%20utca%2034-36"
        ],
        lastVerified: "2026-05-15"
    }],
    ["kisvardai-varfurdo", {
        name: "Kisvárdai Várfürdő",
        address: "4600 Kisvárda, Városmajor u. 43.",
        lat: 48.2312928,
        lon: 22.0689127,
        phone: "+36 45 506 042",
        website: "https://www.termalfurdo.hu/furdo/kisvardai-varfurdo-101",
        openingHours: "Hétfő: 09:00 - 19:00; Kedd: 09:00 - 19:00; Szerda: 09:00 - 19:00; Csütörtök: 09:00 - 19:00; Péntek: 09:00 - 19:00; Szombat: 09:00 - 19:00; Vasárnap: 09:00 - 19:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.nyitvatartas24.hu/uzlet/Kisv%25C3%25A1rda-Kisv%25C3%25A1rdai%2520V%25C3%25A1rf%25C3%25BCrd%25C5%2591-99750B.html",
            "https://www.openstreetmap.org/search?query=Kisv%C3%A1rda%20V%C3%A1rosmajor%20utca%2043"
        ],
        lastVerified: "2026-05-15"
    }],
    ["aquarius-elmenyfurdo", {
        name: "Aquarius Élményfürdő",
        address: "4431 Nyíregyháza-Sóstógyógyfürdő, Fürdőház tér 2.",
        lat: 48.0064461,
        lon: 21.7267429,
        phone: "+36 30 539 8031",
        website: "https://www.aquariusspa.hu",
        openingHours: "Hétfő: 09:00 - 20:00; Kedd: 09:00 - 20:00; Szerda: 09:00 - 20:00; Csütörtök: 09:00 - 20:00; Péntek: 09:00 - 20:00; Szombat: 09:00 - 20:00; Vasárnap: 09:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://aquariusspa.hu/public/hu/bath/aquarius-elmenyfurdo",
            "https://www.aquariusspa.hu/sk/nyitvatartas",
            "https://www.openstreetmap.org/search?query=Aquarius%20%C3%89lm%C3%A9nyf%C3%BCrd%C5%91%20Ny%C3%ADregyh%C3%A1za%20F%C3%BCrd%C5%91h%C3%A1z%20t%C3%A9r%202"
        ],
        lastVerified: "2026-05-15"
    }],
    ["gunarasi-gyogyfurdo", {
        name: "Gunarasfürdő",
        address: "7200 Dombóvár, Kernen tér 1.",
        lat: 46.4027275,
        lon: 18.1678382,
        phone: "+36 74 465 335",
        website: "https://www.gunarasfurdo.hu",
        openingHours: "Hétfő: 08:00 - 19:00; Kedd: 08:00 - 19:00; Szerda: 08:00 - 19:00; Csütörtök: 08:00 - 19:00; Péntek: 08:00 - 19:00; Szombat: 09:00 - 19:00; Vasárnap: 09:00 - 19:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://xn--dombvr-tta6l.cylex.hu/ceg-info/gunarasf%C3%BCrd%C5%91-1248261.html",
            "https://www.nyitvatartas24.hu/uzlet/Domb%25C3%25B3v%25C3%25A1r-Gunaras%2520Gy%25C3%25B3gyfuerd%25C5%2591-71992I.html",
            "https://www.openstreetmap.org/search?query=Gunarasf%C3%BCrd%C5%91%20Domb%C3%B3v%C3%A1r%20Kernen%20t%C3%A9r%201"
        ],
        lastVerified: "2026-05-15"
    }],
    ["dunafoldvari-gyogyfurdo", {
        name: "Dunaföldvári Gyógyfürdő",
        address: "7020 Dunaföldvár, Hősök tere 26.",
        lat: 46.8091061,
        lon: 18.9296594,
        phone: "+36 75 541 108",
        website: "https://dunafoldvar.hu/oldal/dunafoldvari-gyogyfurdo/",
        openingHours: "Hétfő: 08:30 - 17:30; Kedd: 08:30 - 17:30; Szerda: 08:30 - 17:30; Csütörtök: 08:30 - 17:30; Péntek: 08:30 - 17:30; Szombat: 08:30 - 17:30; Vasárnap: 08:30 - 17:30",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://dunafoldvar.hu/oldal/dunafoldvari-gyogyfurdo/",
            "https://magyarvelemeny.com/gyogyfurdo/dunafoldvar/dunafoldvari-gyogyfurdo/",
            "https://www.openstreetmap.org/search?query=Dunaf%C3%B6ldv%C3%A1ri%20Gy%C3%B3gyf%C3%BCrd%C5%91%20H%C5%91s%C3%B6k%20tere%2026"
        ],
        lastVerified: "2026-05-15"
    }],
    ["agardi-termal-es-gyogyfurdo", {
        name: "Agárdi Gyógy- és Termálfürdő",
        address: "2484 Agárd, Fürdő tér 1.",
        lat: 47.1893,
        lon: 18.6243014,
        phone: "+36 22 579 230",
        website: "https://www.agarditermal.hu",
        openingHours: "Hétfő: 08:00 - 19:45; Kedd: 08:00 - 19:45; Szerda: 08:00 - 19:45; Csütörtök: 08:00 - 19:45; Péntek: 08:00 - 19:45; Szombat: 08:00 - 19:45; Vasárnap: 08:00 - 19:45",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.agarditermal.hu/hasznos-informaciok/kapcsolat/",
            "https://nyitva.hu/g%C3%A1rdony/ag%C3%A1rdi-gy%C3%B3gy-%C3%A9s-termalf%C3%BCrd%C5%91-63487",
            "https://www.openstreetmap.org/search?query=Ag%C3%A1rdi%20Gy%C3%B3gy-%20%C3%A9s%20Term%C3%A1lf%C3%BCrd%C5%91%20F%C3%BCrd%C5%91%20t%C3%A9r%201"
        ],
        lastVerified: "2026-05-15"
    }],
    ["varkertfurdo", {
        name: "Várkertfürdő Pápai Gyógy- és Termálfürdő",
        address: "8500 Pápa, Várkert út 5.",
        lat: 47.33808333,
        lon: 17.47366667,
        phone: "+36 89 512 600",
        website: "https://www.varkertfurdo.hu",
        openingHours: "Hétfő: 09:00 - 20:00; Kedd: 09:00 - 20:00; Szerda: 09:00 - 20:00; Csütörtök: 09:00 - 20:00; Péntek: 09:00 - 20:00; Szombat: 09:00 - 20:00; Vasárnap: 09:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.termalfurdo.hu/furdo/varkertfurdo-papai-gyogy-es-termalfurdo-68/nyitva-tartas",
            "https://www.nyitvatartas24.hu/uzlet/P%25E1pa-V%25E1rkertf%25FCrd%253F-70499G.html",
            "https://thermalhungary.net/en/spa/varkertfurdo-thermal-and-medicinal-bath/"
        ],
        lastVerified: "2026-05-15"
    }],
    ["kecskemeti-furdo", {
        address: "6000 Kecskemét, Csabay Géza krt. 5.",
        lat: 46.9015642,
        lon: 19.6658157,
        phone: "+36 76 500 320",
        website: "https://kecskemetifurdo.hu",
        openingHours: "Hétfő: 06:00 - 20:30; Kedd: 06:00 - 20:30; Szerda: 06:00 - 20:30; Csütörtök: 06:00 - 20:30; Péntek: 06:00 - 20:30; Szombat: 06:00 - 20:30; Vasárnap: 06:00 - 20:30",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://kecskemetifurdo.hu/nyitvatartas/",
            "https://kecskemetifurdo.hu/strand/strand-kapcsolat/",
            "https://www.openstreetmap.org/search?query=Kecskem%C3%A9ti%20F%C3%BCrd%C5%91%20Csabay%20G%C3%A9za%20k%C3%B6r%C3%BAt%205"
        ],
        lastVerified: "2026-05-14"
    }],
    ["halasthermal-gyogyfurdo", {
        name: "Kiskunhalasi Termál Gyógyfürdő és Strand",
        address: "6400 Kiskunhalas, Nagy Szeder István u. 1.",
        lat: 46.4313406,
        lon: 19.4700605,
        phone: "+36 20 310 5155",
        website: "https://halasthermal.hu",
        openingHours: "Hétfő: 09:00 - 20:00; Kedd: 09:00 - 20:00; Szerda: 09:00 - 20:00; Csütörtök: 09:00 - 20:00; Péntek: 09:00 - 20:00; Szombat: 09:00 - 20:00; Vasárnap: 09:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://halasthermal.hu/kapcsolat/",
            "https://www.termalfurdo.hu/furdo/kiskunhalasi-termal-gyogyfurdo-es-strand-123",
            "https://www.openstreetmap.org/search?query=Kiskunhalasi%20Term%C3%A1l%20Gy%C3%B3gyf%C3%BCrd%C5%91%20Nagy%20Szeder%20Istv%C3%A1n%20utca%201"
        ],
        lastVerified: "2026-05-14"
    }],
    ["jonathermal-gyogy-es-elmenyfurdo", {
        address: "6120 Kiskunmajsa, Kőkútdűlő tanya 26.",
        lat: 46.5238426,
        lon: 19.749046,
        phone: "+36 77 481 052",
        website: "https://jonathermal.hu",
        openingHours: "Hétfő: 09:00 - 19:00; Kedd: 09:00 - 19:00; Szerda: 09:00 - 19:00; Csütörtök: 09:00 - 19:00; Péntek: 09:00 - 19:00; Szombat: 09:00 - 19:00; Vasárnap: 09:00 - 19:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://jonathermal.hu/kapcsolat",
            "https://jonathermal.hu/nyitvatartas/",
            "https://www.openstreetmap.org/search?query=Jonatherm%C3%A1l%20Kiskunmajsa"
        ],
        lastVerified: "2026-05-14"
    }],
    ["barack-thermal-resort", {
        address: "6060 Tiszakécske, Rózsabarack tér 2.",
        lat: 46.9370864,
        lon: 20.1224787,
        phone: "+36 76 541 100",
        website: "https://www.barackresort.hu",
        openingHours: "Hétfő: 09:00 - 20:00; Kedd: 09:00 - 20:00; Szerda: 09:00 - 20:00; Csütörtök: 09:00 - 20:00; Péntek: 09:00 - 20:00; Szombat: 09:00 - 20:00; Vasárnap: 09:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.barackresort.hu/kapcsolat/",
            "https://barackresort.hu/nyitvatartas",
            "https://www.openstreetmap.org/search?query=Barack%20Thermal%20Resort%20Tiszak%C3%A9cske"
        ],
        lastVerified: "2026-05-14"
    }],
    ["arpad-gyogy-es-strandfurdo", {
        address: "5600 Békéscsaba, Árpád sor 3.",
        lat: 46.6755176,
        lon: 21.1034991,
        phone: "+36 66 549 800",
        website: "https://arpadfurdo.hu",
        openingHours: "Hétfő: 06:00 - 20:00; Kedd: 06:00 - 20:00; Szerda: 06:00 - 20:00; Csütörtök: 06:00 - 20:00; Péntek: 06:00 - 20:00; Szombat: 06:00 - 20:00; Vasárnap: 06:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://arpadfurdo.hu",
            "https://arpadfurdo.hu/nyitvatartas/",
            "https://www.openstreetmap.org/search?query=5600%20B%C3%A9k%C3%A9scsaba%20%C3%81rp%C3%A1d%20sor%203"
        ],
        lastVerified: "2026-05-14"
    }],
    ["gyulai-varfurdo", {
        address: "5700 Gyula, Várkert u. 2.",
        lat: 46.6437832,
        lon: 21.2846534,
        phone: "+36 66 561 350",
        website: "https://varfurdo.hu",
        openingHours: "Hétfő: 08:00 - 19:00; Kedd: 08:00 - 19:00; Szerda: 08:00 - 19:00; Csütörtök: 08:00 - 19:00; Péntek: 08:00 - 19:00; Szombat: 08:00 - 19:00; Vasárnap: 08:00 - 19:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://varfurdo.hu/kapcsolat/",
            "https://varfurdo.hu/gyulai-varfurdo-nyitvatartas-m230",
            "https://www.openstreetmap.org/search?query=5700%20Gyula%20V%C3%A1rkert%20utca%202%20Gyulai%20V%C3%A1rf%C3%BCrd%C5%91"
        ],
        lastVerified: "2026-05-14"
    }],
    ["liget-gyogyfurdo", {
        name: "Liget Gyógyfürdő és Kemping",
        address: "5500 Gyomaendrőd, Erzsébet liget 2.",
        lat: 46.9367719,
        lon: 20.8383636,
        phone: "+36 66 386 039",
        website: "https://ligetfurdo.hu",
        openingHours: "Hétfő: 09:30 - 20:00; Kedd: 09:30 - 20:00; Szerda: 09:30 - 20:00; Csütörtök: 09:30 - 20:00; Péntek: 09:30 - 20:00; Szombat: 09:30 - 20:00; Vasárnap: 09:30 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://ligetfurdo.hu/kapcsolat/",
            "https://ligetfurdo.hu/",
            "https://www.openstreetmap.org/search?query=Gyomaendr%C5%91d%20Liget%20f%C3%BCrd%C5%91"
        ],
        lastVerified: "2026-05-14"
    }],
    ["gyoparosfurdo-gyogy-es-elmenyfurdo", {
        name: "Gyopárosfürdő Gyógy-, Park- és Élményfürdő",
        address: "5904 Orosháza-Gyopárosfürdő, Fasor u. 3.",
        lat: 46.5654613,
        lon: 20.62753,
        phone: "+36 68 512 260",
        website: "https://gyoparosfurdo-oroshaza.hu",
        openingHours: "Hétfő: 07:00 - 19:00; Kedd: 07:00 - 19:00; Szerda: 07:00 - 19:00; Csütörtök: 07:00 - 19:00; Péntek: 07:00 - 19:00; Szombat: 09:00 - 20:00; Vasárnap: 09:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://gyoparosfurdo-oroshaza.hu/kapcsolat/",
            "https://gyoparosfurdo-oroshaza.hu/gyoparosfurdo/nyitvatartas",
            "https://www.openstreetmap.org/search?query=5904%20Gyop%C3%A1rosf%C3%BCrd%C5%91%20Fasor%20utca%203"
        ],
        lastVerified: "2026-05-14"
    }],
    ["szent-klara-gyogyfurdo", {
        name: "Szarvasi Szent Klára Gyógyfürdő",
        address: "5540 Szarvas, Kossuth u. 23.",
        lat: 46.8630102,
        lon: 20.5490891,
        phone: "+36 66 311 684",
        website: "https://szarvasigyogyfurdo.hu",
        openingHours: "Hétfő: 14:00 - 20:00; Kedd: 10:00 - 20:00; Szerda: 10:00 - 21:00; Csütörtök: 10:00 - 20:00; Péntek: 10:00 - 22:00; Szombat: 10:00 - 20:00; Vasárnap: 10:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://szarvasigyogyfurdo.hu",
            "https://szarvasigyogyfurdo.hu/nyitvatartas/",
            "https://www.openstreetmap.org/search?query=5540%20Szarvas%20Kossuth%20Lajos%20utca%2023%20Szent%20Kl%C3%A1ra%20Gy%C3%B3gyf%C3%BCrd%C5%91"
        ],
        lastVerified: "2026-05-14"
    }],
    ["bekesi-gyogyaszati-kozpont", {
        name: "Békési Gyógyászati Központ és Gyógyfürdő",
        address: "5630 Békés, Kőrösi Csoma Sándor u. 6-14.",
        lat: 46.767352,
        lon: 21.140812,
        phone: "+36 66 411 022",
        website: "https://bekesirendelo.hu/gyogyfurdo/",
        openingHours: "Hétfő: 07:00 - 15:00; Kedd: 07:00 - 15:00; Szerda: 07:00 - 20:00; Csütörtök: 07:00 - 15:00; Péntek: 07:00 - 20:00; Szombat: zárva; Vasárnap: zárva",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://bekesirendelo.hu/gyogyfurdo/",
            "https://bekesirendelo.hu/nyitvatartas/",
            "https://www.openstreetmap.org/search?query=5630%20B%C3%A9k%C3%A9s%20K%C5%91r%C3%B6si%20Csoma%20S%C3%A1ndor%20utca%206-14"
        ],
        lastVerified: "2026-05-14"
    }],
    ["zsory-gyogy-es-strandfurdo", {
        address: "3400 Mezőkövesd, Napfürdő út 2.",
        lat: 47.793977,
        lon: 20.523484,
        phone: "+36 49 412 844",
        website: "https://zsory-furdo.hu",
        openingHours: "Hétfő: 08:30 - 18:00; Kedd: 08:30 - 18:00; Szerda: 08:30 - 18:00; Csütörtök: 08:30 - 18:00; Péntek: 08:30 - 18:00; Szombat: 08:30 - 19:00; Vasárnap: 08:30 - 18:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://zsory-furdo.hu/kapcsolat/",
            "https://zsory-furdo.hu/opening-hours/",
            "https://zsory-furdo.hu/evcms_medias/upload/images/nyitvatartas-ikergyogy.png"
        ],
        lastVerified: "2026-05-15"
    }],
    ["barlang-es-gyogyfurdo-ellipsum", {
        name: "Miskolctapolca Barlangfürdő",
        address: "3519 Miskolctapolca, Pazár István sétány 1.",
        lat: 48.0602362,
        lon: 20.7467384,
        phone: "+36 46 560 030",
        website: "https://barlangfurdo.hu",
        status: "temporarily_closed",
        closedNote: "A Barlangfürdő belső medencéi és az Aquaterápia ideiglenesen zárva; a Kagyló Strandfürdő szezonálisan üzemel.",
        addressVerified: true,
        coordinatesVerified: true,
        statusVerified: true,
        sourceUrls: [
            "https://barlangfurdo.hu/kapcsolat",
            "https://barlangfurdo.hu/nyitva-tartas"
        ],
        lastVerified: "2026-05-15"
    }],
    ["gyogyfurdo-tiszaujvaros", {
        name: "Tiszaújvárosi Gyógy- és Strandfürdő",
        address: "3580 Tiszaújváros, Szederkényi út 12.",
        lat: 47.9315667,
        lon: 21.0491717,
        phone: "+36 49 540 460",
        website: "https://termal.tiszaujvaros.hu",
        openingHours: "Hétfő: 09:30 - 20:00; Kedd: 09:30 - 20:00; Szerda: 09:30 - 20:00; Csütörtök: 09:30 - 20:00; Péntek: 09:30 - 20:00; Szombat: 09:30 - 20:00; Vasárnap: 09:30 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://termal.tiszaujvaros.hu",
            "https://www.termal.tiszaujvaros.hu/hu/nyitvatartas",
            "https://www.openstreetmap.org/search?query=Tisza%C3%BAjv%C3%A1rosi%20Gy%C3%B3gy-%20%C3%A9s%20Strandf%C3%BCrd%C5%91%20Szederk%C3%A9nyi%20%C3%BAt%2012"
        ],
        lastVerified: "2026-05-15"
    }],
    ["bogacsi-gyogy-es-strandfurdo", {
        address: "3412 Bogács, Dózsa György u. 16.",
        lat: 47.9092683,
        lon: 20.5280165,
        phone: "+36 49 534 410",
        website: "https://bogacsigyogyfurdo.hu",
        openingHours: "Hétfő: 09:00 - 19:00; Kedd: 09:00 - 19:00; Szerda: 09:00 - 19:00; Csütörtök: 09:00 - 19:00; Péntek: 09:00 - 19:00; Szombat: 09:00 - 19:00; Vasárnap: 09:00 - 19:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://bogacsigyogyfurdo.hu",
            "https://bogacsigyogyfurdo.hu/nyitvatartas-terkep.html",
            "https://www.openstreetmap.org/search?query=Bog%C3%A1csi%20Gy%C3%B3gy-%20%C3%A9s%20Strandf%C3%BCrd%C5%91%20D%C3%B3zsa%20Gy%C3%B6rgy%20u.%2016"
        ],
        lastVerified: "2026-05-15"
    }],
    ["rudas-gyogyfurdo-es-uszoda", {
        address: "1013 Budapest, Döbrentei tér 9.",
        lat: 47.4890665,
        lon: 19.0478,
        phone: "+36 20 321 4568",
        website: "https://www.rudasfurdo.hu",
        openingHours: "Hétfő: 06:00 - 22:00; Kedd: 06:00 - 20:00; Szerda: 06:00 - 20:00; Csütörtök: 06:00 - 20:00; Péntek: 06:00 - 20:00; Szombat: 06:00 - 20:00; Vasárnap: 06:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.rudasfurdo.hu/elerhetosegek",
            "https://www.rudasfurdo.hu/nyitvatartas",
            "https://www.openstreetmap.org/search?query=Rudas%20Gy%C3%B3gyf%C3%BCrd%C5%91%20D%C3%B6brentei%20t%C3%A9r%209"
        ],
        lastVerified: "2026-05-14"
    }],
    ["szt-lukacs-gyogyfurdo", {
        name: "Szent Lukács Gyógyfürdő és Uszoda",
        address: "1023 Budapest, Frankel Leó út 25-29.",
        lat: 47.5180127,
        lon: 19.0370568,
        phone: "+36 1 326 1695",
        website: "https://www.lukacsfurdo.hu",
        openingHours: "Hétfő: 07:00 - 19:00; Kedd: 07:00 - 22:00; Szerda: 07:00 - 19:00; Csütörtök: 07:00 - 19:00; Péntek: 07:00 - 19:00; Szombat: 07:00 - 19:00; Vasárnap: 07:00 - 19:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.lukacsfurdo.hu/elerhetosegek",
            "https://www.lukacsfurdo.hu/nyitvatartas",
            "https://www.openstreetmap.org/search?query=Szent%20Luk%C3%A1cs%20Gy%C3%B3gyf%C3%BCrd%C5%91%20Frankel%20Le%C3%B3%20%C3%BAt%2025-29"
        ],
        lastVerified: "2026-05-14"
    }],
    ["kiraly-gyogyfurdo", {
        name: "Király fürdő",
        address: "1027 Budapest, Fő u. 84.",
        lat: 47.5106781,
        lon: 19.0378653,
        phone: "+36 1 202 3688",
        website: "https://www.kiralyfurdo.hu",
        status: "temporarily_closed",
        closedNote: "Jelenleg zárva tart.",
        openingHours: "",
        addressVerified: true,
        coordinatesVerified: true,
        statusVerified: true,
        sourceUrls: [
            "https://www.kiralyfurdo.hu",
            "https://www.openstreetmap.org/search?query=Kir%C3%A1ly%20Gy%C3%B3gyf%C3%BCrd%C5%91%20F%C5%91%20utca%2084"
        ],
        lastVerified: "2026-05-14"
    }],
    ["dandar-gyogyfurdo", {
        address: "1095 Budapest, Dandár u. 3.",
        lat: 47.4763779,
        lon: 19.0711041,
        phone: "+36 1 215 7084",
        website: "https://www.dandarfurdo.hu",
        openingHours: "Hétfő: 09:00 - 19:00; Kedd: 09:00 - 19:00; Szerda: 09:00 - 19:00; Csütörtök: 09:00 - 22:00; Péntek: 09:00 - 19:00; Szombat: 09:00 - 19:00; Vasárnap: 09:00 - 19:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.dandarfurdo.hu/elerhetosegek",
            "https://www.dandarfurdo.hu/nyitvatartas",
            "https://www.openstreetmap.org/search?query=Dand%C3%A1r%20Gy%C3%B3gyf%C3%BCrd%C5%91%20Dand%C3%A1r%20utca%203"
        ],
        lastVerified: "2026-05-14"
    }],
    ["gellert-gyogyfurdo", {
        name: "Szent Gellért Gyógyfürdő és Uszoda",
        address: "1114 Budapest, Kelenhegyi út 2.",
        lat: 47.4838163,
        lon: 19.0509525,
        phone: "+36 20 254 9516",
        website: "https://www.gellertfurdo.hu",
        status: "temporarily_closed",
        closedNote: "Felújítás miatt zárva. Várható nyitás 2028-ban.",
        openingHours: "",
        addressVerified: true,
        coordinatesVerified: true,
        statusVerified: true,
        sourceUrls: [
            "https://www.gellertfurdo.hu/?lang=hu",
            "https://www.gellertfurdo.hu/elerhetosegek",
            "https://www.openstreetmap.org/search?query=Gell%C3%A9rt%20Gy%C3%B3gyf%C3%BCrd%C5%91%20Kelenhegyi%20%C3%BAt%202"
        ],
        lastVerified: "2026-05-15"
    }],
    ["szechenyi-gyogyfurdo", {
        name: "Széchenyi Gyógyfürdő és Uszoda",
        address: "1146 Budapest, Állatkerti krt. 9-11.",
        lat: 47.5184354,
        lon: 19.0825223,
        phone: "+36 20 435 0051",
        website: "https://www.szechenyifurdo.hu",
        openingHours: "Hétfő: 07:00 - 20:00; Kedd: 07:00 - 20:00; Szerda: 07:00 - 20:00; Csütörtök: 07:00 - 20:00; Péntek: 07:00 - 22:00; Szombat: 08:00 - 20:00; Vasárnap: 08:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.szechenyifurdo.hu/elerhetoseg",
            "https://www.szechenyifurdo.hu/nyitvatartas",
            "https://www.openstreetmap.org/search?query=Sz%C3%A9chenyi%20Gy%C3%B3gyf%C3%BCrd%C5%91%20%C3%81llatkerti%20k%C3%B6r%C3%BAt%209-11"
        ],
        lastVerified: "2026-05-14"
    }],
    ["paskal-gyogy-es-strandfurdo", {
        address: "1141 Budapest, Egressy út 178/f.",
        lat: 47.521663,
        lon: 19.1269768,
        phone: "+36 1 252 6944",
        website: "https://www.paskalfurdo.hu",
        openingHours: "Hétfő: 09:00 - 20:00; Kedd: 09:00 - 20:00; Szerda: 09:00 - 20:00; Csütörtök: 09:00 - 20:00; Péntek: 09:00 - 20:00; Szombat: 08:00 - 20:00; Vasárnap: 08:00 - 22:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.paskalfurdo.hu/elerhetosegek",
            "https://www.paskalfurdo.hu/nyitvatartas",
            "https://www.openstreetmap.org/search?query=Pask%C3%A1l%20Gy%C3%B3gy-%20%C3%A9s%20Strandf%C3%BCrd%C5%91%20Egressy%20%C3%BAt%20178"
        ],
        lastVerified: "2026-05-14"
    }],
    ["cegledi-gyogy-es-strandfurdo", {
        name: "Ceglédi Gyógyfürdő és Szabadidőközpont",
        address: "2700 Cegléd, Fürdő út 27-29.",
        lat: 47.2012458,
        lon: 19.7354544,
        phone: "+36 53 505 000",
        website: "https://cegledfurdo.hu",
        openingHours: "Hétfő: 09:00 - 19:00; Kedd: 09:00 - 19:00; Szerda: 09:00 - 19:00; Csütörtök: 09:00 - 19:00; Péntek: 09:00 - 19:00; Szombat: 09:00 - 19:00; Vasárnap: 09:00 - 19:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://cegledfurdo.hu/elerhetoseg/",
            "https://cegledfurdo.hu/nyitvatartas/",
            "https://www.openstreetmap.org/search?query=Cegl%C3%A9di%20Gy%C3%B3gyf%C3%BCrd%C5%91%20%C3%A9s%20Szabadid%C5%91k%C3%B6zpont%20F%C3%BCrd%C5%91%20%C3%BAt%2027-29"
        ],
        lastVerified: "2026-05-14"
    }],
    ["thermal-hotel-lepence-spa", {
        name: "Thermal Hotel Visegrád Lepence Spa",
        address: "2025 Visegrád, Lepence völgy 2.",
        lat: 47.7645098,
        lon: 18.9528486,
        phone: "+36 26 801 970",
        website: "https://thv.hu/lepence-spa/lepence-spa-wellness",
        openingHours: "Hétfő: 08:00 - 21:00; Kedd: 08:00 - 21:00; Szerda: 08:00 - 21:00; Csütörtök: 08:00 - 21:00; Péntek: 08:00 - 21:00; Szombat: 08:00 - 21:00; Vasárnap: 08:00 - 21:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://thv.hu/lepence-spa/lepence-spa-wellness",
            "https://thv.hu/kapcsolat",
            "https://www.openstreetmap.org/search?query=Thermal%20Hotel%20Visegr%C3%A1d%20Lepence%20v%C3%B6lgy%202"
        ],
        lastVerified: "2026-05-14"
    }],
    ["abonyi-termal-es-strandfurdo", {
        name: "Abony Városi Strand- és Termálfürdő",
        address: "2740 Abony, Kálvin u. 10.",
        lat: 47.180833,
        lon: 20.005833,
        phone: "+36 53 360 158",
        website: "https://abony.hu/varosunk/varosi-termal-es-strandfurdo",
        status: "temporarily_closed",
        closedNote: "Jelenleg zárva tart. Tervezett nyitás: 2027 májusa.",
        openingHours: "",
        addressVerified: true,
        coordinatesVerified: true,
        statusVerified: true,
        sourceUrls: [
            "https://abony.hu/varosunk/varosi-termal-es-strandfurdo",
            "https://szallas.hu/programok/abonyi-termal-es-strandfurdo-abony-p8928",
            "https://www.openstreetmap.org/search?query=Abony%20K%C3%A1lvin%20utca%2010%20strand"
        ],
        lastVerified: "2026-05-15"
    }],
    ["tisza-szallo-gyogyfurdoje", {
        name: "Tisza Szálló és Gyógyfürdő",
        address: "5000 Szolnok, Verseghy park 2.",
        lat: 47.1718252,
        lon: 20.1969529,
        price: null,
        priceLabel: "",
        priceMin: null,
        priceMax: null,
        status: "temporarily_closed",
        closedNote: "Jelenleg zárva tart.",
        openingHours: "",
        addressVerified: true,
        coordinatesVerified: true,
        statusVerified: true,
        sourceUrls: [
            "https://szol24.hu/2026/03/27/ma-kezdodik-a-tisza-szallo-arverese/",
            "https://thermalhungary.net/en/spa/tisza-szallo-es-gyogyfurdo/",
            "https://www.openstreetmap.org/search?query=Tisza%20Sz%C3%A1ll%C3%B3%20Szolnok"
        ],
        reviewExemptions: ["website", "phone", "price"],
        lastVerified: "2026-05-15"
    }],
    ["cserkeszolo-gyogy-es-strandfurdo", {
        name: "Cserkeszőlő Fürdő és Gyógyászati Központ",
        address: "5465 Cserkeszőlő, Fürdő utca 25.",
        lat: 46.8657347,
        lon: 20.2033577,
        phone: "+36 56 568 455",
        website: "https://cserkeszolo.hu/furdo-es-gyogyaszati-kozpont",
        openingHours: "Hétfő: 08:00 - 20:00; Kedd: 08:00 - 20:00; Szerda: 08:00 - 20:00; Csütörtök: 08:00 - 20:00; Péntek: 08:00 - 20:00; Szombat: 08:00 - 20:00; Vasárnap: 08:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://cserkeszolo.hu/furdo-es-gyogyaszati-kozpont",
            "https://cserkeszolo.hu/furdo/strandfurdo",
            "https://www.openstreetmap.org/search?query=Cserkesz%C5%91l%C5%91%20gy%C3%B3gyf%C3%BCrd%C5%91"
        ],
        lastVerified: "2026-05-14"
    }],
    ["kumania-gyogy-es-standfurdo", {
        name: "Kumánia Gyógy- és Strandfürdő",
        address: "5310 Kisújszállás, Rákóczi u. 8-12.",
        lat: 47.2211267,
        lon: 20.7554576,
        phone: "+36 59 887 711",
        website: "https://kumania.hu",
        openingHours: "Hétfő: 08:00 - 18:00; Kedd: 08:00 - 18:00; Szerda: 08:00 - 18:00; Csütörtök: 08:00 - 18:00; Péntek: 08:00 - 20:00; Szombat: 08:00 - 20:00; Vasárnap: 08:00 - 18:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://kumania.hu/kapcsolat",
            "https://www.openstreetmap.org/search?query=Kum%C3%A1nia%20Kis%C3%BAjsz%C3%A1ll%C3%A1s"
        ],
        lastVerified: "2026-05-14"
    }],
    ["akacliget-gyogy-es-strandfurdo", {
        address: "5300 Karcag, Fürdő u. 3.",
        lat: 47.3222992,
        lon: 20.9094257,
        phone: "+36 59 312 353",
        website: "https://akacligetfurdo.hu",
        openingHours: "Hétfő: 06:00 - 20:00; Kedd: 06:00 - 20:00; Szerda: 06:00 - 20:00; Csütörtök: 06:00 - 20:00; Péntek: 06:00 - 20:00; Szombat: 06:00 - 20:00; Vasárnap: 06:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://akacligetfurdo.hu",
            "https://www.openstreetmap.org/search?query=Ak%C3%A1cliget%20Karcag"
        ],
        lastVerified: "2026-05-14"
    }],
    ["tiszafuredi-gyogyfurdo", {
        name: "Tiszafüredi Thermal Strand- és Gyógyfürdő",
        address: "5350 Tiszafüred, Poroszlói út 2.",
        lat: 47.626383,
        lon: 20.7526579,
        phone: "+36 20 267 9144",
        website: "https://www.thermal-camping.hu/szolgaltatas/thermal-strand-es-gyogyfurdo",
        openingHours: "Hétfő: 10:00 - 18:00; Kedd: 10:00 - 18:00; Szerda: 10:00 - 18:00; Csütörtök: 10:00 - 18:00; Péntek: 10:00 - 18:00; Szombat: 10:00 - 18:00; Vasárnap: 10:00 - 18:00",
        price: 2750,
        priceLabel: "2750 Ft",
        priceMin: 2750,
        priceMax: 2750,
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.thermal-camping.hu/szolgaltatas/thermal-strand-es-gyogyfurdo",
            "https://www.furdoszovetseg.hu/furdo/tiszafuredi-thermal-strand-es-gyogyfurdo/",
            "https://www.openstreetmap.org/search?query=5350%20Tiszaf%C3%BCred%20Poroszl%C3%B3i%20%C3%BAt%202"
        ],
        lastVerified: "2026-05-15"
    }],
    ["berekfurdoi-gyogyfurdo", {
        name: "Berekfürdői Gyógy- és Strandfürdő",
        address: "5309 Berekfürdő, Berek tér 11.",
        lat: 47.3867154,
        lon: 20.8407985,
        phone: "+36 59 319 302",
        website: "https://furdo.berekfurdo.hu",
        openingHours: "Hétfő: 08:00 - 20:00; Kedd: 08:00 - 20:00; Szerda: 08:00 - 20:00; Csütörtök: 08:00 - 20:00; Péntek: 08:00 - 20:00; Szombat: 08:00 - 20:00; Vasárnap: 08:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://furdo.berekfurdo.hu/kapcsolat/",
            "https://furdo.berekfurdo.hu/nyitvatartas/",
            "https://www.openstreetmap.org/search?query=Berekf%C3%BCrd%C5%91i%20Gy%C3%B3gy-%20%C3%A9s%20Strandf%C3%BCrd%C5%91%20Berek%20t%C3%A9r%2011"
        ],
        lastVerified: "2026-05-14"
    }],
    ["aquaticum-spa-debreceni-gyogyfurdo", {
        name: "Aquaticum Debrecen Termálfürdő",
        address: "4032 Debrecen, Nagyerdei park 1.",
        lat: 47.5522379,
        lon: 21.6297831,
        phone: "+36 52 514 174",
        website: "https://www.aquaticum.hu",
        openingHours: "Hétfő: 07:00 - 21:00; Kedd: 07:00 - 21:00; Szerda: 07:00 - 21:00; Csütörtök: 07:00 - 21:00; Péntek: 07:00 - 21:00; Szombat: 07:00 - 21:00; Vasárnap: 07:00 - 21:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.aquaticum.hu/hu/termalfurdo",
            "https://www.aquaticum.hu/hu/spa/arak-nyitvatartas",
            "https://www.aquaticum.hu/hu/kapcsolat",
            "https://www.openstreetmap.org/search?query=Aquaticum%20Debrecen%20Nagyerdei%20park%201"
        ],
        lastVerified: "2026-05-15"
    }],
    ["hungarospa-gyogyfurdo", {
        name: "Hungarospa Hajdúszoboszló Gyógyfürdő",
        address: "4200 Hajdúszoboszló, Szent István park 1-3.",
        lat: 47.4537994,
        lon: 21.3967645,
        phone: "+36 52 558 558",
        website: "https://www.hungarospa.hu/gyogyfurdo",
        openingHours: "Hétfő: 07:00 - 19:00; Kedd: 07:00 - 19:00; Szerda: 07:00 - 19:00; Csütörtök: 07:00 - 19:00; Péntek: 07:00 - 19:00; Szombat: 07:00 - 19:00; Vasárnap: 07:00 - 19:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.hungarospa.hu/kapcsolat",
            "https://www.hungarospa.hu/gyogyfurdo",
            "https://www.openstreetmap.org/search?query=Hungarospa%20Hajd%C3%BAszoboszl%C3%B3"
        ],
        lastVerified: "2026-05-14"
    }],
    ["hotel-beke-gyogyszallo", {
        name: "Hunguest Hotel Béke Gyógyászat",
        address: "4200 Hajdúszoboszló, Mátyás király sétány 10.",
        lat: 47.4528751,
        lon: 21.4040928,
        phone: "+36 52 273 274",
        website: "https://www.hunguesthotels.hu/hu/hotel/hajduszoboszlo/hunguest_hotel_beke/",
        openingHours: "Hétfő: 10:00 - 20:00; Kedd: 10:00 - 20:00; Szerda: 10:00 - 20:00; Csütörtök: 10:00 - 20:00; Péntek: 10:00 - 20:00; Szombat: 10:00 - 20:00; Vasárnap: 10:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.hunguesthotels.hu/hu/hotel/hajduszoboszlo/hunguest_hotel_beke/",
            "https://www.hunguesthotels.hu/hu/hotel/hajduszoboszlo/hunguest_hotel_beke/beke_thermal_spa/",
            "https://www.openstreetmap.org/search?query=Hotel%20B%C3%A9ke%20Hajd%C3%BAszoboszl%C3%B3%20M%C3%A1ty%C3%A1s%20kir%C3%A1ly%20s%C3%A9t%C3%A1ny%2010"
        ],
        lastVerified: "2026-05-15"
    }],
    ["puspokladanyi-gyogyfurdo", {
        name: "Sárrét Kincse Püspökladányi Gyógy- és Strandfürdő",
        address: "4150 Püspökladány, Petőfi u. 62.",
        lat: 47.3203569,
        lon: 21.1016424,
        phone: "+36 54 450 946",
        website: "https://sarretkincse.hu",
        openingHours: "Hétfő: 08:00 - 18:00; Kedd: 08:00 - 18:00; Szerda: 08:00 - 18:00; Csütörtök: 08:00 - 18:00; Péntek: 08:00 - 19:00; Szombat: 10:00 - 19:00; Vasárnap: 10:00 - 19:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.sarretkincse.hu/kapcsolat",
            "https://www.sarretkincse.hu/nyitvatartas",
            "https://www.openstreetmap.org/search?query=P%C3%BCsp%C3%B6klad%C3%A1nyi%20Gy%C3%B3gyf%C3%BCrd%C5%91"
        ],
        lastVerified: "2026-05-14"
    }],
    ["kamilla-gyogy-termal-es-strandfurdo", {
        name: "Kamilla Gyógyfürdő Balmazújváros",
        address: "4060 Balmazújváros, Kastélykert u. 1-3.",
        lat: 47.6127489,
        lon: 21.3460109,
        phone: "+36 52 821 400",
        website: "https://www.kamillafurdo.com",
        openingHours: "Hétfő: 09:00 - 20:00; Kedd: 09:00 - 20:00; Szerda: 09:00 - 20:00; Csütörtök: 09:00 - 20:00; Péntek: 09:00 - 20:00; Szombat: 09:00 - 20:00; Vasárnap: 09:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.kamillafurdo.com",
            "https://www.kamillafurdo.com/nyitvatartas/",
            "https://www.openstreetmap.org/search?query=Kamilla%20Gy%C3%B3gyf%C3%BCrd%C5%91%20Balmaz%C3%BAjv%C3%A1ros%20Kast%C3%A9lykert%20utca%201-3"
        ],
        lastVerified: "2026-05-15"
    }],
    ["hajdunanasi-gyogyfurdo", {
        name: "Hajdúnánási Gyógyfürdő",
        address: "4080 Hajdúnánás, Fürdő u. 7.",
        lat: 47.8331385,
        lon: 21.415538,
        phone: "+36 30 503 0244",
        website: "https://www.nanasfurdo.hu",
        openingHours: "Hétfő: 09:00 - 18:45; Kedd: 09:00 - 18:45; Szerda: 09:00 - 19:45; Csütörtök: 09:00 - 19:45; Péntek: 09:00 - 19:45; Szombat: 09:00 - 19:45; Vasárnap: 09:00 - 19:45",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.nanasfurdo.hu",
            "https://termalonline.hu/hajdunanasi-termalfurdo-nyitva-tartas",
            "https://www.openstreetmap.org/search?query=Hajd%C3%BAn%C3%A1n%C3%A1s%20Gy%C3%B3gyf%C3%BCrd%C5%91"
        ],
        lastVerified: "2026-05-15"
    }],
    ["varosi-gyogyfurdo", {
        name: "Kabai Városi Gyógyfürdő",
        address: "4183 Kaba, Rákóczi u. 65.",
        lat: 47.35498,
        lon: 21.275524,
        phone: "+36 54 460 546",
        website: "https://kaba.hu/gyogyfurdo/",
        openingHours: "Hétfő: zárva; Kedd: 12:00 - 19:00; Szerda: 12:00 - 19:00; Csütörtök: 12:00 - 19:00; Péntek: 12:00 - 19:00; Szombat: 12:00 - 19:00; Vasárnap: 12:00 - 19:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://kaba.hu/gyogyfurdo/",
            "https://kirandulastervezo.hu/latnivalo/kaba/varosi-gyogyfurdo",
            "https://kaba.cylex.hu/ceg-info/kabai-v%C3%A1rosi-strand-%C3%A9s-gy%C3%B3gyf%C3%BCrd%C5%91-1113085.html"
        ],
        lastVerified: "2026-05-14"
    }],
    ["nadudvari-gyogyfurdo", {
        name: "Nádudvari Termál- és Gyógyfürdő",
        address: "4181 Nádudvar, Ady Endre u. 2-4.",
        lat: 47.429967,
        lon: 21.160473,
        phone: "+36 54 527 095",
        website: "https://tvgnadudvar.hu/letesitmenyek/gyogyfurdo/",
        openingHours: "Hétfő: zárva; Kedd: zárva; Szerda: zárva; Csütörtök: zárva; Péntek: 11:00 - 19:00; Szombat: 11:00 - 19:00; Vasárnap: 11:00 - 19:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://tvgnadudvar.hu/letesitmenyek/gyogyfurdo/",
            "https://kirandulastervezo.hu/latnivalo/nadudvar/nadudvari-termal-es-strandfurdo",
            "https://www.eletetazeveknek.hu/partnereink/sport-szabadido/nadudvari-termal-es-gyogyfurdo",
            "https://xn--ndudvar-hwa.cylex.hu/ceg-info/n%C3%A1dudvari-strandf%C3%BCrd%C5%91-885069.html"
        ],
        lastVerified: "2026-05-15"
    }],
    ["bocskai-strand-es-gyogyfurdo", {
        name: "Bocskai Strand- és Gyógyfürdő",
        address: "4220 Hajdúböszörmény, Uzsok tér 1.",
        lat: 47.6823243,
        lon: 21.500858,
        phone: "+36 52 219 555",
        website: "https://bocskaitermal.hu",
        openingHours: "Hétfő: 09:00 - 20:00; Kedd: 09:00 - 20:00; Szerda: 09:00 - 20:00; Csütörtök: 09:00 - 20:00; Péntek: 09:00 - 20:00; Szombat: 09:00 - 20:00; Vasárnap: 09:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://bocskaitermal.hu/furdo/kapcsolat",
            "https://bocskaitermal.hu/termalfurdo/gyogyfurdo-nyitva/",
            "https://www.openstreetmap.org/search?query=Bocskai%20Strand%20Hajd%C3%BAb%C3%B6sz%C3%B6rm%C3%A9ny"
        ],
        lastVerified: "2026-05-14"
    }],
    ["varosi-gyogy-es-strandfurdo", {
        name: "Csongrádi Gyógyfürdő és Uszoda",
        address: "6640 Csongrád, Dob u. 3-5.",
        lat: 46.7096778,
        lon: 20.1452097,
        phone: "+36 63 850 900",
        website: "https://csongradfurdo.hu",
        openingHours: "Hétfő: 06:00 - 20:00; Kedd: 06:00 - 20:00; Szerda: 06:00 - 20:00; Csütörtök: 06:00 - 20:00; Péntek: 06:00 - 21:00; Szombat: 08:00 - 21:00; Vasárnap: 08:00 - 21:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://csongradfurdo.hu/kapcsolat/",
            "https://csongradfurdo.hu/uj-nyitvatartas/",
            "https://cs3.hu/2026/04/23/zajlik-az-eves-karbantartas-a-csongradi-uszodaban/",
            "https://www.openstreetmap.org/search?query=Csongr%C3%A1di%20Gy%C3%B3gyf%C3%BCrd%C5%91"
        ],
        lastVerified: "2026-05-15"
    }],
    ["hagymatikum-gyogyfurdo", {
        name: "Hagymatikum Gyógyfürdő",
        address: "6900 Makó, Makovecz tér 6.",
        lat: 46.2153036,
        lon: 20.4731404,
        phone: "+36 62 511 220",
        website: "https://hagymatikum.hu",
        openingHours: "Hétfő: 09:00 - 20:00; Kedd: 09:00 - 20:00; Szerda: 09:00 - 20:00; Csütörtök: 09:00 - 20:00; Péntek: 09:00 - 22:00; Szombat: 09:00 - 22:00; Vasárnap: 09:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://hagymatikum.hu/kapcsolat/",
            "https://hagymatikum.hu/nyitvatartas/",
            "https://www.openstreetmap.org/search?query=Hagymatikum%20Mak%C3%B3%20Makovecz%20t%C3%A9r%206"
        ],
        lastVerified: "2026-05-14"
    }],
    ["szent-erzsebet-gyogyfurdo", {
        name: "Szent Erzsébet Mórahalmi Gyógyfürdő",
        address: "6782 Mórahalom, Szent László park 4.",
        lat: 46.218085,
        lon: 19.886994,
        phone: "+36 62 281 039",
        website: "https://erzsebetfurdo.morahalom.hu/hu",
        openingHours: "Hétfő: 08:00 - 20:00; Kedd: 08:00 - 20:00; Szerda: 08:00 - 20:00; Csütörtök: 08:00 - 22:00; Péntek: 08:00 - 22:00; Szombat: 08:00 - 22:00; Vasárnap: 08:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://erzsebetfurdo.morahalom.hu/hu/kapcsolat",
            "https://erzsebetfurdo.morahalom.hu/hu/furdo-nyitva-tartas",
            "https://www.openstreetmap.org/search?query=Szent%20Erzs%C3%A9bet%20Gy%C3%B3gyf%C3%BCrd%C5%91%20M%C3%B3rahalom"
        ],
        lastVerified: "2026-05-14"
    }],
    ["anna-gyogy-termal-es-elmenyfurdo", {
        name: "Anna Fürdő",
        address: "6720 Szeged, Tisza Lajos krt. 24.",
        lat: 46.2559202,
        lon: 20.1492698,
        phone: "+36 62 553 333",
        website: "https://www.szegedsport.hu/letesitmenyek/anna-furdo",
        openingHours: "Hétfő: 06:00 - 20:00; Kedd: 06:00 - 20:00; Szerda: 06:00 - 20:00; Csütörtök: 06:00 - 20:00; Péntek: 06:00 - 20:00; Szombat: 07:15 - 19:00; Vasárnap: 07:15 - 19:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.szegedsport.hu/kapcsolat?letesitmeny=anna-furdo",
            "https://www.szegedsport.hu/nyitvatartas",
            "https://www.openstreetmap.org/search?query=Anna%20F%C3%BCrd%C5%91%20Szeged"
        ],
        lastVerified: "2026-05-14"
    }],
    ["napfenyfurdo-aquapolis", {
        name: "Napfényfürdő Aquapolis Szeged",
        address: "6726 Szeged, Torontál tér 6.",
        lat: 46.25140625398058,
        lon: 20.159415421521206,
        phone: "+36 62 566 466",
        website: "https://www.napfenyfurdoaquapolis.com",
        openingHours: "Hétfő: 07:00 - 19:00; Kedd: 07:00 - 19:00; Szerda: 07:00 - 19:00; Csütörtök: 07:00 - 19:00; Péntek: 07:00 - 20:00; Szombat: 07:00 - 20:00; Vasárnap: 07:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.napfenyfurdoaquapolis.com/hu/kapcsolat/",
            "https://www.napfenyfurdoaquapolis.com/hu/nyitvatartas/",
            "https://www.openstreetmap.org/search?query=Napf%C3%A9nyf%C3%BCrd%C5%91%20Aquapolis"
        ],
        lastVerified: "2026-05-14"
    }],
    ["szentesi-gyogyfurdo", {
        name: "Szentesi Termál Gyógyfürdő",
        address: "6600 Szentes, Ady E. u. 44.",
        lat: 46.6590088,
        lon: 20.2558028,
        phone: "+36 63 313 766",
        website: "https://www.szentes.hu/mult/turizmus/sport/termal-gyogyfurdo/",
        openingHours: "Hétfő: 08:00 - 16:00; Kedd: 08:00 - 20:00; Szerda: 08:00 - 20:00; Csütörtök: 08:00 - 20:00; Péntek: 08:00 - 20:00; Szombat: 09:00 - 20:00; Vasárnap: 09:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.szentes.hu/mult/turizmus/sport/termal-gyogyfurdo/",
            "https://visitszentes.hu/venue/termal-gyogyfurdo/",
            "https://www.openstreetmap.org/search?query=Term%C3%A1l%20Gy%C3%B3gyf%C3%BCrd%C5%91%20Szentes%20Ady%20Endre%20utca%2044"
        ],
        lastVerified: "2026-05-14"
    }],
    ["borbala-gyogyfurdo", {
        name: "Borbála Gyógyfürdő Algyő",
        address: "6750 Algyő, Sport u. 9.",
        lat: 46.32654,
        lon: 20.20042,
        phone: "+36 20 374 5770",
        website: "https://borbalafurdo.hu",
        openingHours: "Hétfő: 08:00 - 20:00; Kedd: 08:00 - 20:00; Szerda: 08:00 - 20:00; Csütörtök: 08:00 - 20:00; Péntek: 08:00 - 20:00; Szombat: 08:00 - 20:00; Vasárnap: 08:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://borbalafurdo.hu/kapcsolat/",
            "https://www.openstreetmap.org/search?query=Algy%C5%91%20Sport%20utca%209"
        ],
        lastVerified: "2026-05-14"
    }],
    ["demjeni-thermal-spa", {
        name: "Demjéni Piramis-Fürdő és Üdülőpark",
        address: "3395 Demjén, Tölgyfa u.",
        lat: 47.8412813,
        lon: 20.331803,
        phone: "+36 70 943 5855",
        website: "https://piramispihenopark.hu",
        openingHours: "Hétfő: 10:00 - 20:00; Kedd: 10:00 - 20:00; Szerda: 10:00 - 20:00; Csütörtök: 10:00 - 20:00; Péntek: 10:00 - 20:00; Szombat: 10:00 - 20:00; Vasárnap: 10:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://piramispihenopark.hu",
            "https://www.openstreetmap.org/search?query=Demj%C3%A9n%20T%C3%B6lgyfa%20utca%201"
        ],
        lastVerified: "2026-05-14"
    }],
    ["varosi-egri-termalfurdo", {
        name: "Egri Termál- és Strandfürdő",
        address: "3300 Eger, Petőfi tér 7.",
        lat: 47.8986382,
        lon: 20.3808831,
        phone: "+36 36 510 558",
        website: "https://termalfurdo.egertermal.hu",
        openingHours: "Hétfő: 09:00 - 19:00; Kedd: 09:00 - 19:00; Szerda: 09:00 - 19:00; Csütörtök: 09:00 - 19:00; Péntek: 09:00 - 19:00; Szombat: 09:00 - 19:00; Vasárnap: 09:00 - 19:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://termalfurdo.egertermal.hu",
            "https://termalfurdo.egertermal.hu/nyitvatartas",
            "https://www.openstreetmap.org/search?query=Eger%20Pet%C5%91fi%20t%C3%A9r%207"
        ],
        lastVerified: "2026-05-14"
    }],
    ["saliris-resort-spa-gyogyfurdo", {
        name: "Saliris Resort Gyógy és Wellness Fürdő",
        address: "3394 Egerszalók, Forrás u. 6.",
        lat: 47.8540082,
        lon: 20.3356255,
        phone: "+36 36 688 600",
        website: "https://www.salirisfurdo.hu",
        openingHours: "Hétfő: 10:00 - 20:00; Kedd: 10:00 - 20:00; Szerda: 10:00 - 20:00; Csütörtök: 10:00 - 20:00; Péntek: 10:00 - 21:00; Szombat: 10:00 - 21:00; Vasárnap: 10:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.salirisfurdo.hu/nyitvatartas",
            "https://www.hunguesthotels.hu/hu/hotel/egerszalok/hunguest_saliris/hunguest_saliris/",
            "https://www.openstreetmap.org/search?query=Saliris%20Resort%20Spa%20Conference%20Hotel"
        ],
        lastVerified: "2026-05-15"
    }],
    ["szendioxid-gyogygazfurdo-mofetta", {
        name: "Mátraderecskei Széndioxid Gyógygázfürdő",
        address: "3246 Mátraderecske, Mátyás király u. 19/A.",
        lat: 47.9518079,
        lon: 20.0866224,
        phone: "+36 36 576 200",
        website: "https://www.mofetta.info",
        openingHours: "Hétfő: 07:00 - 16:00; Kedd: 07:00 - 16:00; Szerda: 07:00 - 16:00; Csütörtök: 07:00 - 16:00; Péntek: 07:00 - 16:00; Szombat: 07:00 - 13:00; Vasárnap: 07:00 - 10:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://matraderecske.hu/mofetta/",
            "https://www.mofetta.info",
            "https://www.openstreetmap.org/search?query=M%C3%A1traderecske%20M%C3%A1ty%C3%A1s%20Kir%C3%A1ly%20utca%2019%2Fa"
        ],
        lastVerified: "2026-05-14"
    }],
    ["bukkszek-gyogy-es-strandfurdo", {
        name: "Bükkszéki Gyógy- és Strandfürdő",
        address: "3335 Bükkszék, Fürdő út 10.",
        lat: 47.9944647,
        lon: 20.1746903,
        phone: "+36 30 500 3437",
        website: "https://bukkszekfurdo.hu",
        openingHours: "Hétfő: 09:00 - 19:00; Kedd: 09:00 - 19:00; Szerda: 09:00 - 19:00; Csütörtök: 09:00 - 19:00; Péntek: 09:00 - 22:00; Szombat: 09:00 - 22:00; Vasárnap: 09:00 - 19:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://bukkszekfurdo.hu",
            "https://bukkszekfurdo.hu/furdohaz-nyitvatartas",
            "https://www.openstreetmap.org/search?query=B%C3%BCkksz%C3%A9k%20F%C3%BCrd%C5%91%20%C3%BAt%2010"
        ],
        lastVerified: "2026-05-14"
    }],
    ["hullam-uszoda-strand-es-gyogyfurdo", {
        name: "Hullámfürdő",
        address: "7623 Pécs, Szendrey Júlia u. 7.",
        lat: 46.0716343,
        lon: 18.2201925,
        phone: "+36 72 512 936",
        website: "https://www.psnzrt.hu/hullamfurdo/",
        openingHours: "Hétfő: 09:00 - 19:00; Kedd: 09:00 - 19:00; Szerda: 09:00 - 19:00; Csütörtök: 09:00 - 19:00; Péntek: 09:00 - 19:00; Szombat: 09:00 - 19:00; Vasárnap: 09:00 - 19:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://pecs.hu/en/hullamfurdo/",
            "https://www.psnzrt.hu/abay-nemes-oszkar-sportuszoda/",
            "https://www.openstreetmap.org/search?query=Hull%C3%A1mf%C3%BCrd%C5%91%20P%C3%A9cs%20Szendrey%20J%C3%BAlia%20utca%207"
        ],
        lastVerified: "2026-05-15"
    }],
    ["eva-gyogyhaz", {
        name: "Érted-Veled Baranyában Alapítvány Éva Gyógyház",
        address: "7632 Pécs, Testvérvárosok tere 2/1.",
        lat: 46.0393401,
        lon: 18.2159662,
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.magyarkozlony.hu/hivatalos-lapok/2965ccafe563b6e1ce07d2678fd49abfb7bcc396/dokumentumok/9160ecaefe5111c8bc0d7c56bef8a9295b15a155/letoltes",
            "https://www.openstreetmap.org/search?query=7632%20P%C3%A9cs%20Testv%C3%A9rv%C3%A1rosok%20tere%202%2F1"
        ],
        reviewExemptions: ["website", "phone", "openingHours", "price", "rating"],
        lastVerified: "2026-05-14"
    }],
    ["barathegyi-gyogyhaz-gyogyfurdo", {
        address: "7720 Pécsvárad, Várkert köz 10.",
        lat: 46.1573813,
        lon: 18.4087036,
        phone: "+36 72 465 545",
        website: "https://barathegyigyogyhaz.hu",
        openingHours: "Hétfő: 06:00 - 19:00; Kedd: 06:00 - 19:00; Szerda: 06:00 - 19:00; Csütörtök: 06:00 - 19:00; Péntek: 06:00 - 19:00; Szombat: 06:00 - 19:00; Vasárnap: 06:00 - 19:00",
        priceLabel: "Egyedi ajánlat alapján",
        rating: 4.5,
        ratingLabel: "4.5",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://barathegyigyogyhaz.hu/contact/",
            "https://barathegyigyogyhaz.hu/gyogyhaz/",
            "https://xn--pcsvrad-kwa2e.cylex.hu/ceg-info/bar%C3%A1thegyi-gy%C3%B3gyh%C3%A1z-47504.html",
            "https://www.openstreetmap.org/search?query=7720%20P%C3%A9csv%C3%A1rad%20V%C3%A1rkert%20k%C3%B6z%2010"
        ],
        lastVerified: "2026-05-15"
    }],
    ["harkanyi-gyogy-es-strandfurdo", {
        name: "Harkányi Gyógy- és Strandfürdő",
        address: "7815 Harkány, Kossuth Lajos u. 7.",
        lat: 45.8518077,
        lon: 18.238444,
        phone: "+36 72 580 830",
        website: "https://harkanyfurdo.hu",
        openingHours: "Hétfő: 10:00 - 18:00; Kedd: 10:00 - 18:00; Szerda: 10:00 - 18:00; Csütörtök: 10:00 - 18:00; Péntek: 10:00 - 18:00; Szombat: 10:00 - 18:00; Vasárnap: 10:00 - 18:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://harkanyfurdo.hu/impresszum",
            "https://harkanyfurdo.hu/nyitvatartas",
            "https://www.openstreetmap.org/search?query=Hark%C3%A1nyi%20Gy%C3%B3gy-%20%C3%A9s%20Strandf%C3%BCrd%C5%91"
        ],
        lastVerified: "2026-05-15"
    }],
    ["termal-rehabilitacios-centrum", {
        name: "PTE KK Harkányi Termál Rehabilitációs Kórház",
        address: "7815 Harkány, Zsigmondy sétány 1.",
        lat: 45.8505169,
        lon: 18.239864,
        phone: "+36 72 580 943",
        website: "https://kk.pte.hu/hu/klinikai-kozpont-betegellato-egysegek/korhazi-betegellato-egysegek/harkanyi-termal-rehabilitacios",
        addressVerified: true,
        coordinatesVerified: true,
        openingHours: "Hétfő: 00:00 - 24:00; Kedd: 00:00 - 24:00; Szerda: 00:00 - 24:00; Csütörtök: 00:00 - 24:00; Péntek: 00:00 - 24:00; Szombat: 00:00 - 24:00; Vasárnap: 00:00 - 24:00",
        priceLabel: "NEAK/beutaló alapján",
        sourceUrls: [
            "https://kk.pte.hu/hu/klinikai-kozpont-betegellato-egysegek/korhazi-betegellato-egysegek/harkanyi-termal-rehabilitacios",
            "https://magyarvelemeny.com/korhaz/harkany/zsigmondy-vilmos-harkanyi-gyog/",
            "https://www.openstreetmap.org/search?query=7815%20Hark%C3%A1ny%20Zsigmondy%20s%C3%A9t%C3%A1ny%201"
        ],
        reviewExemptions: ["rating"],
        lastVerified: "2026-05-15"
    }],
    ["szigetvari-gyogyfurdo", {
        address: "7900 Szigetvár, Tinódi u. 1/1.",
        lat: 46.0515933,
        lon: 17.8011935,
        phone: "+36 73 510 485",
        website: "https://www.szigetvarigyogyfurdo.hu",
        openingHours: "Hétfő: 09:00 - 18:00; Kedd: 09:00 - 18:00; Szerda: 09:00 - 18:00; Csütörtök: 09:00 - 18:00; Péntek: 09:00 - 18:00; Szombat: 09:00 - 18:00; Vasárnap: 09:00 - 18:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.szigetvarigyogyfurdo.hu/",
            "https://www.szigetvarigyogyfurdo.hu/kapcsolat",
            "https://www.openstreetmap.org/search?query=Szigetv%C3%A1ri%20Gy%C3%B3gyf%C3%BCrd%C5%91%20Tin%C3%B3di%20u.%201%2F1"
        ],
        lastVerified: "2026-05-15"
    }],
    ["barcsi-gyogyfurdo", {
        address: "7570 Barcs, Május 1. u. 2.",
        lat: 45.9592215,
        lon: 17.4502522,
        phone: "+36 82 565 500",
        website: "https://www.gyogyfurdo-barcs.hu",
        openingHours: "Hétfő: 10:00 - 20:00; Kedd: 10:00 - 20:00; Szerda: 10:00 - 20:00; Csütörtök: 10:00 - 20:00; Péntek: 10:00 - 20:00; Szombat: 09:00 - 20:00; Vasárnap: 09:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.gyogyfurdo-barcs.hu/hirek",
            "https://www.openstreetmap.org/search?query=Barcsi%20Gy%C3%B3gyf%C3%BCrd%C5%91%20M%C3%A1jus%201.%20u.%202"
        ],
        lastVerified: "2026-05-15"
    }],
    ["csokonyavisontai-gyogyfurdo", {
        name: "Csokonya Thermal",
        address: "7555 Csokonyavisonta, Fürdő tér 1.",
        lat: 46.1062246,
        lon: 17.4369927,
        phone: "+36 70 385 0889",
        website: "https://www.csokonyathermal.hu",
        openingHours: "Hétfő: 09:00 - 19:00; Kedd: 09:00 - 19:00; Szerda: 09:00 - 19:00; Csütörtök: 09:00 - 19:00; Péntek: 09:00 - 19:00; Szombat: 09:00 - 19:00; Vasárnap: 09:00 - 19:00",
        priceLabel: "3990 Ft",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.csokonyathermal.hu/kapcsolat",
            "https://www.csokonyathermal.hu/gyogyfurdo-arak",
            "https://www.openstreetmap.org/search?query=Csokonya%20Thermal%20F%C3%BCrd%C5%91%20t%C3%A9r%201"
        ],
        lastVerified: "2026-05-15"
    }],
    ["igali-gyogyfurdo", {
        address: "7275 Igal, Rákóczi tér 30.",
        lat: 46.5420475,
        lon: 17.9436869,
        phone: "+36 70 338 6446",
        website: "https://igalfurdo.hu",
        openingHours: "Hétfő: 09:00 - 18:00; Kedd: 09:00 - 18:00; Szerda: 09:00 - 18:00; Csütörtök: 09:00 - 18:00; Péntek: 09:00 - 18:00; Szombat: 09:00 - 19:00; Vasárnap: 09:00 - 19:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://igalfurdo.hu/contact",
            "https://igalfurdo.hu/nyitvatartas-arak",
            "https://www.openstreetmap.org/search?query=Igali%20Gy%C3%B3gyf%C3%BCrd%C5%91%20R%C3%A1k%C3%B3czi%20t%C3%A9r%2030"
        ],
        lastVerified: "2026-05-15"
    }],
    ["kaposvari-gyogyfurdo", {
        name: "Virágfürdő Kaposvár",
        address: "7400 Kaposvár, Csík Ferenc sétány 1.",
        lat: 46.3500522,
        lon: 17.8000613,
        phone: "+36 82 321 044",
        website: "https://www.viragfurdo.hu",
        openingHours: "Hétfő: 09:00 - 20:00; Kedd: 09:00 - 20:00; Szerda: 09:00 - 20:00; Csütörtök: 09:00 - 20:00; Péntek: 09:00 - 20:00; Szombat: 09:00 - 20:00; Vasárnap: 09:00 - 20:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.viragfurdo.hu/kapcsolat",
            "https://www.viragfurdo.hu/nyitvatartas",
            "https://www.openstreetmap.org/search?query=Vir%C3%A1gf%C3%BCrd%C5%91%20Kaposv%C3%A1r%20Cs%C3%ADk%20Ferenc%20s%C3%A9t%C3%A1ny%201"
        ],
        lastVerified: "2026-05-15"
    }],
    ["nagyatadi-termal-es-gyogyfurdo", {
        address: "7500 Nagyatád, Széchenyi tér 11.",
        lat: 46.2287865,
        lon: 17.3645652,
        phone: "+36 82 351 802",
        website: "https://nagyatad.hu/turizmus/nagyatadi-furdok/",
        openingHours: "Hétfő: 08:00 - 18:00; Kedd: 08:00 - 18:00; Szerda: 08:00 - 18:00; Csütörtök: 08:00 - 18:00; Péntek: 08:00 - 18:00; Szombat: 08:00 - 18:00; Vasárnap: 08:00 - 18:00",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://nagyatad.hu/turizmus/nagyatadi-furdok/",
            "https://www.openstreetmap.org/search?query=Nagyat%C3%A1di%20Term%C3%A1l-%20%C3%A9s%20Gy%C3%B3gyf%C3%BCrd%C5%91%20Sz%C3%A9chenyi%20t%C3%A9r%2011"
        ],
        lastVerified: "2026-05-15"
    }],
    ["kalocsa-csajda-uszoda-es-gyogyfurdo", {
        address: "6300 Kalocsa, Csajda u. 1.",
        lat: 46.5325371,
        lon: 18.9894075,
        phone: "+36 78 461 075",
        website: "https://www.kalocsavagyon.hu/termekeink-szolgaltatasaink/uszoda",
        addressVerified: true,
        coordinatesVerified: true,
        statusVerified: true,
        status: "temporarily_closed",
        closedNote: "Felújítás miatt zárva. Várható nyitás 2027. augusztus.",
        openingHours: "",
        sourceUrls: [
            "https://www.kalocsavagyon.hu/termekeink-szolgaltatasaink/uszoda",
            "https://www.kalocsavagyon.hu/csajda-gyogyfurdo-energetikai-fejlesztese/",
            "https://www.openstreetmap.org/search?query=6300%20Kalocsa%20Csajda%20utca%201"
        ],
        lastVerified: "2026-05-14"
    }],
    ["racz-gyogyfurdo", {
        name: "Rác fürdő",
        address: "1013 Budapest, Hadnagy u. 8-10.",
        lat: 47.4905615,
        lon: 19.0433271,
        website: "https://www.budapestgyogyfurdoi.hu/informaciok-a-rac-furdorol",
        status: "closed",
        closedNote: "Jelenleg nem üzemel.",
        openingHours: "",
        addressVerified: true,
        coordinatesVerified: true,
        statusVerified: true,
        medicalIndications: "",
        indications: [],
        description: "Jelenleg nem üzemel.",
        sourceUrls: [
            "https://www.budapestgyogyfurdoi.hu/informaciok-a-rac-furdorol",
            "https://www.budapestinfo.eu/furdozes/koer_utcai_uszoda",
            "https://www.openstreetmap.org/search?query=R%C3%A1c%20f%C3%BCrd%C5%91%20Budapest%20Hadnagy%20utca%208-10"
        ],
        reviewExemptions: ["phone", "price"],
        lastVerified: "2026-05-15"
    }],
    ["allami-gyogyfurdo-korhaz", {
        name: "Parádfürdői Állami Kórház",
        address: "3244 Parádfürdő, Kossuth Lajos út 221.",
        lat: 47.9262559,
        lon: 20.0597328,
        phone: "+36 36 544 800",
        website: "https://www.paradfurdo.hu",
        openingHours: "Hétfő: 00:00 - 24:00; Kedd: 00:00 - 24:00; Szerda: 00:00 - 24:00; Csütörtök: 00:00 - 24:00; Péntek: 00:00 - 24:00; Szombat: 00:00 - 24:00; Vasárnap: 00:00 - 24:00",
        priceLabel: "NEAK/beutaló alapján",
        addressVerified: true,
        coordinatesVerified: true,
        sourceUrls: [
            "https://www.paradfurdo.hu",
            "https://magyarvelemeny.com/korhaz/parad/paradfurdoi-korhaz/",
            "https://foglaljorvost.hu/paradfurdoi-allami-korhaz/",
            "https://www.openstreetmap.org/search?query=Par%C3%A1df%C3%BCrd%C5%91i%20%C3%81llami%20K%C3%B3rh%C3%A1z%20Kossuth%20Lajos%20%C3%BAt%20221"
        ],
        lastVerified: "2026-05-15"
    }]
]);

function parseCsvLine(line) {
    const cells = [];
    let current = "";
    let inQuotes = false;

    for (let i = 0; i < line.length; i += 1) {
        const char = line[i];
        const next = line[i + 1];

        if (char === '"' && next === '"') {
            current += '"';
            i += 1;
        } else if (char === '"') {
            inQuotes = !inQuotes;
        } else if (char === "," && !inQuotes) {
            cells.push(current);
            current = "";
        } else {
            current += char;
        }
    }

    cells.push(current);
    return cells.map((cell) => cell.trim());
}

function slugify(value) {
    return value
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
}

function parseCoordinates(value) {
    const match = value.match(/^N(\d+(?:\.\d+)?)\s+E(\d+(?:\.\d+)?)$/i);
    if (!match) return null;
    return {
        lat: Number(match[1]),
        lon: Number(match[2])
    };
}

function parseRating(value) {
    if (!value || value.toUpperCase() === "N/A") return null;
    const rating = Number(value.replace(",", "."));
    return Number.isFinite(rating) ? rating : null;
}

function parsePrice(value) {
    if (!value || value.toUpperCase() === "N/A") {
        return { amount: null, label: "N/A" };
    }

    if (/változó/i.test(value)) {
        return { amount: null, label: "Változó" };
    }

    const numbers = [...value.matchAll(/\d[\d\s]*/g)]
        .map((match) => Number(match[0].replace(/\s/g, "")))
        .filter(Number.isFinite);

    if (numbers.length === 0) {
        return { amount: null, label: value };
    }

    return {
        amount: numbers[0],
        min: numbers[0],
        max: numbers[1] ?? numbers[0],
        label: value
    };
}

function isPriceLike(value) {
    return /ft|változó|^n\/a$/i.test(value) || /\d/.test(value);
}

function isRatingLike(value) {
    return /^(\d+(?:[.,]\d+)?|N\/A)$/i.test(value);
}

function isStatusNote(value) {
    return /^\(.+\)$/.test(value.trim()) || /nem üzemel|zárva|felújítás/i.test(value);
}

function isWaterCompositionFragment(value) {
    return /(?:os|es|as|es)$/i.test(value.trim()) && !/,/.test(value);
}

function normalizeCounty(value) {
    return COUNTY_NAMES.get(value) ?? value;
}

function hasKnownValue(value) {
    if (value === null || value === undefined) return false;
    const normalized = String(value).trim().toLowerCase();
    return normalized !== "" && normalized !== "n/a";
}

function buildQuality(bath) {
    const verifiedFields = [];
    const needsReview = [];
    const reviewExemptions = new Set(bath.reviewExemptions ?? []);

    if (bath.addressVerified) verifiedFields.push("address");
    else needsReview.push("address");

    if (bath.coordinatesVerified) verifiedFields.push("coordinates");
    else needsReview.push("coordinates");

    if (bath.statusVerified) verifiedFields.push("status");

    if (hasKnownValue(bath.website)) verifiedFields.push("website");
    else if (!reviewExemptions.has("website")) needsReview.push("website");

    if (hasKnownValue(bath.phone)) verifiedFields.push("phone");
    else if (!reviewExemptions.has("phone")) needsReview.push("phone");

    if (hasKnownValue(bath.openingHours)) {
        verifiedFields.push("openingHours");
    } else if (bath.statusVerified && (bath.status === "closed" || bath.status === "temporarily_closed")) {
        verifiedFields.push("openingStatus");
    } else if (!reviewExemptions.has("openingHours")) {
        needsReview.push("openingHours");
    }

    if (!hasKnownValue(bath.priceLabel) && !reviewExemptions.has("price")) needsReview.push("price");
    if (bath.rating === null && !reviewExemptions.has("rating")) needsReview.push("rating");

    const dataQuality = bath.addressVerified && bath.coordinatesVerified
        ? "verified_location"
        : "imported_unverified";

    return {
        dataQuality,
        verifiedFields,
        needsReview
    };
}

function buildDescription(bath) {
    const parts = [];
    if (bath.waterComposition) parts.push(`${bath.waterComposition} gyógyvíz`);
    if (bath.medicalIndications) parts.push(`fő javallat: ${bath.medicalIndications}`);
    return parts.length ? parts.join(", ") + "." : "Magyarországi gyógyfürdő.";
}

function parseBath(row, lineNumber, warnings) {
    const coordIndex = row.findIndex((cell, index) => index >= 3 && /^N\d+(?:\.\d+)?\s+E\d+(?:\.\d+)?$/i.test(cell));
    if (coordIndex === -1) {
        warnings.push({ line: lineNumber, type: "missing_coordinates", row });
        return null;
    }

    const [sourceCounty, settlement, name] = row;
    const coords = parseCoordinates(row[coordIndex]);
    const address = row.slice(3, coordIndex).join(", ").replace(/\s+,/g, ",").trim();
    const tail = row.slice(coordIndex + 1).map((cell) => cell.trim()).filter(Boolean);

    let rating = null;
    if (tail.length && isRatingLike(tail[tail.length - 1])) {
        rating = parseRating(tail.pop());
    } else {
        warnings.push({ line: lineNumber, type: "missing_or_unrecognized_rating", name, value: tail[tail.length - 1] ?? "" });
    }

    let price = { amount: null, label: "" };
    if (tail.length && isPriceLike(tail[tail.length - 1])) {
        price = parsePrice(tail.pop());
    } else {
        warnings.push({ line: lineNumber, type: "missing_or_unrecognized_price", name, value: tail[tail.length - 1] ?? "" });
    }

    let medicalIndications = tail.length > 1 ? tail.pop() : "";

    if (medicalIndications && isStatusNote(medicalIndications)) {
        warnings.push({ line: lineNumber, type: "status_note_in_medical_indications", name, value: medicalIndications });
        medicalIndications = "";
    } else if (medicalIndications && isWaterCompositionFragment(medicalIndications)) {
        warnings.push({ line: lineNumber, type: "water_composition_reclassified", name, value: medicalIndications });
        tail.push(medicalIndications);
        medicalIndications = "";
    }

    const waterComposition = tail.join(", ");
    const id = slugify(name);

    const bath = {
        id,
        name,
        settlement,
        county: normalizeCounty(sourceCounty),
        sourceCounty,
        address,
        lat: coords.lat,
        lon: coords.lon,
        price: price.amount,
        priceLabel: price.label || "N/A",
        priceMin: price.min ?? null,
        priceMax: price.max ?? null,
        rating,
        ratingLabel: rating === null ? "N/A" : rating.toFixed(1),
        openingHours: "",
        status: "unknown",
        closedNote: "",
        waterComposition,
        medicalIndications,
        indications: medicalIndications
            ? medicalIndications.split(",").map((item) => item.trim()).filter(Boolean)
            : [],
        description: "",
        website: "",
        phone: "",
        sourceUrls: [],
        lastVerified: "",
        addressVerified: false,
        coordinatesVerified: false,
        statusVerified: false,
        dataQuality: "imported_unverified",
        verifiedFields: [],
        needsReview: []
    };

    const manualOverride = MANUAL_OVERRIDES.get(id) ?? {};
    Object.assign(bath, manualOverride);
    bath.description = manualOverride.description ?? buildDescription(bath);
    Object.assign(bath, buildQuality(bath));

    if (!waterComposition) warnings.push({ line: lineNumber, type: "missing_water_composition", name });
    if (!medicalIndications) warnings.push({ line: lineNumber, type: "missing_medical_indications", name });

    return bath;
}

const csv = await readFile(SOURCE_PATH, "utf8");
const lines = csv.replace(/^\uFEFF/, "").split(/\r?\n/).filter((line) => line.trim());
const [headerLine, ...dataLines] = lines;
const warnings = [];
const baths = dataLines
    .map((line, index) => parseBath(parseCsvLine(line), index + 2, warnings))
    .filter(Boolean);

const duplicateIds = baths
    .map((bath) => bath.id)
    .filter((id, index, ids) => ids.indexOf(id) !== index);

for (const duplicateId of new Set(duplicateIds)) {
    warnings.push({ type: "duplicate_id", id: duplicateId });
}

const duplicateCoordinates = new Map();
baths.forEach((bath) => {
    const key = `${bath.lat.toFixed(6)},${bath.lon.toFixed(6)}`;
    duplicateCoordinates.set(key, [...(duplicateCoordinates.get(key) ?? []), bath.id]);
});

const reviewQueue = baths
    .filter((bath) => bath.needsReview.length > 0)
    .map((bath) => ({
        id: bath.id,
        name: bath.name,
        settlement: bath.settlement,
        county: bath.county,
        dataQuality: bath.dataQuality,
        needsReview: bath.needsReview,
        lastVerified: bath.lastVerified
    }))
    .sort((a, b) => {
        if (a.dataQuality !== b.dataQuality) {
            return a.dataQuality === "imported_unverified" ? -1 : 1;
        }
        if (a.needsReview.length !== b.needsReview.length) {
            return b.needsReview.length - a.needsReview.length;
        }
        return `${a.county} ${a.settlement} ${a.name}`.localeCompare(`${b.county} ${b.settlement} ${b.name}`, "hu");
    });

const report = {
    generatedAt: new Date().toISOString(),
    source: path.relative(ROOT, SOURCE_PATH),
    header: parseCsvLine(headerLine),
    totalRows: dataLines.length,
    importedRows: baths.length,
    counties: Object.fromEntries(
        [...baths.reduce((acc, bath) => acc.set(bath.county, (acc.get(bath.county) ?? 0) + 1), new Map())]
            .sort(([a], [b]) => a.localeCompare(b, "hu"))
    ),
    missing: {
        price: baths.filter((bath) => bath.price === null).length,
        rating: baths.filter((bath) => bath.rating === null).length,
        medicalIndications: baths.filter((bath) => !bath.medicalIndications).length,
        openingHours: baths.filter((bath) => !bath.openingHours).length,
        website: baths.filter((bath) => !bath.website).length,
        phone: baths.filter((bath) => !bath.phone).length
    },
    quality: {
        verifiedLocation: baths.filter((bath) => bath.dataQuality === "verified_location").length,
        importedUnverified: baths.filter((bath) => bath.dataQuality === "imported_unverified").length,
        addressVerified: baths.filter((bath) => bath.addressVerified).length,
        coordinatesVerified: baths.filter((bath) => bath.coordinatesVerified).length,
        statusVerified: baths.filter((bath) => bath.statusVerified).length,
        reviewQueue: reviewQueue.length
    },
    duplicateCoordinates: Object.fromEntries(
        [...duplicateCoordinates.entries()]
            .filter(([, ids]) => ids.length > 1)
            .sort(([a], [b]) => a.localeCompare(b))
    ),
    reviewQueue,
    warnings
};

await mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
await writeFile(OUTPUT_PATH, JSON.stringify(baths, null, 2) + "\n");
await writeFile(REPORT_PATH, JSON.stringify(report, null, 2) + "\n");

console.log(`Imported ${baths.length}/${dataLines.length} baths`);
console.log(`Warnings: ${warnings.length}`);
console.log(`Wrote ${path.relative(ROOT, OUTPUT_PATH)}`);
console.log(`Wrote ${path.relative(ROOT, REPORT_PATH)}`);
