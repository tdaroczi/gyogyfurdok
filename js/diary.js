const diary = (() => {
    const byId = id => document.getElementById(id);
    const dialog = byId('diary-dialog');
    const filter = byId('visit-filter');
    const tabs = typeof BroadcastChannel === 'function' ? new BroadcastChannel('furdo-session') : null;
    const dayInHungary = new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Europe/Budapest', year: 'numeric', month: '2-digit', day: '2-digit'
    });
    let signedIn = false;
    let visits = [];
    const latestVisits = new Map();
    let selectedBath = null;
    let busy = false;
    let version = 0;
    let page = 'loading';

    function show(next, message = '') {
        page = next;
        byId('diary-status').textContent = message;
        byId('diary-guest').hidden = next !== 'guest';
        byId('diary-recovery').hidden = next !== 'recovery';
        byId('diary-history').hidden = next !== 'member';
        byId('diary-add').hidden = next !== 'member' || !selectedBath;
        byId('diary-logout').hidden = next !== 'member';
        byId('diary-retry').hidden = next !== 'error';
        byId('diary-close').disabled = next === 'recovery' || busy;
        if (next === 'member' && selectedBath) {
            byId('visit-bath-name').textContent = selectedBath.name;
            byId('visit-date').max = dayInHungary.format(new Date());
            if (!byId('visit-date').value) byId('visit-date').value = byId('visit-date').max;
        }
    }

    async function request(body) {
        const options = { cache: 'no-store', credentials: 'same-origin' };
        if (body) Object.assign(options, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        const response = await fetch('/.netlify/functions/diary', options);
        const data = await response.json().catch(() => null);
        if (!response.ok || !data) {
            const error = new Error(data?.error || 'A napló most nem érhető el. Próbáld újra.');
            error.status = response.status;
            throw error;
        }
        return data;
    }

    function setAccount(member, entries = []) {
        if (!member) entries = [];
        const redraw = signedIn !== member || JSON.stringify(visits) !== JSON.stringify(entries);
        signedIn = member;
        visits = entries;
        latestVisits.clear();
        for (const {bathId, date} of entries) {
            if (date > (latestVisits.get(bathId) || '')) latestVisits.set(bathId, date);
        }
        byId('visit-filter-group').hidden = !member;
        if (!member) filter.value = 'all';
        if (redraw && state.baths.length) applyFiltersAndRender();
        const list = byId('diary-visits');
        list.replaceChildren();
        byId('diary-empty').hidden = entries.length > 0;
        if (!member) return;
        const sorted = [...entries].sort((a, b) => b.date.localeCompare(a.date));
        for (const visit of sorted) {
            const bath = state.baths.find(item => item.id === visit.bathId);
            const li = document.createElement('li');
            const label = document.createElement('span');
            label.textContent = bath?.name || visit.bathId;
            const date = document.createElement('time');
            date.dateTime = visit.date;
            date.textContent = visit.date.replaceAll('-', '. ') + '.';
            label.append(date);
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = 'Törlés';
            button.setAttribute('aria-label', label.textContent + ' törlése');
            button.addEventListener('click', () => {
                if (window.confirm('Törlöd ezt a látogatást a naplódból?')) {
                    mutate({ action: 'remove', bathId: visit.bathId, date: visit.date }, 'A látogatást töröltük.');
                }
            });
            li.append(label, button);
            list.append(li);
        }
    }

    async function refresh(message = '') {
        const current = ++version;
        try {
            const data = await request();
            if (version !== current) return;
            if (typeof data.signedIn !== 'boolean' || !Array.isArray(data.visits)) throw new Error();
            setAccount(data.signedIn, data.visits);
            show(signedIn ? 'member' : 'guest', message);
        } catch {
            if (version !== current) return;
            setAccount(false);
            show('error', 'A napló betöltése nem sikerült. Próbáld újra.');
        }
    }

    function lock(value) {
        busy = value;
        dialog.querySelectorAll('button').forEach(button => { button.disabled = value; });
        byId('diary-close').disabled = value || page === 'recovery';
    }

    async function mutate(body, success = '') {
        if (busy) return;
        const current = ++version;
        lock(true);
        byId('diary-status').textContent = 'Egy pillanat…';
        try {
            const result = await request(body);
            if (version !== current) return;
            if (body.action === 'register') {
                byId('recovery-code').value = result.code;
                tabs?.postMessage('session');
                show('recovery');
                byId('recovery-code').focus();
                return;
            }
            if (body.action === 'logout' || body.action === 'login') {
                byId('login-code').value = '';
                setAccount(false);
                tabs?.postMessage('session');
            } else {
                tabs?.postMessage('visits');
            }
            await refresh(success);
        } catch (error) {
            if (version !== current) return;
            if (error.status === 401 && signedIn) {
                setAccount(false);
                show('guest', 'A munkameneted lejárt. Lépj be újra a belépőkódoddal.');
            } else {
                byId('diary-status').textContent = error.message || 'A művelet nem sikerült.';
            }
        } finally {
            lock(false);
        }
    }

    function showDialog(bath) {
        selectedBath = bath;
        byId('visit-date').value = '';
        if (!dialog.open) dialog.showModal();
        byId('diary-title').focus();
        if (page === 'recovery') return;
        show('loading', 'Napló betöltése…');
        refresh();
    }

    function open(bath = null) {
        if (!dialog.open && !history.state?.diaryOpen) {
            history.pushState({ ...history.state, diaryOpen: true, diaryBathId: bath?.id || null }, '');
        }
        showDialog(bath);
    }

    function requestClose() {
        if (busy || page === 'recovery') return;
        if (history.state?.diaryOpen) history.back();
        else dialog.close();
    }

    window.addEventListener('popstate', event => {
        if (event.state?.diaryOpen) {
            if (!dialog.open) showDialog(state.baths.find(item => item.id === event.state.diaryBathId) || null);
        } else if (dialog.open) {
            if (busy || page === 'recovery') {
                history.pushState({ ...event.state, diaryOpen: true, diaryBathId: selectedBath?.id || null }, '');
                event.stopImmediatePropagation();
            } else {
                dialog.close();
            }
        }
    }, { capture: true });

    byId('open-diary').addEventListener('click', () => open());
    byId('diary-close').addEventListener('click', requestClose);
    dialog.addEventListener('cancel', event => {
        event.preventDefault();
        requestClose();
    });
    dialog.addEventListener('close', () => {
        if (dialog.open) return;
        byId('login-code').value = '';
        selectedBath = null;
        if (document.activeElement === document.body) byId('open-diary').focus();
    });
    byId('diary-login').addEventListener('submit', event => {
        event.preventDefault();
        mutate({ action: 'login', code: byId('login-code').value });
    });
    byId('diary-register').addEventListener('click', () => mutate({ action: 'register' }));
    byId('diary-copy').addEventListener('click', async () => {
        const code = byId('recovery-code');
        try {
            await navigator.clipboard.writeText(code.value);
            byId('diary-status').textContent = 'A belépőkódot kimásoltuk.';
        } catch {
            code.focus();
            code.select();
            byId('diary-status').textContent = 'A kódot kijelöltük. Másold ki és mentsd el.';
        }
    });
    byId('diary-ack').addEventListener('click', () => {
        byId('recovery-code').value = '';
        show('loading', 'Napló betöltése…');
        refresh();
    });
    byId('diary-add').addEventListener('submit', event => {
        event.preventDefault();
        if (selectedBath) mutate({ action: 'add', bathId: selectedBath.id, date: byId('visit-date').value }, 'A látogatás szerepel a naplódban.');
    });
    byId('diary-logout').addEventListener('click', () => mutate({ action: 'logout' }, 'Kijelentkeztél.'));
    byId('diary-retry').addEventListener('click', () => refresh());
    filter.addEventListener('change', () => applyFiltersAndRender());
    function clearSessionView() {
        version++;
        byId('recovery-code').value = '';
        byId('login-code').value = '';
        setAccount(false);
        show('loading');
        refresh();
    }
    tabs?.addEventListener('message', event => {
        if (event.data === 'session') clearSessionView();
        else if (!busy && page !== 'recovery') refresh();
    });
    window.addEventListener('pageshow', event => { if (event.persisted) clearSessionView(); });
    document.addEventListener('visibilitychange', () => {
        if (signedIn && !document.hidden && !busy && page !== 'recovery') refresh();
    });
    return {
        open, refresh,
        blocksNavigation: () => dialog.open && (busy || page === 'recovery'),
        latestVisitDate: bathId => latestVisits.get(bathId) || '',
        includes: bathId => !signedIn || filter.value === 'all' || (filter.value === 'visited') === latestVisits.has(bathId)
    };
})();
