const state = {
    baths: [...bathData],
    filteredBaths: [],
    userLocation: null,
    map: null,
    clusterGroup: null,
    markers: {},
    activeId: null,
    userMarker: null,
    highlightMarker: null,
    activeCounties: new Set(["Budapest", "Pest", "Heves", "Bács-Kiskun"]),
    sortCriteria: "default"
};

const HUNGARY_CENTER = [47.2, 19.5];
const DEFAULT_ZOOM = 7;

document.addEventListener('DOMContentLoaded', () => {
    initMap();
    applyFiltersAndRender();
    setupEventListeners();
});

function initMap() {
    state.map = L.map('map').setView(HUNGARY_CENTER, DEFAULT_ZOOM);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors'
    }).addTo(state.map);

    state.clusterGroup = L.markerClusterGroup({
        showCoverageOnHover: false,
        spiderfyOnMaxZoom: true,
        maxClusterRadius: 45
    });
    state.map.addLayer(state.clusterGroup);

    renderMarkers(state.baths);
    fitMapToMarkers();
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
    if (!state.map || markers.length === 0) return;
    const group = new L.featureGroup(markers);
    state.map.fitBounds(group.getBounds().pad(0.12));
}

function createPopupContent(bath) {
    const status = getOpenStatus(bath.hours, bath.closedNote);
    const indicationsHtml = bath.indications && bath.indications.length > 0
        ? `<div class="popup-row" style="flex-wrap:wrap;"><i class="fa-solid fa-heart-pulse"></i> ${bath.indications.join(', ')}</div>`
        : '';
    const closedHtml = bath.closedNote
        ? `<div class="popup-row"><i class="fa-solid fa-triangle-exclamation"></i> ${bath.closedNote}</div>`
        : '';
    return `
        <div class="popup-content">
            <div style="display:flex; justify-content:space-between; align-items:start; margin-bottom:0.5rem; border-bottom:1px solid #eee; padding-bottom:0.5rem;">
                <h3 style="margin:0; border:none; padding:0;">${bath.name}</h3>
                <span class="status-badge ${status.className}">
                    <span class="status-dot"></span>${status.text}
                </span>
            </div>
            <div class="popup-row"><i class="fa-solid fa-map-pin"></i> ${bath.address}</div>
            <div class="popup-row"><i class="fa-solid fa-clock"></i> ${bath.hours}</div>
            <div class="popup-row"><i class="fa-solid fa-money-bill-wave"></i> ${bath.price.toLocaleString()} Ft</div>
            <div class="popup-row"><i class="fa-solid fa-star"></i> ${bath.rating}/5</div>
            ${closedHtml}
            ${indicationsHtml}
            ${bath.distance ? `<div class="popup-row"><i class="fa-solid fa-route"></i> ${bath.distance.toFixed(1)} km</div>` : ''}
            
            <div class="action-buttons">
                <a href="https://www.google.com/search?hl=hu&q=${encodeURIComponent(bath.name + ' vélemények')}" target="_blank" class="btn-action" title="Google Vélemények">
                    <i class="fa-brands fa-google"></i>
                </a>
                <a href="https://www.google.com/maps/dir/?api=1&destination=${bath.lat},${bath.lon}" target="_blank" class="btn-action" title="Útvonaltervezés">
                    <i class="fa-solid fa-diamond-turn-right"></i>
                </a>
            </div>
        </div>
    `;
}

function renderList(baths) {
    const listContainer = document.getElementById('bath-list');
    listContainer.innerHTML = '';
    baths.forEach(bath => {
        const status = getOpenStatus(bath.hours, bath.closedNote);
        const indicationsText = bath.indications && bath.indications.length > 0
            ? bath.indications.slice(0, 3).join(', ') + (bath.indications.length > 3 ? '...' : '')
            : '';
        const closedText = bath.closedNote
            ? `<p class="closed-note"><i class="fa-solid fa-triangle-exclamation" style="color:var(--accent);margin-right:0.35rem;"></i>${bath.closedNote}</p>`
            : '';
        const card = document.createElement('div');
        card.className = `bath-card ${state.activeId === bath.id ? 'active' : ''}`;
        card.dataset.id = bath.id;
        card.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:start;">
                <h3>${bath.name}</h3>
                <span class="status-badge ${status.className}">
                    <span class="status-dot"></span>${status.text}
                </span>
            </div>
            <div class="meta">
                <div class="bath-tag price-tag"><i class="fa-solid fa-tag"></i> ${bath.price.toLocaleString()} Ft</div>
                <div class="bath-tag rating-tag"><i class="fa-solid fa-star"></i> ${bath.rating}</div>
                ${bath.distance ? `<div class="bath-tag"><i class="fa-solid fa-route"></i> ${bath.distance.toFixed(1)} km</div>` : ''}
            </div>
            ${indicationsText ? `<p class="indications"><i class="fa-solid fa-heart-pulse" style="color:var(--secondary);margin-right:0.3rem;"></i>${indicationsText}</p>` : ''}
            ${closedText}
            <p class="description">${bath.description}</p>
            <div class="action-buttons" onclick="event.stopPropagation()">
                <a href="https://www.google.com/search?hl=hu&q=${encodeURIComponent(bath.name + ' vélemények')}" target="_blank" class="btn-action">
                    <i class="fa-brands fa-google"></i> Vélemények
                </a>
                <a href="https://www.google.com/maps/dir/?api=1&destination=${bath.lat},${bath.lon}" target="_blank" class="btn-action">
                     <i class="fa-solid fa-diamond-turn-right"></i> Odavezet
                </a>
            </div>
        `;
        card.addEventListener('click', () => zoomToBath(bath.id));
        listContainer.appendChild(card);
    });
}

function setActiveBath(id) {
    state.activeId = id;
    document.querySelectorAll('.bath-card').forEach(el => {
        el.classList.toggle('active', parseInt(el.dataset.id) === id);
    });
    const card = document.querySelector(`.bath-card[data-id="${id}"]`);
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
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
            state.markers[id].openPopup();
        }, 300);

        setActiveBath(id);
    }
}

function setupEventListeners() {
    const sortSelect = document.getElementById('sort-select');
    const distanceGroup = document.getElementById('distance-group');
    const calcDistanceBtn = document.getElementById('calc-distance-btn');
    const addressInput = document.getElementById('user-address');
    const countyFilters = document.getElementById('county-filters');

    sortSelect.addEventListener('change', (e) => {
        state.sortCriteria = e.target.value;
        if (e.target.value === 'distance-asc') {
            distanceGroup.style.display = 'block';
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
        applyFiltersAndRender();
    });

    // NEW: Scroll Indicator Logic
    const listContainer = document.getElementById('bath-list');
    const scrollIndicator = document.getElementById('scroll-indicator');

    const checkScroll = () => {
        // Buffer of 20px
        if (listContainer.scrollTop + listContainer.clientHeight >= listContainer.scrollHeight - 20) {
            scrollIndicator.classList.add('hidden');
        } else {
            scrollIndicator.classList.remove('hidden');
        }
    };

    listContainer.addEventListener('scroll', checkScroll);

    // Initial check after rendering
    setTimeout(checkScroll, 100);
}

function applyFiltersAndRender() {
    const filtered = state.baths.filter(bath => state.activeCounties.has(bath.county));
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

function applySort(baths, criteria) {
    const sorted = [...baths];
    if (criteria === 'price-asc') sorted.sort((a, b) => a.price - b.price);
    else if (criteria === 'price-desc') sorted.sort((a, b) => b.price - a.price);
    else if (criteria === 'rating-desc') sorted.sort((a, b) => b.rating - a.rating);
    else if (criteria === 'distance-asc' && state.userLocation) {
        sorted.sort((a, b) => (a.distance || Infinity) - (b.distance || Infinity));
    }
    return sorted;
}

function updateListSummary(visibleCount, totalCount) {
    const el = document.getElementById('list-summary');
    if (!el) return;
    const countyCount = state.activeCounties.size;
    const countiesText = countyCount === 0 ? 'nincs kiválasztva' : `${countyCount} megye`;
    el.textContent = `${visibleCount} / ${totalCount} fürdő · ${countiesText}`;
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

            if (state.userMarker) state.userMarker.setLatLng([lat, lon]);
            else {
                state.userMarker = L.marker([lat, lon], {
                    icon: L.divIcon({
                        className: 'user-marker',
                        html: '<i class="fa-solid fa-house-user" style="color: #ef4444; font-size: 24px;"></i>',
                        iconSize: [24, 24],
                        iconAnchor: [12, 12]
                    })
                }).addTo(state.map).bindPopup("Az Ön Címe").openPopup();
            }

            // Fit bounds
            const markers = Object.values(state.markers);
            if (markers.length > 0) {
                const group = new L.featureGroup([...markers, state.userMarker]);
                state.map.fitBounds(group.getBounds().pad(0.1));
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

// --- NEW: Open Status Logic with comma support ---
function getOpenStatus(hoursString, closedNote) {
    // Example: "07:00 - 19:00" OR "06:00 - 12:00, 15:00 - 21:00"
    // Or day-specific: "Hétfő: ZÁRVA; Kedd: 10:00 - 20:00; ..."
    if (closedNote) return { isOpen: false, text: 'Zárva', className: 'status-closed' };
    if (!hoursString) return { isOpen: false, text: 'Ismeretlen', className: 'status-closed' };

    const now = new Date();
    const currentHour = now.getHours();
    const currentMinute = now.getMinutes();
    const currentTotalMinutes = currentHour * 60 + currentMinute;

    try {
        const parseIntervals = (value) => {
            const intervals = value.split(',');
            for (const interval of intervals) {
                const parts = interval.trim().split('-');
                if (parts.length !== 2) continue;

                const startParts = parts[0].trim().split(':');
                const endParts = parts[1].trim().split(':');

                const startMinutes = parseInt(startParts[0], 10) * 60 + parseInt(startParts[1], 10);
                const endMinutes = parseInt(endParts[0], 10) * 60 + parseInt(endParts[1], 10);

                if (Number.isNaN(startMinutes) || Number.isNaN(endMinutes)) continue;
                if (currentTotalMinutes >= startMinutes && currentTotalMinutes < endMinutes) return true;
            }
            return false;
        };

        const dayNames = ['Vasárnap', 'Hétfő', 'Kedd', 'Szerda', 'Csütörtök', 'Péntek', 'Szombat'];
        if (/(Hétfő|Kedd|Szerda|Csütörtök|Péntek|Szombat|Vasárnap)/i.test(hoursString)) {
            const todayName = dayNames[now.getDay()];
            const segments = hoursString.split(';').map(s => s.trim()).filter(Boolean);
            let todayValue = null;

            for (const segment of segments) {
                const idx = segment.indexOf(':');
                if (idx === -1) continue;
                const label = segment.slice(0, idx).trim();
                const value = segment.slice(idx + 1).trim();
                const labelDays = label.split(',').map(d => d.trim().toLowerCase());
                if (labelDays.includes(todayName.toLowerCase())) {
                    todayValue = value;
                    break;
                }
            }

            if (!todayValue) return { isOpen: false, text: 'Ismeretlen', className: 'status-closed' };
            if (/zárva/i.test(todayValue)) return { isOpen: false, text: 'Zárva', className: 'status-closed' };

            const isOpen = parseIntervals(todayValue);
            return isOpen
                ? { isOpen: true, text: 'Nyitva', className: 'status-open' }
                : { isOpen: false, text: 'Zárva', className: 'status-closed' };
        }

        // Split by comma for multiple intervals
        if (parseIntervals(hoursString)) {
            return { isOpen: true, text: 'Nyitva', className: 'status-open' };
        } else {
            return { isOpen: false, text: 'Zárva', className: 'status-closed' };
        }
    } catch (err) {
        console.error("Error parsing time:", hoursString);
        return { isOpen: false, text: 'Ismeretlen', className: 'status-closed' };
    }
}
