import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const context = vm.createContext({
    document: { addEventListener() {} },
    async fetch(path) {
        return { ok: true, json: async () => JSON.parse(await readFile(new URL(path, root), 'utf8')) };
    }
});
for (const path of ['js/bath-info.js', 'js/app.js']) {
    vm.runInContext(await readFile(new URL(path, root), 'utf8'), context);
}
const info = vm.runInContext('bathInfo', context);
const sort = vm.runInContext('applySort', context);
const baths = [{ id: 'bukfurdo-thermal-spa' }, { id: 'hevizi-tofurdo' }, { id: 'akacliget-gyogy-es-strandfurdo' }];
await info.load(baths);

function quote(bath, value, overrides) {
    return { ...bath, operations: { price: { status: 'verified', verifiedAt: new Date().toISOString(), value, ...overrides } } };
}

test('a bükfürdői többáras jegynek és a nem helyi felnőttnek a saját ársávját választja', () => {
    assert.equal(info.dayTicketPrice(quote(baths[0], baths[0].dayTicketBasis.template.replace('{ár}', '6 550'))), 6550);
    assert.equal(info.dayTicketPrice(quote(baths[2], baths[2].dayTicketBasis.template.replace('{ár}', '3 200'), { amountHuf: 3200 })), 3200);
});

test('megváltozott jegytípus, bizonytalan vagy lejárt ár és félreérthető összeg nem rendezhető', () => {
    const text = baths[0].dayTicketBasis.template.replace('{ár}', '6 550');
    for (const bath of [
        quote(baths[0], text.replace('Felnőtt', 'Diák')),
        quote(baths[0], text.replace('6 550', '6 550–7 650')),
        quote(baths[0], text.replace('6 550', '8 550'), { status: 'changed' }),
        quote(baths[0], text, { status: 'uncertain' }),
        quote(baths[0], text, { validThrough: '2000-01-01' }),
        quote(baths[0], text, { verifiedAt: '2000-01-01' }),
        quote(baths[0], text, { amountHuf: 7650 }),
        quote(baths[1], 'A teljes árú kétórás tófürdőjegy 3 000 Ft.', { amountHuf: 3000 }),
        quote({ id: 'unreviewed' }, 'Kezelés 2 000 Ft.', { amountHuf: 2000 })
    ]) assert.equal(info.dayTicketPrice(bath), null);
});

test('mindkét rendezés a dátumozott felnőtt árakat hasonlítja, a hiányzók mindkét irányban hátul maradnak', () => {
    const low = quote(baths[2], baths[2].dayTicketBasis.template.replace('{ár}', '3 200'), { amountHuf: 3200 });
    const high = quote(baths[0], baths[0].dayTicketBasis.template.replace('{ár}', '6 550'));
    const missing = quote(baths[1], null);
    const input = [missing, high, low];
    assert.deepEqual(Array.from(sort(input, 'price-asc')), [low, high, missing]);
    assert.deepEqual(Array.from(sort(input, 'price-desc')), [high, low, missing]);
    assert.deepEqual(input, [missing, high, low]);
});
