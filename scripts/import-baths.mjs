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
    ["kalocsa-csajda-uszoda-es-gyogyfurdo", {
        status: "temporarily_closed",
        closedNote: "Felújítás miatt zárva. Várható nyitás 2027. augusztus.",
        openingHours: ""
    }],
    ["racz-gyogyfurdo", {
        status: "closed",
        closedNote: "Jelenleg nem üzemel.",
        openingHours: "",
        medicalIndications: "",
        indications: [],
        description: "Jelenleg nem üzemel."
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
        lastVerified: ""
    };

    const manualOverride = MANUAL_OVERRIDES.get(id) ?? {};
    Object.assign(bath, manualOverride);
    bath.description = manualOverride.description ?? buildDescription(bath);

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
    warnings
};

await mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
await writeFile(OUTPUT_PATH, JSON.stringify(baths, null, 2) + "\n");
await writeFile(REPORT_PATH, JSON.stringify(report, null, 2) + "\n");

console.log(`Imported ${baths.length}/${dataLines.length} baths`);
console.log(`Warnings: ${warnings.length}`);
console.log(`Wrote ${path.relative(ROOT, OUTPUT_PATH)}`);
console.log(`Wrote ${path.relative(ROOT, REPORT_PATH)}`);
