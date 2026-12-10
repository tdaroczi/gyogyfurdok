const state = {
    baths: [],
    filteredBaths: [],
    userLocation: null,
    map: null,
    clusterGroup: null,
    markers: {},
    activeId: null,
    userMarker: null,
    mapNeedsFit: true,
    highlightMarker: null,
    activeCounties: new Set(),
    allCounties: [],
    searchQuery: "",
    indicationFilter: "all",
    countiesExpanded: true,
    sortCriteria: "default"
};

const HUNGARY_CENTER = [47.2, 19.5];
const DEFAULT_ZOOM = 7;
const MOBILE_QUERY = '(max-width: 768px)';
const INDICATION_CATEGORIES = [
    { value: "musculoskeletal", label: "Mozgásszervi", keywords: ["mozgásszerv", "arthrosis", "ízület", "reuma", "ortopéd", "gerinc", "csontritkulás"] },
    { value: "gynecology", label: "Nőgyógyászati", keywords: ["nőgyógy"] },
    { value: "skin", label: "Bőrgyógyászati", keywords: ["bőr", "psoriasis", "ekcéma", "dermatológ"] },
    { value: "respiratory", label: "Légzőszervi", keywords: ["légző", "légzés", "hurutos"] },
    { value: "circulatory", label: "Keringési", keywords: ["kering", "érszűkület", "szív"] },
    { value: "digestive", label: "Emésztőszervi", keywords: ["emésztő", "anyagcsere", "köszvény"] },
    { value: "neurology", label: "Neurológiai", keywords: ["neurológ", "parkinson"] },
    { value: "rehabilitation", label: "Rehabilitáció", keywords: ["rehabilitáció", "utókezelés", "orvosi"] },
    { value: "recreation", label: "Rekreáció", keywords: ["rekreáció", "prevenció", "mentális"] }
];

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function hasKnownValue(value) {
    if (value === null || value === undefined) return false;
    const normalized = String(value).trim().toLowerCase();
    return normalized !== '' && normalized !== 'n/a';
}

function renderStatusBadge(status) {
    if (status.className === 'status-unknown') return '';
    return `
        <span class="status-badge ${status.className}">
            <span class="status-dot"></span>${escapeHtml(status.text)}
        </span>
    `;
}

function hasVerifiedLocation(bath) {
    return bath.dataQuality === 'verified_location'
        || (bath.addressVerified === true && bath.coordinatesVerified === true);
}

document.addEventListener('DOMContentLoaded', async () => {
    await loadBathData();
    if (!window.matchMedia(MOBILE_QUERY).matches) prepareMap();
    renderCountyFilters();
    renderIndicationFilter();
    applyFiltersAndRender();
    setupEventListeners();
    diary.refresh();
});

async function loadBathData() {
    const response = await fetch('data/baths.json');
    if (!response.ok) throw new Error(`Nem sikerült betölteni az adatokat: ${response.status}`);
    state.baths = await response.json();
    await bathInfo.load(state.baths);
    const ratingOption = document.querySelector('#sort-select option[value="rating-desc"]');
    if (ratingOption) ratingOption.disabled = !state.baths.some(bath => bathInfo.reviewScore(bath) !== null);
    state.allCounties = [...new Set(state.baths.map(bath => bath.county))].sort((a, b) => a.localeCompare(b, 'hu'));
    state.activeCounties = new Set(state.allCounties);
    state.countiesExpanded = !window.matchMedia(MOBILE_QUERY).matches;
}

function renderCountyFilters() {
    const countyFilters = document.getElementById('county-filters');
    countyFilters.innerHTML = '';
    [...state.activeCounties].forEach(county => {
        const button = document.createElement('button');
        button.className = 'chip active';
        button.dataset.county = county;
        button.setAttribute('aria-pressed', 'true');
        button.textContent = county;
        countyFilters.appendChild(button);
    });
    updateCountyPanel();
}

function renderIndicationFilter() {
    const indicationSelect = document.getElementById('indication-select');
    INDICATION_CATEGORIES.forEach(category => {
        const option = document.createElement('option');
        option.value = category.value;
        option.textContent = category.label;
        indicationSelect.appendChild(option);
    });
}

function prepareMap() {
    if (state.map) return;
    if (!window.L?.markerClusterGroup) {
        document.getElementById('map').textContent = 'A térkép most nem tölthető be. A fürdők a listán továbbra is elérhetők.';
        return;
    }
    state.map = L.map('map').setView(HUNGARY_CENTER, DEFAULT_ZOOM);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(state.map);
    state.clusterGroup = L.markerClusterGroup({ showCoverageOnHover: false, spiderfyOnMaxZoom: true, maxClusterRadius: 45 });
    state.map.addLayer(state.clusterGroup);
    renderMarkers(state.filteredBaths);
    if (state.userLocation) showStartingPoint();
}

function showView(view) {
    document.querySelector('.app-container').dataset.view = view;
    document.getElementById('view-list').setAttribute('aria-pressed', String(view === 'list'));
    document.getElementById('view-map').setAttribute('aria-pressed', String(view === 'map'));
    if (view === 'map' || !window.matchMedia(MOBILE_QUERY).matches) {
        prepareMap();
        if (state.map) {
            state.map.invalidateSize();
            if (state.mapNeedsFit) fitMapToMarkers();
        }
    }
}

function renderMarkers(baths) {
    if (!state.clusterGroup) return;
    state.clusterGroup.clearLayers();
    state.markers = {};
    baths.forEach(bath => {
        const marker = L.marker([bath.lat, bath.lon])
            .bindPopup(createPopupContent(bath));
        marker.on('click', () => setActiveBath(bath.id));
        state.clusterGroup.addLayer(marker);
        state.markers[bath.id] = marker;
    });
}

function fitMapToMarkers() {
    const markers = Object.values(state.markers);
    if (!state.map || !state.map.getContainer().clientWidth) {
        state.mapNeedsFit = true;
        return;
    }
    state.mapNeedsFit = false;
    if (markers.length === 0) {
        state.map.closePopup();
        state.map.setView(HUNGARY_CENTER, DEFAULT_ZOOM);
        return;
    }
    if (state.userMarker && state.sortCriteria === 'distance-asc') markers.push(state.userMarker);
    const group = new L.featureGroup(markers);
    state.map.fitBounds(group.getBounds().pad(0.12), {maxZoom: 14});
}

function bathActions(bath) {
    const id = escapeHtml(bath.id);
    return `<div class="diary-bath-actions">
        <button type="button" class="btn-action" data-details="${id}">Adatlap</button>
        <button type="button" class="btn-action" data-visit="${id}">Itt jártam</button>
    </div>`;
}

function createPopupContent(bath) {
    const status = getOpenStatus(bath.operations?.hours);
    const statusBadge = renderStatusBadge(status);
    const addressHtml = hasKnownValue(bath.address)
        ? `<div class="popup-row"><i class="fa-solid fa-map-pin" aria-hidden="true"></i> ${escapeHtml(bath.address)}</div>`
        : '';
    const countyHtml = hasKnownValue(bath.county)
        ? `<div class="popup-row"><i class="fa-solid fa-location-dot" aria-hidden="true"></i> ${escapeHtml(bath.county)}</div>`
        : '';
    const hours = bath.operations?.hours;
    const hoursHtml = hours?.value
        ? `<div class="popup-row"><i class="fa-solid fa-clock" aria-hidden="true"></i> ${bathInfo.current(hours) ? '' : 'Korábbi adat · '}${escapeHtml(hours.value)}${hours.verifiedAt ? ' · ' + escapeHtml(bathInfo.date(hours.verifiedAt)) : ''}</div>`
        : '';
    const price = formatPrice(bath);
    const priceHtml = price
        ? `<div class="popup-row"><i class="fa-solid fa-money-bill-wave" aria-hidden="true"></i> ${escapeHtml(price)}</div>`
        : '';
    const rating = formatRating(bath);
    const ratingHtml = rating
        ? `<div class="popup-row"><i class="fa-solid fa-star" aria-hidden="true"></i> ${escapeHtml(rating)}</div>`
        : '';
    const verifiedLocationHtml = hasVerifiedLocation(bath)
        ? '<div class="popup-row"><i class="fa-solid fa-circle-check" aria-hidden="true"></i> Ellenőrzött helyszín</div>'
        : '';
    const indicationsHtml = bath.indications && bath.indications.length > 0
        ? `<div class="popup-row" style="flex-wrap:wrap;"><i class="fa-solid fa-heart-pulse" aria-hidden="true"></i> ${bath.indications.map(escapeHtml).join(', ')}</div>`
        : '';
    const waterHtml = bath.waterComposition
        ? `<div class="popup-row" style="flex-wrap:wrap;"><i class="fa-solid fa-flask" aria-hidden="true"></i> ${escapeHtml(bath.waterComposition)}</div>`
        : '';
    const closedHtml = !bathInfo.current(hours) && bath.closedNote
        ? `<div class="popup-row"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> Korábbi közlés · ${escapeHtml(bath.closedNote)}</div>`
        : '';
    return `
        <div class="popup-content">
            <div style="display:flex; justify-content:space-between; align-items:start; margin-bottom:0.5rem; border-bottom:1px solid #eee; padding-bottom:0.5rem;">
                <h3 style="margin:0; border:none; padding:0;">${escapeHtml(bath.name)}</h3>
                ${statusBadge}
            </div>
            ${addressHtml}
            ${countyHtml}
            ${hoursHtml}
            ${priceHtml}
            ${ratingHtml}
            ${verifiedLocationHtml}
            ${closedHtml}
            ${waterHtml}
            ${bathActions(bath)}
            ${indicationsHtml}
            ${bath.distance ? `<div class="popup-row"><i class="fa-solid fa-route" aria-hidden="true"></i> ${bath.distance.toFixed(1)} km</div>` : ''}
            
            <div class="action-buttons">
                <a href="${escapeHtml(bathInfo.externalReviews(bath))}" target="_blank" rel="noopener noreferrer" class="btn-action" title="${bath.feedbackLink ? 'Vendégvélemények megnyitása' : 'A fürdő keresése a Google Térképen'}">
                    <i class="fa-regular fa-comment" aria-hidden="true"></i>
                </a>
                <a href="https://www.google.com/maps/dir/?api=1&destination=${bath.lat},${bath.lon}" target="_blank" rel="noopener noreferrer" class="btn-action" title="Útvonaltervezés">
                    <i class="fa-solid fa-diamond-turn-right" aria-hidden="true"></i>
                </a>
            </div>
        </div>
    `;
}

const sentenceFormatter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('hu', {granularity: 'sentence'}) : null;

function cardSummary(bath) {
    if (bath.id === 'szt-lukacs-gyogyfurdo') return 'Három különböző hőfokú gyógymedence és szabadtéri élménymedence Budán.';
    const summary = bath.profile?.summary || '';
    if (!sentenceFormatter) return summary;
    return sentenceFormatter.segment(summary)[Symbol.iterator]().next().value?.segment.trim() || '';
}

function accessNotice(bath) {
    const hours = bath.operations?.hours;
    if (!bathInfo.current(hours)) {
        if (!bath.closedNote) return '';
        if (bath.id === 'kalocsa-csajda-uszoda-es-gyogyfurdo') return 'Indulás előtt egyeztess – a legutóbbi tájékoztatás felújítást jelzett.';
        return 'Indulás előtt egyeztess. Korábbi közlés: ' + bath.closedNote;
    }
    // Preserve the operator’s wording for a full or partial closure.
    const notice = hours.value || '';
    if (/^(?:A (?:Rác fürdő|fürdő|gyógyfürdő|Brigetio Gyógyfürdő medencéi|strand)|A felszámoló).{0,140}(?:zárva|nem üzemel|nem fogad|nem látogatható)/iu.test(notice)) return notice;
    return '';
}

function photoMarkup(photo, first) {
    if (!photo) return '';
    return `<figure class="card-photo">
        <img src="${escapeHtml(photo.src)}" alt="${escapeHtml(photo.alt)}" loading="${first ? 'eager' : 'lazy'}" decoding="async">
        <figcaption><a href="${escapeHtml(photo.sourceUrl)}" target="_blank" rel="noopener noreferrer">Fotó: ${escapeHtml(photo.author)}</a> · <a href="${escapeHtml(photo.licenseUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(photo.license)}</a></figcaption>
    </figure>`;
}

function renderList(baths) {
    const list = document.getElementById('bath-list');
    list.replaceChildren();
    if (baths.length === 0) {
        list.innerHTML = '<div class="empty-state"><h3>Nincs találat</h3><p>Próbálj másik keresést, vagy módosítsd a szűrőket.</p></div>';
        return;
    }
    for (const [index, bath] of baths.entries()) {
        const card = document.createElement('article');
        card.className = 'bath-card' + (state.activeId === bath.id ? ' active' : '');
        card.dataset.id = bath.id;
        const summary = cardSummary(bath);
        const notice = accessNotice(bath);
        const price = bath.operations?.price;
        const minimum = bathInfo.dayTicketPrice(bath);
        const hasPrice = bathInfo.current(price);
        const visit = diary.latestVisitDate(bath.id);
        const hours = bath.operations?.hours;
        const hoursSummary = bathInfo.current(hours) && !notice && hours.value?.length <= 98 ? hours.value : '';
        const status = renderStatusBadge(getOpenStatus(bath.operations?.hours));
        const place = [bath.settlement, bath.county !== bath.settlement ? bath.county : '', bath.distance != null ? bath.distance.toFixed(1) + ' km' : ''].filter(Boolean).join(' · ');
        card.innerHTML = `${photoMarkup(window.bathPhotos?.[bath.id], index === 0)}
            <div class="card-body">
                <div class="card-place"><span>${escapeHtml(place)}</span>${status}</div>
                <h3>${escapeHtml(bath.name)}</h3>
                ${notice ? `<p class="closed-note"><i class="fa-solid fa-circle-info" aria-hidden="true"></i> ${escapeHtml(notice)}${bathInfo.current(hours) ? ` <small> · ${escapeHtml(bathInfo.date(hours.verifiedAt))}</small>` : ''}</p>` : ''}
                ${summary ? `<p class="description">${escapeHtml(summary)}</p>` : ''}
                ${visit ? `<p class="visit-stamp"><i class="fa-solid fa-check" aria-hidden="true"></i> Itt jártam · <time datetime="${escapeHtml(visit)}">${escapeHtml(bathInfo.date(visit))}</time></p>` : ''}
                <div class="card-bottom">
                    ${minimum != null || hoursSummary ? `<div class="card-facts">
                        ${minimum != null ? `<div class="card-price"><small>Felnőtt napijegy</small><strong>${minimum.toLocaleString('hu-HU', {useGrouping:'always'})} Ft-tól</strong><small>${escapeHtml(bathInfo.date(price.verifiedAt))}</small></div>` : ''}
                        ${hoursSummary ? `<div class="card-hours"><small>Nyitvatartás</small><span>${escapeHtml(hoursSummary)}</span><small>${escapeHtml(bathInfo.date(hours.verifiedAt))}</small></div>` : ''}
                    </div>` : ''}
                    ${minimum == null && hasPrice && !notice ? `<p class="card-fee">${escapeHtml(price.value)}<small>${escapeHtml(bathInfo.date(price.verifiedAt))}</small></p>` : ''}
                    ${bathActions(bath)}
                </div>
            </div>`;
        card.addEventListener('click', event => {
            if (event.target.closest('a,button')) return;
            if (window.matchMedia(MOBILE_QUERY).matches) window.openBathDetails(bath, card.querySelector('[data-details]'));
            else zoomToBath(bath.id);
        });
        list.append(card);
    }
}

function setActiveBath(id) {
    state.activeId = id;
    document.querySelectorAll('.bath-card').forEach(el => {
        el.classList.toggle('active', el.dataset.id === id);
    });
    const card = document.querySelector(`.bath-card[data-id="${id}"]`);
    if (card && card.offsetParent) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function zoomToBath(id) {
    const bath = state.baths.find(b => b.id === id);
    if (bath && state.map && state.markers[id]) {
        // Töröld a korábbi highlight markert ha van
        if (state.highlightMarker) {
            state.map.removeLayer(state.highlightMarker);
        }

        // Hozz létre kiemelő markert
        state.highlightMarker = L.marker([bath.lat, bath.lon], {
            icon: L.divIcon({
                className: 'highlighted-marker',
                iconSize: [24, 24],
                iconAnchor: [12, 12]
            }),
            zIndexOffset: 1000
        }).addTo(state.map);

        state.map.setView([bath.lat, bath.lon], 14);

        // Várj a térkép betöltésére és nyisd meg a popupot
        setTimeout(() => {
            state.map.invalidateSize();
            state.markers[id]?.openPopup();
        }, 300);

        setActiveBath(id);
    }
}

function setupEventListeners() {
    for (const container of [document.getElementById('bath-list'), document.getElementById('map')]) {
        container.addEventListener('click', event => {
            const button = event.target.closest('button[data-visit],button[data-details]');
            if (!button) return;
            event.stopPropagation();
            const id = button.dataset.visit || button.dataset.details;
            const bath = state.baths.find(item => item.id === id);
            if (!bath) return;
            if (button.dataset.visit) diary.open(bath);
            else window.openBathDetails(bath, button);
        }, true);
    }
    const searchInput = document.getElementById('search-input');
    const clearSearchBtn = document.getElementById('clear-search-btn');
    const indicationSelect = document.getElementById('indication-select');
    const sortSelect = document.getElementById('sort-select');
    const distanceGroup = document.getElementById('distance-group');
    const calcDistanceBtn = document.getElementById('calc-distance-btn');
    const addressInput = document.getElementById('user-address');
    const countyFilters = document.getElementById('county-filters');
    const selectAllCounties = document.getElementById('select-all-counties');
    const clearCounties = document.getElementById('clear-counties');
    const toggleCounties = document.getElementById('toggle-counties');

    searchInput.addEventListener('input', (e) => {
        state.searchQuery = e.target.value.trim().toLowerCase();
        applyFiltersAndRender();
    });

    clearSearchBtn.addEventListener('click', () => {
        searchInput.value = '';
        state.searchQuery = '';
        applyFiltersAndRender();
        searchInput.focus();
    });

    indicationSelect.addEventListener('change', (e) => {
        state.indicationFilter = e.target.value;
        applyFiltersAndRender();
    });

    sortSelect.addEventListener('change', (e) => {
        state.sortCriteria = e.target.value;
        if (e.target.value === 'distance-asc') {
            distanceGroup.style.display = 'block';
            state.countiesExpanded = false;
            updateCountyPanel();
            applyFiltersAndRender();
        } else {
            distanceGroup.style.display = 'none';
            applyFiltersAndRender();
        }
    });

    addressInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') calculateDistancesAndSort();
    });

    calcDistanceBtn.addEventListener('click', () => calculateDistancesAndSort());

    countyFilters.addEventListener('click', (e) => {
        const target = e.target.closest('.chip');
        if (!target) return;
        const county = target.dataset.county;
        if (state.activeCounties.has(county)) {
            state.activeCounties.delete(county);
            target.classList.remove('active');
        } else {
            state.activeCounties.add(county);
            target.classList.add('active');
        }
        target.setAttribute('aria-pressed', String(state.activeCounties.has(county)));
        applyFiltersAndRender();
        updateCountyPanel();
    });

    selectAllCounties.addEventListener('click', () => {
        state.activeCounties = new Set(state.allCounties);
        document.querySelectorAll('.chip[data-county]').forEach(chip => { chip.classList.add('active'); chip.setAttribute('aria-pressed', 'true'); });
        applyFiltersAndRender();
        updateCountyPanel();
    });

    clearCounties.addEventListener('click', () => {
        state.activeCounties.clear();
        document.querySelectorAll('.chip[data-county]').forEach(chip => { chip.classList.remove('active'); chip.setAttribute('aria-pressed', 'false'); });
        applyFiltersAndRender();
        updateCountyPanel();
    });

    toggleCounties.addEventListener('click', () => {
        state.countiesExpanded = !state.countiesExpanded;
        updateCountyPanel();
    });

    document.getElementById('view-list').addEventListener('click', () => showView('list'));
    document.getElementById('view-map').addEventListener('click', () => showView('map'));
    const filters = document.getElementById('filter-dialog');
    document.getElementById('open-filters').addEventListener('click', () => filters.showModal());
    for (const id of ['show-results', 'close-filters']) {
        document.getElementById(id).addEventListener('click', () => filters.close());
    }
    window.matchMedia(MOBILE_QUERY).addEventListener('change', () => showView('list'));
}

function updateCountyPanel() {
    const countyFilters = document.getElementById('county-filters');
    const toggleCounties = document.getElementById('toggle-counties');
    const countyGroup = document.getElementById('county-group');
    const selectAllCounties = document.getElementById('select-all-counties');
    const clearCounties = document.getElementById('clear-counties');
    if (!countyFilters || !toggleCounties) return;

    const isCollapsed = !state.countiesExpanded;
    countyFilters.classList.toggle('collapsed', isCollapsed);
    countyGroup?.classList.toggle('counties-collapsed', isCollapsed);
    if (selectAllCounties && clearCounties) {
        selectAllCounties.hidden = isCollapsed;
        clearCounties.hidden = isCollapsed;
    }
    toggleCounties.setAttribute('aria-expanded', String(state.countiesExpanded));

    const selectedCount = state.activeCounties.size;
    const totalCount = state.allCounties.length;
    toggleCounties.textContent = `${state.countiesExpanded ? 'Elrejtés' : 'Mutatás'} (${selectedCount}/${totalCount})`;
}

function applyFiltersAndRender() {
    const filtered = state.baths.filter(bath => {
        return state.activeCounties.has(bath.county)
            && matchesSearch(bath)
            && matchesIndication(bath)
            && diary.includes(bath.id);
    });
    state.filteredBaths = applySort(filtered, state.sortCriteria);
    renderList(state.filteredBaths);
    updateListSummary(state.filteredBaths.length, state.baths.length);
    renderMarkers(state.filteredBaths);
    fitMapToMarkers();

    if (state.activeId && !state.markers[state.activeId]) {
        state.activeId = null;
        if (state.highlightMarker) {
            state.map.removeLayer(state.highlightMarker);
            state.highlightMarker = null;
        }
    }
}

function matchesSearch(bath) {
    if (!state.searchQuery) return true;
    const haystack = [
        bath.name,
        bath.settlement,
        bath.county,
        bath.address,
        bath.waterComposition,
        bath.profile?.summary,
        bath.medicalIndications,
        bath.description
    ].join(' ').toLowerCase();
    return haystack.includes(state.searchQuery);
}

function matchesIndication(bath) {
    if (state.indicationFilter === 'all') return true;
    const category = INDICATION_CATEGORIES.find(item => item.value === state.indicationFilter);
    if (!category) return true;
    const haystack = [
        bath.medicalIndications,
        bath.description,
        ...(bath.indications || [])
    ].join(' ').toLowerCase();
    return category.keywords.some(keyword => haystack.includes(keyword.toLowerCase()));
}

function applySort(baths, criteria) {
    const sorted = [...baths];
    if (criteria === 'default') {
        // Lead the guide with the photographic sample; retain catalogue order for the other places.
        sorted.sort((a, b) => Number(b.id === 'szt-lukacs-gyogyfurdo') - Number(a.id === 'szt-lukacs-gyogyfurdo'));
    } else if (criteria === 'price-asc' || criteria === 'price-desc') {
        const prices = new Map(baths.map(bath => [bath, bathInfo.dayTicketPrice(bath)]));
        sorted.sort((a, b) => {
            const first = prices.get(a);
            const second = prices.get(b);
            if (first === null || second === null) return Number(first === null) - Number(second === null);
            return criteria === 'price-asc' ? first - second : second - first;
        });
    } else if (criteria === 'rating-desc') sorted.sort((a, b) => (bathInfo.reviewScore(b) ?? -Infinity) - (bathInfo.reviewScore(a) ?? -Infinity));
    else if (criteria === 'distance-asc' && state.userLocation) {
        sorted.sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
    }
    return sorted;
}

function formatPrice(bath) {
    const field = bath.operations?.price;
    if (!bathInfo.current(field)) return null;
    return field.value ? field.value + ' · ' + bathInfo.date(field.verifiedAt) : null;
}

function formatRating(bath) {
    const score = bathInfo.reviewScore(bath);
    if (score === null) return null;
    return score.toLocaleString('hu-HU', { maximumFractionDigits: 1 }) + '/5 · ' + bath.feedback.ratedCount + ' értékelés';
}

function updateListSummary(visibleCount, totalCount) {
    const el = document.getElementById('list-summary');
    if (!el) return;
    const count = Number(state.activeCounties.size !== state.allCounties.length)
        + Number(state.indicationFilter !== 'all') + Number(state.sortCriteria !== 'default')
        + Number(document.getElementById('visit-filter').value !== 'all');
    el.textContent = visibleCount === totalCount ? visibleCount + ' fürdő' : visibleCount + ' / ' + totalCount + ' fürdő';
    document.getElementById('filter-count').textContent = count ? ' (' + count + ')' : '';
    document.getElementById('clear-search-btn').hidden = !document.getElementById('search-input').value;
    document.getElementById('show-results').textContent = 'Találatok megtekintése (' + visibleCount + ')';
}

async function calculateDistancesAndSort() {
    const addressInput = document.getElementById('user-address');
    const statusEl = document.getElementById('geo-status');
    const query = addressInput.value.trim();
    if (!query) return;

    statusEl.textContent = "Keresés...";
    statusEl.style.color = "#64748b";

    try {
        const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=1`);
        const data = await response.json();

        if (data && data.length > 0) {
            const lat = parseFloat(data[0].lat);
            const lon = parseFloat(data[0].lon);
            state.userLocation = { lat, lon };

            state.baths.forEach(bath => {
                bath.distance = calculateHaversine(lat, lon, bath.lat, bath.lon);
                if (state.markers[bath.id]) {
                    state.markers[bath.id].setPopupContent(createPopupContent(bath));
                }
            });

            state.sortCriteria = 'distance-asc';
            applyFiltersAndRender();

            if (state.map) {
                showStartingPoint();
                fitMapToMarkers();
            }
            statusEl.textContent = "Siker!";
            statusEl.style.color = "var(--secondary)";
        } else {
            statusEl.textContent = "Nem található cím.";
            statusEl.style.color = "red";
        }
    } catch (err) {
        console.error(err);
        statusEl.textContent = "Hiba.";
        statusEl.style.color = "red";
    }
}

function showStartingPoint() {
    const {lat, lon} = state.userLocation;
    if (state.userMarker) {
        state.userMarker.setLatLng([lat, lon]);
    } else {
        state.userMarker = L.marker([lat, lon], {
            icon: L.divIcon({
                className: 'user-marker',
                html: '<i class="fa-solid fa-house" aria-hidden="true"></i>',
                iconSize: [24, 24], iconAnchor: [12, 12]
            })
        }).addTo(state.map).bindPopup('Kiindulási cím');
    }
}

function calculateHaversine(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * (Math.PI / 180);
    const dLon = (lon2 - lon1) * (Math.PI / 180);
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
}

// A live badge needs an unambiguous, daily schedule in the bath's time zone.
function getOpenStatus(field) {
    const unknown = {text: '', className: 'status-unknown'};
    if (!bathInfo.current(field)) return unknown;
    const value = (field.value || '').trim();
    if (/^(?:zárva|átmenetileg zárva)\.?$/iu.test(value)) return {text: 'Zárva', className: 'status-closed'};
    const range = value.match(/^(?:mindennap|minden nap|naponta|hétfőtől vasárnapig)\s*:?\s*(\d{1,2}):(\d{2})\s*[–−-]\s*(\d{1,2}):(\d{2})\.?$/iu);
    if (!range) return unknown;
    const [, h1, m1, h2, m2] = range.map(Number);
    const start = h1 * 60 + m1, end = h2 * 60 + m2;
    if (h1 > 23 || h2 > 24 || m1 > 59 || m2 > 59 || end > 1440 || end <= start) return unknown;
    const clock = new Intl.DateTimeFormat('en-GB', {timeZone: 'Europe/Budapest', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'});
    const [hour, minute] = clock.format(new Date()).split(':').map(Number);
    const open = hour * 60 + minute >= start && hour * 60 + minute < end;
    return open ? {text: 'Nyitva', className: 'status-open'} : {text: 'Zárva', className: 'status-closed'};
}
