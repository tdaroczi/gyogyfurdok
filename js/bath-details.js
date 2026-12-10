(() => {
    const bukId = 'bukfurdo-thermal-spa';
    const bukWater = {
        source_url: 'https://bukfurdo.hu/gyogyfurdo',
        verified_at: '2026-12-10',
        verification_status: 'operator_verified',
        spring: 'Szent Kelemen-forrás',
        type: 'Alkáli-hidrogénkarbonátos gyógyvíz.',
        // Concentrations in mg/l, as published for this particular spring.
        composition: [
            ['Hidrogén-karbonát', 7330], ['Nátrium', 4170], ['Klorid', 2570],
            ['Szulfát', 1170], ['Kalcium', 210], ['Magnézium', 42.6], ['Fluorid', 4.8]
        ]
    };
    const bukAdmission = {
        source_url: 'https://bukfurdo.hu/furdo-arak',
        verified_at: '2026-12-10',
        verification_status: 'operator_verified',
        valid_from: '2025-12-19',
        min: 6550,
        max: 7650
    };

    const numberFormat = new Intl.NumberFormat('hu-HU', { useGrouping: 'always' });
    const dateFormat = new Intl.DateTimeFormat('hu-HU', { dateStyle: 'long', timeZone: 'UTC' });
    const formatDate = date => dateFormat.format(new Date(date + 'T00:00:00Z'));
    const formatPrice = price => numberFormat.format(price) + ' Ft';
    bukAdmission.label = numberFormat.format(bukAdmission.min) + '–' + formatPrice(bukAdmission.max);
    window.getBathAdmission = bath => bath.id === bukId ? bukAdmission : null;

    function element(tag, text, className) {
        const node = document.createElement(tag);
        if (text) node.textContent = text;
        if (className) node.className = className;
        return node;
    }

    function sourceLink(url, label) {
        const link = element('a', label);
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        return link;
    }

    function sourceNote(record, label) {
        const note = element('p', '', 'bd-source');
        const date = element('time', formatDate(record.verified_at));
        date.dateTime = record.verified_at;
        note.append(sourceLink(record.source_url, label), element('br'), 'Forrás ellenőrizve: ', date);
        return note;
    }

    function valueList(rows) {
        const list = element('dl', '', 'bd-values');
        for (const [label, value] of rows) {
            const row = element('div');
            row.append(element('dt', label), element('dd', value));
            list.append(row);
        }
        return list;
    }

    function waterSection(bath) {
        const section = element('section');
        section.append(element('h3', 'Milyen a vize?'));
        if (bath.id !== bukId) {
            section.append(element('p', bath.waterComposition || 'A víz típusa még nincs megadva.'));
            section.append(element('p', 'Ehhez a fürdőhöz még nincs ellenőrzött, forrásonkénti ásványianyag-táblázat.', 'bd-source'));
            return section;
        }
        section.append(element('p', bukWater.type));
        const details = element('details', '', 'bd-composition');
        details.append(element('summary', bukWater.spring + ' · ásványi anyagok (mg/l)'));
        details.append(element('p', 'A fürdőt négy kút táplálja. A kiválasztott összetevők mennyisége egy liter forrásvízre vonatkozik.'));
        details.append(valueList(bukWater.composition.map(([name, value]) => [name, numberFormat.format(value) + ' mg/l'])));
        section.append(details, sourceNote(bukWater, 'A fürdő teljes vízösszetétel-táblázata'));
        return section;
    }

    function admissionSection(bath) {
        const section = element('section');
        section.append(element('h3', 'Belépőárak'));
        const admission = window.getBathAdmission(bath);
        if (!admission) {
            section.append(element('p', 'Ehhez a fürdőhöz még nincs ellenőrzött napijegyár.'));
            if (bath.verifiedFields?.includes('website') && /^https?:\/\//i.test(bath.website)) {
                section.append(sourceLink(bath.website, 'A fürdő honlapja'));
            }
            return section;
        }
        section.append(element('p', 'Felnőtt fürdőnapijegy, egyszeri belépéssel. A szaunához külön jegy váltható.'));
        section.append(valueList([
            ['Hétfőtől csütörtökig, a kiemelt napokon kívül', formatPrice(admission.min)],
            ['Péntektől vasárnapig és a kiemelt napokon', formatPrice(admission.max)]
        ]));
        section.append(element('p', 'Az ünnepi kiemelt időszak 2026. december 25-től 2027. január 3-ig tart.'));
        section.append(element('p', 'Az üzemeltető árlistája ' + formatDate(admission.valid_from).replace(/\.$/, '') + '-től visszavonásig érvényes.'));
        section.append(sourceNote(admission, 'Hivatalos árlista és jegytípusok'));
        return section;
    }

    const openedBaths = new Map();
    let dialog;
    let opener;

    function closeDetails() {
        if (!dialog?.open) return;
        dialog.close();
        if (opener?.isConnected) opener.focus({ preventScroll: true });
    }

    function requestClose(afterClose) {
        closeDetails();
        if (history.state?.bathDetailsId) {
            if (afterClose) window.addEventListener('popstate', () => setTimeout(afterClose, 0), { once: true });
            history.back();
        } else if (afterClose) {
            afterClose();
        }
    }

    function showDetails(bath, trigger) {
        if (!dialog) {
            dialog = element('dialog', '', 'bath-details');
            dialog.setAttribute('aria-labelledby', 'bath-details-title');
            dialog.addEventListener('cancel', event => {
                event.preventDefault();
                requestClose();
            });
            document.body.append(dialog);
        }
        if (!dialog.open) opener = trigger || document.activeElement;
        const header = element('header', '', 'bd-header');
        const heading = element('div');
        const county = bath.county && bath.county !== 'Budapest' ? bath.county + ' vármegye' : '';
        heading.append(element('p', [bath.settlement, county].filter(Boolean).join(' · '), 'bd-location'));
        const title = element('h2', bath.name);
        title.id = 'bath-details-title';
        heading.append(title);
        const close = element('button', 'Bezárás', 'bd-close');
        close.type = 'button';
        close.addEventListener('click', () => requestClose());
        header.append(heading, close);
        const body = element('div', '', 'bd-body');
        body.append(waterSection(bath), admissionSection(bath));
        const footer = element('footer', '', 'bd-footer');
        const visit = element('button', 'Itt jártam', 'bd-visit');
        visit.type = 'button';
        visit.addEventListener('click', () => requestClose(() => diary.open(bath)));
        footer.append(visit);
        dialog.replaceChildren(header, body, footer);
        if (!dialog.open) dialog.showModal();
        close.focus({ preventScroll: true });
        body.scrollTop = 0;
    }

    window.openBathDetails = (bath, trigger) => {
        const wasOpen = Boolean(dialog?.open);
        openedBaths.set(bath.id, bath);
        showDetails(bath, trigger);
        if (history.state?.bathDetailsId === bath.id) return;
        const nextState = { ...history.state, bathDetailsId: bath.id };
        if (wasOpen) history.replaceState(nextState, '');
        else history.pushState(nextState, '');
    };

    window.addEventListener('popstate', event => {
        const bath = openedBaths.get(event.state?.bathDetailsId);
        if (bath) showDetails(bath);
        else closeDetails();
    });
})();
