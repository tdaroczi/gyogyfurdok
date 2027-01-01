// Merge independently refreshed sources without altering the imported catalogue.
const bathInfo = (() => {
    const huDate = new Intl.DateTimeFormat('hu-HU', { dateStyle: 'medium', timeZone: 'Europe/Budapest' });
    function date(value) {
        const stamp = Date.parse(value);
        return Number.isFinite(stamp) ? huDate.format(stamp) : '';
    }
    function recent(value, maxDays) {
        const age = Date.now() - Date.parse(value);
        return Number.isFinite(age) && age >= -86400000 && age <= maxDays * 86400000;
    }
    const localDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Budapest' });
    function today() {
        return localDay.format(new Date());
    }
    function operation(bath, key, day = today()) {
        const field = bath.operations?.[key];
        if (!field?.periods) return field;
        const active = field.periods.find(period => period.validFrom <= day && (!period.validThrough || day <= period.validThrough));
        if (active || !field.validThrough || day <= field.validThrough) return active || field;
        return field.periods.reduce((last, period) => {
            return period.value && period.validThrough < day && period.validThrough > last.validThrough ? period : last;
        }, field);
    }
    function current(field, day = today()) {
        return field && ['verified', 'changed'].includes(field.status) && recent(field.verifiedAt, 14)
            && (!field.validFrom || field.validFrom <= day) && (!field.validThrough || day <= field.validThrough);
    }
    async function read(name) {
        try {
            const response = await fetch('data/' + name + '.json', {cache: 'no-cache'});
            if (!response.ok) throw new Error(String(response.status));
            return await response.json();
        } catch {
            console.warn('Fürdőadat nem tölthető be:', name);
            return {};
        }
    }
    async function load(baths) {
        const [operations, reviews, profiles, links, tickets] = await Promise.all(
            ['operations', 'reviews', 'profiles', 'review-links', 'day-ticket-basis'].map(read)
        );
        for (const bath of baths) {
            bath.operations = operations.records?.[bath.id];
            bath.dayTicketBasis = tickets.records?.[bath.id];
            bath.operationsChecked = operations.checkedAt;
            bath.profile = profiles.records?.[bath.id];
            bath.feedback = reviews.baths?.[bath.id];
            bath.feedbackLicense = reviews.licenseUrl;
            bath.feedbackProvider = reviews.provider;
            const link = links.records?.[bath.id];
            bath.feedbackLink = link?.status === 'moved' ? null : link;
        }
    }
    function dayTicketPrice(bath) {
        const price = operation(bath, 'price');
        const basis = bath.dayTicketBasis;
        const template = price?.dayTicketTemplate || basis?.template;
        if (!current(price) || typeof price.value !== 'string' || typeof template !== 'string') return null;

        // The placeholder selects the reviewed adult tariff. All other wording and prices must still match.
        const parts = template.split('{ár}');
        if (parts.length !== 2 || !price.value.startsWith(parts[0]) || !price.value.endsWith(parts[1])) return null;
        const raw = price.value.slice(parts[0].length, price.value.length - parts[1].length);
        if (!/^(?:[1-9]\d*|[1-9]\d{0,2}(?:[ \u00a0\u202f]\d{3})+)$/.test(raw)) return null;
        const amount = Number(raw.replace(/\s/g, ''));
        // Multi-tier sources without a machine-confirmed amount need the exact reviewed minimum.
        const confirmedAmount = price.amountHuf ?? basis?.reviewedHuf;
        if (!Number.isSafeInteger(amount) || amount !== confirmedAmount) return null;
        return amount;
    }
    function reviewScore(bath) {
        const feedback = bath.feedback;
        if (!feedback || feedback.status !== 'verified' || !recent(feedback.checkedAt, 45)
            || !Number.isFinite(feedback.averageOutOf5) || !feedback.ratedCount) return null;
        return feedback.averageOutOf5;
    }
    function mapSearch(bath) {
        return 'https://www.google.com/maps/search/?api=1&query='
            + encodeURIComponent([bath.name, bath.settlement, bath.address].join(', '));
    }
    function externalReviews(bath) {
        return bath.feedbackLink?.url || mapSearch(bath);
    }
    function reviewLinkLabel(bath) {
        const link = bath.feedbackLink;
        if (!link) return 'A fürdő keresése a Google Térképen';
        return (link.label || 'Vendégvélemények') + ' · ' + link.provider;
    }
    return { date, recent, today, operation, current, load, dayTicketPrice, reviewScore, externalReviews, reviewLinkLabel, mapSearch };
})();
