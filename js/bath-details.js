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
        min: 6550,
        max: 7650
    };

    const numberFormat = new Intl.NumberFormat('hu-HU', { useGrouping: 'always' });
    const dateFormat = new Intl.DateTimeFormat('hu-HU', { dateStyle: 'long', timeZone: 'UTC' });
    const formatDate = date => dateFormat.format(new Date(date + 'T00:00:00Z'));
    const formatPrice = price => numberFormat.format(price) + ' Ft';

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
        } else {
            section.append(element('p', bukWater.type));
            const details = element('details', '', 'bd-composition');
            details.append(element('summary', bukWater.spring + ' · ásványi anyagok (mg/l)'));
            details.append(element('p', 'A fürdőt négy kút táplálja. A kiválasztott összetevők mennyisége egy liter forrásvízre vonatkozik.'));
            details.append(valueList(bukWater.composition.map(([name, value]) => [name, numberFormat.format(value) + ' mg/l'])));
            section.append(details, sourceNote(bukWater, 'A fürdő teljes vízösszetétel-táblázata'));
        }
        if (bath.indications?.length) {
            section.append(element('h4', 'Javallatok a fürdőkatalógusban', 'bd-indications-title'));
            const tags = element('ul', '', 'bd-indications');
            for (const indication of bath.indications) tags.append(element('li', indication));
            section.append(tags);
        }
        return section;
    }

    function appendLink(parent, url, label) {
        try {
            const link = new URL(url);
            if (link.protocol === 'https:' || link.protocol === 'http:') parent.append(sourceLink(link.href, label));
        } catch { /* No public source for this item. */ }
    }

    function profileSection(bath) {
        const section = element('section');
        section.append(element('h3', 'A fürdő röviden'));
        const profile = bath.profile;
        section.append(element('p', profile?.summary || 'A bemutató most nem érhető el.'));
        if (profile?.basis === 'official') {
            const note = element('p', '', 'bd-source');
            appendLink(note, profile.sourceUrl, 'A bemutató forrása');
            if (profile.verifiedAt) note.append(' · ' + bathInfo.date(profile.verifiedAt));
            section.append(note);
        } else if (profile) {
            section.append(element('p', 'A fürdő katalógusadatai alapján.', 'bd-source'));
        }
        const gallery = window.bathPhotoGalleries[bath.id];
        if (gallery) section.append(sourceLink(gallery, 'Helyszíni fotók megnyitása'));
        return section;
    }

    function currentPriceRows(bath, field) {
        // Only this reviewed pair has exactly these ticket conditions. Keep the
        // operator's full prose for other tickets, additional tiers or exceptions.
        if (bath.id !== 'szt-lukacs-gyogyfurdo') return null;
        const match = /^Felnőtt belépő hétfőtől csütörtökig (\d[\d \u00a0\u202f]* Ft), péntektől vasárnapig (\d[\d \u00a0\u202f]* Ft)\.$/.exec(field.value);
        if (!match) return null;
        const box = element('div', '', 'bd-tariffs');
        box.append(element('p', 'Felnőtt belépő', 'bd-ticket-type'), valueList([
            ['Hétfőtől csütörtökig', match[1]], ['Péntektől vasárnapig', match[2]]
        ]));
        return box;
    }

    function operationSection(bath, key, title) {
        const section = element('section');
        section.append(element('h3', title));
        const field = bathInfo.operation(bath, key);
        const fresh = bathInfo.current(field);
        if (field?.value) {
            const text = fresh ? field.value : 'Korábban ellenőrzött adat · ' + field.value;
            const rows = fresh && key === 'price' && currentPriceRows(bath, field);
            section.append(rows || element('p', text, 'bd-current-value'));
        }
        if (!fresh) {
            const statusText = {
                changed: 'Új ellenőrzés esedékes.', verified: 'Új ellenőrzés esedékes.',
                uncertain: 'Az adatot még pontosítani kell.', unavailable: 'A forrást az ellenőrzéskor nem lehetett kiolvasni.',
                missing_source: 'Ehhez még keresünk hivatalos forrást.'
            };
            section.append(element('p', field ? (statusText[field.status] || 'Megerősítésre vár.') : 'Az ellenőrzés eredménye nem elérhető.', 'bd-check-status'));
        }
        if (field?.automaticCheck) section.append(element('p', field.automaticCheck.note, 'bd-source'));
        if (!fresh && field?.note && field.note !== field.value) section.append(element('p', field.note, 'bd-source'));
        const source = element('p', '', 'bd-source');
        appendLink(source, field?.sourceUrl || bath.website, field?.sourceUrl ? 'Hivatalos forrás megnyitása' : 'A fürdő adatforrása');
        if (source.childNodes.length) section.append(source);
        if (field?.verifiedAt) section.append(element('p', 'Adat megerősítve · ' + bathInfo.date(field.verifiedAt), 'bd-source'));
        if (field?.validThrough && field.value) {
            section.append(element('p', 'Az ellenőrzött időszak vége · ' + bathInfo.date(field.validThrough), 'bd-source'));
        }
        if (!fresh) {
            if (field?.value && field.verifiedSourceUrl && field.verifiedSourceUrl !== field.sourceUrl) {
                const earlier = element('p', '', 'bd-source');
                appendLink(earlier, field.verifiedSourceUrl, 'A legutóbb megerősített adat forrása');
                section.append(earlier);
            }
            const attemptedAt = field?.attemptedAt || bath.operationsChecked;
            if (attemptedAt) section.append(element('p', 'Legutóbbi ellenőrzési kísérlet · ' + bathInfo.date(attemptedAt), 'bd-source'));
        }
        if (field?.supportUrl) {
            const support = element('p', '', 'bd-source');
            appendLink(support, field.supportUrl, 'Az időszak üzemeltetői tájékoztatója');
            section.append(support);
        }
        const upcoming = bath.operations?.[key]?.periods?.filter(period => period.validFrom > bathInfo.today()) || [];
        if (upcoming.length) {
            const dates = element('details', '', 'bd-composition');
            dates.append(element('summary', key === 'price' ? 'Meghirdetett díjváltozások' : 'Közelgő nyitvatartás'));
            for (const period of upcoming) {
                const label = bathInfo.date(period.validFrom) + (period.validThrough ? ' – ' + bathInfo.date(period.validThrough) : ' napjától');
                dates.append(element('p', label, 'bd-ticket-type'));
                if (period.value) {
                    const prefix = bathInfo.current(period, period.validFrom) ? '' : 'Korábban ellenőrzött adat · ';
                    dates.append(element('p', prefix + period.value));
                }
                if (!bathInfo.current(period, period.validFrom)) {
                    dates.append(element('p', period.note || 'Új megerősítésre vár.', 'bd-source'));
                }
                if (period.automaticCheck) dates.append(element('p', period.automaticCheck.note, 'bd-source'));
                if (period.verifiedAt) dates.append(element('p', 'Adat megerősítve · ' + bathInfo.date(period.verifiedAt), 'bd-source'));
                appendLink(dates, period.sourceUrl, 'Hivatalos forrás megnyitása');
                if (period.supportUrl) appendLink(dates, period.supportUrl, 'Az időszak üzemeltetői tájékoztatója');
            }
            section.append(dates);
        }
        // Keep the dated sample available even if a later scan cannot verify the full tariff.
        if (key === 'price' && bath.id === bukId) {
            const saved = element('details', '', 'bd-composition');
            saved.append(element('summary', '2026. december 10-i tarifarészletek'));
            saved.append(valueList([
                ['Hétfőtől csütörtökig, a kiemelt napokon kívül', formatPrice(bukAdmission.min)],
                ['Péntektől vasárnapig és a kiemelt napokon', formatPrice(bukAdmission.max)]
            ]), element('p', 'Felnőtt fürdőnapijegy. Az akkori árlista 2026. december 25. és 2027. január 3. között a kiemelt tarifát jelölte.'),
                sourceNote(bukAdmission, 'Bükfürdő hivatalos árlistája'));
            section.append(saved);
        }
        return section;
    }

    function reviewSection(bath) {
        const section = element('section');
        section.append(element('h3', 'Vendégtapasztalatok'));
        const attempt = bath.feedback;
        const failed = attempt?.status === 'check_failed';
        const entry = failed ? attempt.lastSuccess : attempt;
        if (failed || !attempt) {
            section.append(element('p', 'A Mangrove véleményforrás most nem ellenőrizhető.', 'bd-check-status'));
            if (entry?.checkedAt) section.append(element('p', 'Korábbi eredmény · ' + bathInfo.date(entry.checkedAt), 'bd-source'));
        } else if (!bathInfo.recent(attempt.checkedAt, 45)) {
            section.append(element('p', 'A vélemények következő ellenőrzése esedékes.', 'bd-check-status'));
        }
        if (entry?.summary) section.append(element('p', entry.summary));
        if (entry?.sampleCount > 0) {
            const latest = entry.latestReviewAt ? ' · Legutóbbi vélemény: ' + bathInfo.date(entry.latestReviewAt) : '';
            section.append(element('p', entry.sampleCount + ' azonosított vendégbejegyzés' + latest, 'bd-source'));
            if (Number.isFinite(entry.averageOutOf5) && entry.ratedCount > 0) {
                section.append(element('p', 'Átlag: ' + entry.averageOutOf5.toLocaleString('hu-HU', {maximumFractionDigits: 1})
                    + '/5, ' + entry.ratedCount + ' pontozás alapján.'));
            }
        }
        if (entry && !entry.sampleCount) {
            section.append(element('p', 'A Mangrove nyílt adatbázisában az ellenőrzéskor nem volt ehhez a fürdőhöz azonosítható bejegyzés.'));
        } else if (entry?.status === 'limited_sample') {
            section.append(element('p', 'Kevés bejegyzésből nem adható megbízható összkép.', 'bd-source'));
        }
        if (attempt?.checkedAt) {
            section.append(element('p', 'Legutóbbi forrásellenőrzés · ' + bathInfo.date(attempt.checkedAt), 'bd-source'));
        }
        if (entry?.sampleCount > 0) {
            const credit = element('p', '', 'bd-source');
            appendLink(credit, entry.sourceUrl, bath.feedbackProvider || 'Nyílt vendégértékelések');
            for (const author of entry.credits || []) {
                credit.append(' · ');
                appendLink(credit, author.url, author.author || 'Eredeti vélemény');
            }
            credit.append(' · ');
            appendLink(credit, bath.feedbackLicense, 'CC BY 4.0');
            section.append(credit);
        }
        appendLink(section, bathInfo.externalReviews(bath), bathInfo.reviewLinkLabel(bath));
        if (bath.feedbackLink?.checkedAt) {
            section.append(element('p', 'Külső link ellenőrzése · ' + bathInfo.date(bath.feedbackLink.checkedAt), 'bd-source'));
        }
        if (bath.feedbackLink?.status === 'restricted') {
            section.append(element('p', 'A vendégoldal korlátozza az automatikus ellenőrzést.', 'bd-source'));
        } else if (bath.feedbackLink?.status === 'unavailable') {
            section.append(element('p', 'A vendégoldal elérhetőségét legutóbb nem sikerült megerősíteni.', 'bd-source'));
        }
        if (bath.feedbackLink?.scopeNote) {
            section.append(element('p', bath.feedbackLink.scopeNote, 'bd-source'));
            appendLink(section, bathInfo.mapSearch(bath), 'A fürdő keresése a Google Térképen');
        }
        return section;
    }

    const openedBaths = new Map();
    let dialog;
    let opener;
    // A full reload starts on the catalogue. An old dialog entry must not make
    // the next card inherit an invisible diary or skip its own history entry.
    if (history.state?.bathDetailsId || history.state?.diaryOpen) {
        const state = {...history.state};
        delete state.bathDetailsId;
        delete state.diaryOpen;
        delete state.diaryBathId;
        history.replaceState(state, '');
    }

    function closeDetails(restoreFocus = true) {
        if (!dialog?.open) return;
        dialog.close();
        if (restoreFocus) {
            const currentCard = [...document.querySelectorAll('button[data-details]')]
                .find(button => button.dataset.details === dialog.dataset.bathId && button.getClientRects().length);
            const target = opener?.isConnected && opener !== document.body ? opener : currentCard || document.getElementById('open-diary');
            target?.focus({ preventScroll: true });
        }
    }

    function requestClose() {
        closeDetails();
        if (history.state?.bathDetailsId) {
            history.back();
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
        if (!dialog.open && (trigger || !opener?.isConnected)) opener = trigger || document.activeElement;
        dialog.dataset.bathId = bath.id;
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
        const photo = createBathPhotoFigure(bath.id, 'bd-photo');
        if (photo) body.append(photo);
        const content = element('div', '', 'bd-content');
        const practical = element('div', '', 'bd-practical');
        practical.append(operationSection(bath, 'price', 'Belépőárak és díjak'), operationSection(bath, 'hours', 'Nyitvatartás'));
        content.append(profileSection(bath), practical, reviewSection(bath), waterSection(bath));
        body.append(content);
        const footer = element('footer', '', 'bd-footer');
        if (Number.isFinite(bath.lat) && Number.isFinite(bath.lon)) {
            const route = sourceLink('https://www.google.com/maps/dir/?api=1&destination=' + bath.lat + ',' + bath.lon, 'Útvonaltervezés');
            route.className = 'bd-route';
            footer.append(route);
        }
        const visit = element('button', 'Itt jártam', 'bd-visit');
        visit.type = 'button';
        visit.addEventListener('click', () => {
            closeDetails(false);
            diary.open(bath);
        });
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
        if (event.state?.diaryOpen || diary.blocksNavigation()) {
            closeDetails(false);
            return;
        }
        const bath = openedBaths.get(event.state?.bathDetailsId);
        if (bath) showDetails(bath);
        else closeDetails();
    });
})();
