/* ═══════════════════════════════════════════════════
   BUDGET TRACKER — Android Edition
   script.js — Core & Helpers
   ═══════════════════════════════════════════════════ */

/* ─── Format Rupiah ─── */
const fmtRp = (n) => {
    if (n === null || n === undefined || isNaN(n)) return 'Rp 0';
    const sign = n < 0 ? '−' : '';
    return sign + 'Rp ' + Math.abs(Math.round(n)).toLocaleString('id-ID');
};

/* ─── Fetch API wrapper ─── */
const api = async (url, opts = {}) => {
    try {
        const res = await fetch(url, {
            headers: { 'Content-Type': 'application/json' },
            ...opts
        });
        const data = await res.json();
        if (!res.ok && data.error) {
            return { ...data, _status: res.status };
        }
        return data;
    } catch (e) {
        console.error('API error:', url, e);
        return { error: 'Gagal terhubung ke server' };
    }
};

/* ─── Datetime helper ─── */
const toLocalDatetime = (d) => {
    const off = d.getTimezoneOffset();
    return new Date(d.getTime() - off * 60000).toISOString().slice(0, 16);
};

const formatDate = (iso) => {
    if (!iso) return '-';
    const d = new Date(iso);
    return d.toLocaleDateString('id-ID', {
        day: '2-digit', month: 'short', year: 'numeric'
    });
};

const formatDateShort = (iso) => {
    if (!iso) return '-';
    const d = new Date(iso);
    return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
};

/* ─── Toast ─── */
function toast(msg, type = 'info', duration = 3000) {
    const root = document.getElementById('toastRoot');
    if (!root) return;
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    const icons = { success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️' };
    el.innerHTML = `<span>${icons[type] || ''}</span><span>${msg}</span>`;
    root.appendChild(el);
    setTimeout(() => {
        el.style.opacity = '0';
        el.style.transform = 'translateY(-10px)';
        el.style.transition = 'all .3s';
        setTimeout(() => el.remove(), 300);
    }, duration);
}

/* ─── Confirm dialog ─── */
function confirmDialog(title, message, okText = 'Ya', danger = false) {
    return new Promise((resolve) => {
        const root = document.getElementById('confirmRoot');
        root.innerHTML = `
            <div class="confirm-box">
                <div class="confirm-title">${title}</div>
                <div class="confirm-message">${message}</div>
                <div class="confirm-actions">
                    <button class="btn btn-secondary" id="cfCancel">Batal</button>
                    <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="cfOk">${okText}</button>
                </div>
            </div>
        `;
        root.classList.add('active');
        const close = (val) => {
            root.classList.remove('active');
            root.innerHTML = '';
            resolve(val);
        };
        document.getElementById('cfCancel').onclick = () => close(false);
        document.getElementById('cfOk').onclick = () => close(true);
        root.onclick = (e) => { if (e.target === root) close(false); };
    });
}

/* ─── Modal helper ─── */
function openModal(html, onMount) {
    const root = document.getElementById('modalRoot');
    root.innerHTML = `
        <div class="modal active" id="activeModal">
            <div class="modal-content">${html}</div>
        </div>
    `;
    const modal = document.getElementById('activeModal');
    modal.onclick = (e) => {
        if (e.target === modal) closeModal();
    };
    if (onMount) onMount(modal);
}

function closeModal() {
    const root = document.getElementById('modalRoot');
    root.innerHTML = '';
}

/* ─── Theme Manager ─── */
const THEME_KEY = 'bt_theme';

function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    const icon = document.getElementById('themeIcon');
    if (icon) {
        icon.textContent = theme === 'dark' ? '☀️' :
                           theme === 'light' ? '🌙' : '🌓';
    }
    // update meta theme-color
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
        const isDark = theme === 'dark' ||
            (theme === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
        meta.setAttribute('content', isDark ? '#1a2029' : '#667eea');
    }
}

function initTheme() {
    const saved = localStorage.getItem(THEME_KEY) || 'auto';
    applyTheme(saved);

    const btn = document.getElementById('btnThemeToggle');
    if (btn) {
        btn.onclick = () => {
            const current = localStorage.getItem(THEME_KEY) || 'auto';
            const next = current === 'auto' ? 'light' :
                         current === 'light' ? 'dark' : 'auto';
            localStorage.setItem(THEME_KEY, next);
            applyTheme(next);
            toast(`Tema: ${next === 'auto' ? 'Auto' : next === 'light' ? 'Terang' : 'Gelap'}`,
                  'info', 1500);
        };
    }

    // Update theme-color saat sistem berubah
    window.matchMedia('(prefers-color-scheme: dark)')
        .addEventListener('change', () => {
            if ((localStorage.getItem(THEME_KEY) || 'auto') === 'auto') {
                applyTheme('auto');
            }
        });
}

/* ─── Bottom nav active state ─── */
function initNav() {
    const path = window.location.pathname;
    const map = {
        '/': 'index',
        '/transactions': 'transactions',
        '/assets': 'assets',
        '/reports': 'reports',
        '/settings': 'settings',
    };
    const page = map[path] || 'index';
    document.querySelectorAll('.nav-item').forEach(el => {
        el.classList.toggle('active', el.dataset.page === page);
    });
}

/* ─── Global state ─── */
const state = {
    categories: [],
    accounts: [],
    creditCards: [],
    loans: [],
    assets: [],
    filter: {
        period: '30d',
        type: 'all',
        categoryId: 'all',
        start: null,
        end: null,
    },
};

/* ─── Date range helper ─── */
function computeDateRange(period, customStart, customEnd) {
    const now = new Date();
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    let start;

    switch (period) {
        case '7d':  start = new Date(end); start.setDate(end.getDate() - 7); break;
        case '30d': start = new Date(end); start.setDate(end.getDate() - 30); break;
        case 'this-month': start = new Date(now.getFullYear(), now.getMonth(), 1); break;
        case '3m':  start = new Date(end); start.setMonth(end.getMonth() - 3); break;
        case '6m':  start = new Date(end); start.setMonth(end.getMonth() - 6); break;
        case '1y':  start = new Date(end); start.setFullYear(end.getFullYear() - 1); break;
        case 'custom':
            return {
                start: customStart ? new Date(customStart) : null,
                end: customEnd ? new Date(new Date(customEnd).getTime() + 86400000) : null,
            };
        default:
            start = new Date(end); start.setDate(end.getDate() - 30);
    }
    return { start, end };
}

/* ─── Bootstrap ─── */
document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    initNav();
});

/* ═══════════════════════════════════════════════════
   DASHBOARD PAGE
   ═══════════════════════════════════════════════════ */
async function initDashboardPage() {
    document.getElementById('fabAddTxn').onclick = () => openTxnModal();
    document.getElementById('btnManageBudget').onclick = () => openBudgetManager();
    document.getElementById('btnAddBudget').onclick = () => openBudgetModal();

    await Promise.all([
        loadCategories(),
        loadAccounts(),
        loadCreditCards(),
    ]);

    await Promise.all([
        loadWealthSummary(),
        loadMonthSummary(),
        loadBudgetSummary(),
        loadBudgetList(),
        loadRecentTransactions(),
    ]);
}

async function loadCategories() {
    state.categories = await api('/api/categories');
}

async function loadAccounts() {
    state.accounts = await api('/api/accounts');
}

async function loadCreditCards() {
    state.creditCards = await api('/api/credit-cards');
}

async function loadWealthSummary() {
    const accs = state.accounts;
    const totalCash = accs.reduce((s, a) => s + a.balance, 0);
    const totalAsset = accs.reduce((s, a) => s + a.asset_value, 0);

    document.getElementById('sWealth').textContent = fmtRp(totalCash + totalAsset);
    document.getElementById('sWealthDetail').textContent =
        `Uang: ${fmtRp(totalCash)} • Aset: ${fmtRp(totalAsset)}`;

    // Render akun horizontal
    const scroll = document.getElementById('accountsScroll');
    if (accs.length === 0) {
        scroll.innerHTML = '<div class="empty-state"><span class="emoji">💼</span><p>Belum ada akun</p></div>';
        return;
    }
    scroll.innerHTML = accs.map(a => `
        <div class="account-card" style="border-left-color:${a.color}">
            <div class="acc-icon">${a.icon}</div>
            <div class="acc-name">${a.name}</div>
            <div class="acc-balance ${a.balance < 0 ? 'negative' : ''}">${fmtRp(a.balance)}</div>
        </div>
    `).join('');
}

async function loadMonthSummary() {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 1);

    const data = await api(`/api/stats/filtered?start=${start.toISOString()}&end=${end.toISOString()}&type=all`);
    document.getElementById('sIncome').textContent = fmtRp(data.total_income || 0);
    document.getElementById('sExpense').textContent = fmtRp(data.total_expense || 0);
}

async function loadBudgetSummary() {
    const data = await api('/api/budgets/summary');
    const card = document.getElementById('budgetSummaryCard');

    if (!data || data.category_count === 0) {
        card.innerHTML = `
            <div class="empty-state" style="padding:20px">
                <span class="emoji">🎯</span>
                <p>Belum ada anggaran bulan ini</p>
                <small>Tap "Atur" untuk mulai</small>
            </div>`;
        return;
    }

    const pct = Math.min(100, data.percentage);
    const barColor = pct >= 100 ? 'danger' : pct >= 80 ? 'warning' : 'success';

    card.innerHTML = `
        <div class="flex-between mb-2">
            <span class="summary-label">Terpakai</span>
            <span class="budget-pct ${data.total_used > data.total_budget ? 'over' : ''}">
                ${data.percentage.toFixed(1)}%
            </span>
        </div>
        <div class="summary-value" style="font-size:1.15rem">
            ${fmtRp(data.total_used)} <span style="color:var(--text-muted);font-size:.8rem;font-weight:400">/ ${fmtRp(data.total_budget)}</span>
        </div>
        <div class="progress mt-2">
            <div class="progress-bar ${barColor}" style="width:${pct}%"></div>
        </div>
        <div class="summary-sub mt-1">
            Sisa: <strong>${fmtRp(data.total_remaining)}</strong> • ${data.category_count} kategori
        </div>
    `;
}

async function loadBudgetList() {
    const data = await api('/api/budgets');
    const container = document.getElementById('budgetList');

    if (!data || data.length === 0) {
        container.innerHTML = '';
        return;
    }

    container.innerHTML = data.map(b => {
        const pct = Math.min(100, b.percentage);
        const barColor = b.is_over ? 'danger' : pct >= 80 ? 'warning' : 'success';
        return `
            <div class="budget-card">
                <div class="budget-head">
                    <div class="budget-icon" style="background:${b.category_color}22;color:${b.category_color}">
                        ${b.category_icon}
                    </div>
                    <div class="budget-info">
                        <div class="budget-name">${b.category_name}</div>
                        <div class="budget-amounts">
                            <span>${fmtRp(b.used)} / ${fmtRp(b.amount)}</span>
                            <span class="${b.is_over ? 'text-danger' : ''}">${b.percentage.toFixed(0)}%</span>
                        </div>
                    </div>
                    <button class="txn-delete" data-bid="${b.id}" title="Hapus">✕</button>
                </div>
                <div class="progress">
                    <div class="progress-bar ${barColor}" style="width:${pct}%"></div>
                </div>
            </div>
        `;
    }).join('');

    container.querySelectorAll('[data-bid]').forEach(btn => {
        btn.onclick = async () => {
            const ok = await confirmDialog(
                'Hapus Anggaran?',
                'Anggaran kategori ini akan dihapus. Transaksi tidak terpengaruh.',
                'Hapus', true
            );
            if (!ok) return;
            await api('/api/budgets/' + btn.dataset.bid, { method: 'DELETE' });
            toast('Anggaran dihapus', 'success');
            await Promise.all([loadBudgetSummary(), loadBudgetList()]);
        };
    });
}

async function loadRecentTransactions() {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 1);

    const txns = await api(`/api/transactions?start=${start.toISOString()}&end=${end.toISOString()}`);
    const list = document.getElementById('recentTxnList');

    if (!txns || txns.length === 0) {
        list.innerHTML = `
            <li class="empty-state" style="padding:20px">
                <span class="emoji">📭</span>
                <p>Belum ada transaksi</p>
                <small>Tap tombol + untuk mulai mencatat</small>
            </li>`;
        return;
    }

    list.innerHTML = txns.slice(0, 10).map(t => renderTxnItem(t)).join('');
    bindTxnDelete(list, () => {
        loadWealthSummary();
        loadMonthSummary();
        loadRecentTransactions();
    });
}

/* ─── Render item transaksi (reusable) ─── */
function renderTxnItem(t) {
    const sign = t.type === 'expense' ? '−' : (t.type === 'transfer' ? '⇄' : '+');
    let accInfo = '';
    if (t.credit_card_name) accInfo = ` • 💳 ${t.credit_card_name}`;
    else if (t.account_name && t.account_name !== '—') accInfo = ` • ${t.account_icon} ${t.account_name}`;

    return `
        <li class="txn-item" data-tid="${t.id}">
            <div class="txn-icon" style="background:${t.category_color}22;color:${t.category_color}">
                ${t.category_icon}
            </div>
            <div class="txn-info">
                <strong>${t.category_name}</strong>
                <small>${formatDate(t.date)}${accInfo}${t.note ? ' • ' + t.note : ''}</small>
            </div>
            <span class="txn-amount ${t.type}">${sign} ${fmtRp(t.amount)}</span>
            <button class="txn-delete" data-tid="${t.id}" title="Hapus">✕</button>
        </li>
    `;
}

function bindTxnDelete(container, onDeleted) {
    container.querySelectorAll('.txn-delete').forEach(btn => {
        btn.onclick = async () => {
            const ok = await confirmDialog(
                'Hapus Transaksi?',
                'Transaksi ini akan dihapus dan efeknya dikembalikan (saldo, CC, KPR, aset).',
                'Hapus', true
            );
            if (!ok) return;
            const res = await api('/api/transactions/' + btn.dataset.tid, { method: 'DELETE' });
            if (res.error) return toast(res.error, 'error');
            toast('Transaksi dihapus', 'success');
            if (onDeleted) onDeleted();
        };
    });
}

/* ═══════════════════════════════════════════════════
   TRANSACTIONS PAGE
   ═══════════════════════════════════════════════════ */
async function initTransactionsPage() {
    document.getElementById('fabAddTxn').onclick = () => openTxnModal();
    document.getElementById('btnAddTxnTop').onclick = () => openTxnModal();

    await Promise.all([loadCategories(), loadAccounts()]);
    fillCategoryFilter();
    bindFilterChips();

    await loadTransactions();
}

function fillCategoryFilter() {
    const sel = document.getElementById('categoryFilter');
    if (!sel) return;
    sel.innerHTML = '<option value="all">Semua Kategori</option>' +
        state.categories.map(c => `<option value="${c.id}">${c.icon} ${c.name}</option>`).join('');
    sel.onchange = () => {
        state.filter.categoryId = sel.value;
        loadTransactions();
    };
}

function bindFilterChips() {
    // Period
    document.querySelectorAll('#periodFilter .chip').forEach(chip => {
        chip.onclick = () => {
            document.querySelectorAll('#periodFilter .chip').forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            state.filter.period = chip.dataset.period;
            const custom = document.getElementById('customRange');
            custom.classList.toggle('hidden', chip.dataset.period !== 'custom');
            if (chip.dataset.period !== 'custom') loadTransactions();
        };
    });

    // Type
    document.querySelectorAll('#typeFilter .chip').forEach(chip => {
        chip.onclick = () => {
            document.querySelectorAll('#typeFilter .chip').forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            state.filter.type = chip.dataset.type;
            loadTransactions();
        };
    });

    // Custom range
    const ds = document.getElementById('dateStart');
    const de = document.getElementById('dateEnd');
    if (ds) ds.onchange = () => { state.filter.start = ds.value; if (ds.value && de.value) loadTransactions(); };
    if (de) de.onchange = () => { state.filter.end = de.value; if (ds.value && de.value) loadTransactions(); };
}

async function loadTransactions() {
    const range = computeDateRange(state.filter.period, state.filter.start, state.filter.end);
    if (!range.start || !range.end) return;

    const params = new URLSearchParams({
        start: range.start.toISOString(),
        end: range.end.toISOString(),
    });
    if (state.filter.type !== 'all') params.set('type', state.filter.type);
    if (state.filter.categoryId !== 'all') params.set('category_id', state.filter.categoryId);

    const txns = await api('/api/transactions?' + params.toString());

    // Ringkasan
    let exp = 0, inc = 0;
    (txns || []).forEach(t => {
        if (t.type === 'expense') exp += t.amount;
        else if (t.type === 'income') inc += t.amount;
    });
    document.getElementById('txExpense').textContent = fmtRp(exp);
    document.getElementById('txIncome').textContent = fmtRp(inc);
    const net = inc - exp;
    const netEl = document.getElementById('txNet');
    netEl.textContent = fmtRp(net);
    netEl.className = 'summary-value ' + (net >= 0 ? 'income' : 'expense');
    document.getElementById('txCount').textContent = (txns?.length || 0) + ' transaksi';

    // List
    const list = document.getElementById('txnList');
    if (!txns || txns.length === 0) {
        list.innerHTML = `
            <li class="empty-state" style="padding:20px">
                <span class="emoji">📭</span>
                <p>Tidak ada transaksi</p>
                <small>Coba ubah filter atau tambah transaksi baru</small>
            </li>`;
        return;
    }

    list.innerHTML = txns.map(t => renderTxnItem(t)).join('');
    bindTxnDelete(list, loadTransactions);
}

/* ═══════════════════════════════════════════════════
   ASSETS PAGE
   ═══════════════════════════════════════════════════ */
async function initAssetsPage() {
    await Promise.all([loadAssets(), loadCreditCards(), loadLoans()]);
    bindAssetTabs();
    document.getElementById('btnAddAsset').onclick = () => openAssetModal();
    document.getElementById('btnAddCC').onclick = () => openCCModal();
    document.getElementById('btnAddLoan').onclick = () => openLoanModal();
    renderAssetSummary();
}

async function loadAssets() {
    state.assets = await api('/api/assets');
    renderAssets();
    renderAssetSummary();
}

async function loadCreditCards() {
    state.creditCards = await api('/api/credit-cards');
    renderCCList();
    renderAssetSummary();
}

async function loadLoans() {
    state.loans = await api('/api/loans');
    renderLoanList();
    renderAssetSummary();
}

function renderAssetSummary() {
    const totalValue = (state.assets || []).reduce((s, a) => s + a.value, 0);
    const totalCost = (state.assets || []).reduce((s, a) => s + a.cost, 0);
    const totalProfit = totalValue - totalCost;
    document.getElementById('totalAssetValue').textContent = fmtRp(totalValue);
    const pct = totalCost > 0 ? (totalProfit / totalCost * 100).toFixed(1) : '0.0';
    document.getElementById('totalAssetProfit').textContent =
        `${totalProfit >= 0 ? '+' : ''}${fmtRp(totalProfit)} (${pct}%)`;

    const totalDebt = (state.creditCards || []).reduce((s, c) => s + c.current_balance, 0);
    document.getElementById('totalCCDebt').textContent = fmtRp(totalDebt);

    const totalPrincipal = (state.loans || []).reduce((s, l) => s + l.principal, 0);
    document.getElementById('totalLoanPrincipal').textContent = fmtRp(totalPrincipal);
}

function renderAssets() {
    const container = document.getElementById('assetList');
    if (!state.assets || state.assets.length === 0) {
        container.innerHTML = `<div class="empty-state"><span class="emoji">🥇</span><p>Belum ada aset</p><small>Tap + Aset untuk mulai</small></div>`;
        return;
    }
    container.innerHTML = state.assets.map(a => {
        const profitClass = a.profit >= 0 ? 'up' : 'down';
        const sign = a.profit >= 0 ? '+' : '';
        return `
            <div class="asset-card" data-aid="${a.id}">
                <div class="asset-emoji">${a.icon}</div>
                <div class="asset-info">
                    <div class="asset-name">${a.name}</div>
                    <div class="asset-meta">${a.quantity} ${a.unit} @ ${fmtRp(a.buy_price)}</div>
                </div>
                <div>
                    <div class="asset-value">${fmtRp(a.value)}</div>
                    <div class="asset-profit ${profitClass}">${sign}${fmtRp(a.profit)}</div>
                </div>
            </div>
        `;
    }).join('');
    container.querySelectorAll('[data-aid]').forEach(card => {
        card.onclick = () => {
            const a = state.assets.find(x => x.id == card.dataset.aid);
            if (a) openAssetDetail(a);
        };
    });
}

function renderCCList() {
    const container = document.getElementById('ccList');
    if (!state.creditCards || state.creditCards.length === 0) {
        container.innerHTML = `<div class="empty-state"><span class="emoji">💳</span><p>Belum ada kartu kredit</p></div>`;
        return;
    }
    container.innerHTML = state.creditCards.map(c => {
        const utilColor = c.utilization > 70 ? 'danger' : c.utilization > 30 ? 'warning' : 'success';
        return `
            <div class="card mb-2" style="border-left:4px solid ${c.color}">
                <div class="flex-between mb-1">
                    <strong>${c.icon} ${c.name}</strong>
                    <button class="btn btn-sm btn-primary" data-pay-cc="${c.id}">Bayar</button>
                </div>
                <div class="summary-value expense" style="font-size:1.1rem">${fmtRp(c.current_balance)}</div>
                <div class="summary-sub">Tersedia: ${fmtRp(c.available)} / ${fmtRp(c.limit)}</div>
                <div class="progress mt-2">
                    <div class="progress-bar ${utilColor}" style="width:${Math.min(100, c.utilization)}%"></div>
                </div>
                <div class="summary-sub mt-1">Jatuh tempo tgl ${c.due_day} • ${c.utilization.toFixed(1)}%</div>
            </div>
        `;
    }).join('');
    container.querySelectorAll('[data-pay-cc]').forEach(btn => {
        btn.onclick = (e) => {
            e.stopPropagation();
            const c = state.creditCards.find(x => x.id == btn.dataset.payCc);
            if (c) openPayCCModal(c);
        };
    });
}

function renderLoanList() {
    const container = document.getElementById('loanList');
    if (!state.loans || state.loans.length === 0) {
        container.innerHTML = `<div class="empty-state"><span class="emoji">🏠</span><p>Belum ada KPR</p></div>`;
        return;
    }
    container.innerHTML = state.loans.map(l => {
        const pct = Math.min(100, l.progress);
        return `
            <div class="card mb-2" style="border-left:4px solid ${l.color}">
                <div class="flex-between mb-1">
                    <strong>${l.icon} ${l.name}</strong>
                    <button class="btn btn-sm btn-primary" data-pay-loan="${l.id}">Bayar</button>
                </div>
                <div class="summary-value expense" style="font-size:1.1rem">${fmtRp(l.principal)}</div>
                <div class="summary-sub">Bunga ${l.interest_rate}% • ${l.tenor_months} bln</div>
                <div class="progress mt-2">
                    <div class="progress-bar success" style="width:${pct}%"></div>
                </div>
                <div class="summary-sub mt-1">${pct.toFixed(1)}% terbayar • Estimasi ${fmtRp(l.monthly_payment)}/bln</div>
            </div>
        `;
    }).join('');
    container.querySelectorAll('[data-pay-loan]').forEach(btn => {
        btn.onclick = (e) => {
            e.stopPropagation();
            const l = state.loans.find(x => x.id == btn.dataset.payLoan);
            if (l) openPayLoanModal(l);
        };
    });
}

function bindAssetTabs() {
    document.querySelectorAll('#assetTabs .chip').forEach(chip => {
        chip.onclick = () => {
            document.querySelectorAll('#assetTabs .chip').forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            document.getElementById('tabAssets').classList.toggle('hidden', chip.dataset.tab !== 'assets');
            document.getElementById('tabCC').classList.toggle('hidden', chip.dataset.tab !== 'cc');
            document.getElementById('tabLoans').classList.toggle('hidden', chip.dataset.tab !== 'loans');
        };
    });
}

/* ═══════════════════════════════════════════════════
   REPORTS PAGE
   ═══════════════════════════════════════════════════ */
let pieChart = null;
let lineChart = null;

async function initReportsPage() {
    await loadCategories();
    bindReportFilters();
    await loadReports();
}

function bindReportFilters() {
    document.querySelectorAll('#periodFilter .chip').forEach(chip => {
        chip.onclick = () => {
            document.querySelectorAll('#periodFilter .chip').forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            state.filter.period = chip.dataset.period;
            document.getElementById('customRange').classList.toggle('hidden', chip.dataset.period !== 'custom');
            if (chip.dataset.period !== 'custom') loadReports();
        };
    });
    document.querySelectorAll('#typeFilter .chip').forEach(chip => {
        chip.onclick = () => {
            document.querySelectorAll('#typeFilter .chip').forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            state.filter.type = chip.dataset.type;
            loadReports();
        };
    });
    const ds = document.getElementById('dateStart');
    const de = document.getElementById('dateEnd');
    if (ds) ds.onchange = () => { state.filter.start = ds.value; if (ds.value && de.value) loadReports(); };
    if (de) de.onchange = () => { state.filter.end = de.value; if (ds.value && de.value) loadReports(); };
}

async function loadReports() {
    const range = computeDateRange(state.filter.period, state.filter.start, state.filter.end);
    if (!range.start || !range.end) return;

    const params = new URLSearchParams({
        start: range.start.toISOString(),
        end: range.end.toISOString(),
        type: state.filter.type,
    });
    const data = await api('/api/stats/filtered?' + params.toString());

    document.getElementById('rptTotal').textContent = fmtRp(data.total);
    document.getElementById('rptCount').textContent = data.count;
    document.getElementById('pieTotal').textContent = fmtRp(data.total);
    document.getElementById('lineTotal').textContent = fmtRp(data.total);
    document.getElementById('topCount').textContent = data.count + ' transaksi';

    renderPieChart(data.by_category || []);
    renderLineChart(data.daily || []);
    renderTopList(data.top_transactions || []);
}

function renderPieChart(data) {
    const ctx = document.getElementById('pieChart');
    if (!ctx) return;
    if (pieChart) pieChart.destroy();
    if (data.length === 0) { ctx.getContext('2d').clearRect(0, 0, ctx.width, ctx.height); return; }
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark' ||
        (document.documentElement.getAttribute('data-theme') === 'auto' &&
         window.matchMedia('(prefers-color-scheme: dark)').matches);
    pieChart = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: data.map(d => d.icon + ' ' + d.name),
            datasets: [{
                data: data.map(d => d.total),
                backgroundColor: data.map(d => d.color),
                borderWidth: 2,
                borderColor: isDark ? '#1a2029' : '#fff'
            }]
        },
        options: {
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: { color: isDark ? '#e8ecf1' : '#2c3e50', padding: 12, boxWidth: 12, font: { size: 11 } }
                },
                tooltip: {
                    callbacks: {
                        label: (c) => {
                            const total = c.dataset.data.reduce((a, b) => a + b, 0);
                            const pct = ((c.parsed / total) * 100).toFixed(1);
                            return `${c.label}: ${fmtRp(c.parsed)} (${pct}%)`;
                        }
                    }
                }
            }
        }
    });
}

function renderLineChart(daily) {
    const ctx = document.getElementById('lineChart');
    if (!ctx) return;
    if (lineChart) lineChart.destroy();
    if (daily.length === 0) { ctx.getContext('2d').clearRect(0, 0, ctx.width, ctx.height); return; }
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark' ||
        (document.documentElement.getAttribute('data-theme') === 'auto' &&
         window.matchMedia('(prefers-color-scheme: dark)').matches);
    const textColor = isDark ? '#9ca6b5' : '#7f8c8d';
    const gridColor = isDark ? '#2a323e' : '#e8ecf1';
    const showEvery = Math.max(1, Math.ceil(daily.length / 12));

    lineChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: daily.map((d, i) => {
                if (i % showEvery !== 0 && i !== daily.length - 1) return '';
                return d.date.slice(8) + '/' + d.date.slice(5, 7);
            }),
            datasets: [{
                label: state.filter.type === 'income' ? 'Pemasukan' :
                       state.filter.type === 'expense' ? 'Pengeluaran' : 'Total',
                data: daily.map(d => d.total),
                borderColor: state.filter.type === 'income' ? '#27ae60' :
                             state.filter.type === 'expense' ? '#667eea' : '#9b59b6',
                backgroundColor: state.filter.type === 'income'
                    ? 'rgba(39,174,96,.15)'
                    : state.filter.type === 'expense'
                        ? 'rgba(102,126,234,.15)'
                        : 'rgba(155,89,182,.15)',
                fill: true, tension: 0.35,
                pointRadius: daily.length > 60 ? 0 : 3,
                pointBackgroundColor: state.filter.type === 'income' ? '#27ae60' :
                                      state.filter.type === 'expense' ? '#667eea' : '#9b59b6'
            }]
        },
        options: {
            plugins: { legend: { display: false }, tooltip: {
                callbacks: {
                    title: (items) => daily[items[0].dataIndex].date,
                    label: (c) => fmtRp(c.parsed.y)
                }
            }},
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: {
                        color: textColor,
                        callback: v => {
                            if (v >= 1000000) return 'Rp ' + (v / 1000000).toFixed(1) + 'jt';
                            if (v >= 1000) return 'Rp ' + (v / 1000).toFixed(0) + 'rb';
                            return 'Rp ' + v;
                        }
                    },
                    grid: { color: gridColor }
                },
                x: { ticks: { color: textColor }, grid: { display: false } }
            }
        }
    });
}

function renderTopList(txns) {
    const list = document.getElementById('topList');
    if (txns.length === 0) {
        list.innerHTML = `<li class="empty-state" style="padding:20px"><span class="emoji">📭</span><p>Tidak ada transaksi</p></li>`;
        return;
    }
    list.innerHTML = txns.map((t, i) => {
        const rank = i === 0 ? 'gold' : i === 1 ? 'silver' : i === 2 ? 'bronze' : '';
        return `
            <li class="top-item">
                <span class="top-rank ${rank}">${i + 1}</span>
                <span class="txn-icon" style="background:${t.category_color}22;color:${t.category_color};width:32px;height:32px;font-size:16px">${t.category_icon}</span>
                <div class="top-info">
                    <strong>${t.category_name}</strong>
                    <small>${formatDate(t.date)} • ${t.account_icon} ${t.account_name}${t.note ? ' • ' + t.note : ''}</small>
                </div>
                <span class="top-amount">${fmtRp(t.amount)}</span>
            </li>
        `;
    }).join('');
}

/* ═══════════════════════════════════════════════════
   SETTINGS PAGE
   ═══════════════════════════════════════════════════ */
async function initSettingsPage() {
    // Theme chips
    const savedTheme = localStorage.getItem('bt_theme') || 'auto';
    document.querySelectorAll('#themeOptions .chip').forEach(chip => {
        chip.classList.toggle('active', chip.dataset.theme === savedTheme);
        chip.onclick = () => {
            document.querySelectorAll('#themeOptions .chip').forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            localStorage.setItem('bt_theme', chip.dataset.theme);
            applyTheme(chip.dataset.theme);
            toast('Tema diperbarui', 'success');
        };
    });

    document.getElementById('btnAddCat').onclick = () => openCatModal();
    document.getElementById('btnAddAcc').onclick = () => openAccModal();
    document.getElementById('btnCreateBackup').onclick = () => createBackup();

    await Promise.all([
        loadCategories(), loadAccounts(),
        loadBackupStatus(), loadBackupList(),
        loadAppInfo(),
    ]);
    renderCatList();
    renderAccList();

    document.getElementById('btnResetData').onclick = async () => {
        const ok = await confirmDialog(
            'Reset Semua Data?',
            'SEMUA data (transaksi, akun, kategori, aset, CC, KPR) akan dihapus permanen. Tidak bisa dibatalkan!',
            'Ya, Reset', true
        );
        if (!ok) return;
        const ok2 = await confirmDialog(
            'Konfirmasi Terakhir',
            'Yakin? Data tidak bisa dikembalikan.',
            'Reset Sekarang', true
        );
        if (!ok2) return;
        const res = await api('/api/reset-data', { method: 'POST' });
        if (res.error) return toast(res.error, 'error');
        toast('Data direset. Reload...', 'success');
        setTimeout(() => location.reload(), 1000);
    };
}

function renderCatList() {
    const container = document.getElementById('catList');
    if (!state.categories || state.categories.length === 0) {
        container.innerHTML = `<div class="empty-state" style="padding:20px"><span class="emoji">📁</span><p>Belum ada kategori</p></div>`;
        return;
    }
    container.innerHTML = state.categories.map(c => `
        <div class="card mb-2" style="display:flex;align-items:center;gap:12px;padding:12px">
            <div class="txn-icon" style="background:${c.color}22;color:${c.color}">${c.icon}</div>
            <div style="flex:1">
                <strong style="font-size:.9rem">${c.name}</strong>
                <div style="font-size:.72rem;color:var(--text-muted)">${c.type === 'expense' ? 'Pengeluaran' : 'Pemasukan'}</div>
            </div>
            <button class="txn-delete" data-del-cat="${c.id}" title="Hapus">✕</button>
        </div>
    `).join('');
    container.querySelectorAll('[data-del-cat]').forEach(btn => {
        btn.onclick = async () => {
            const ok = await confirmDialog('Hapus Kategori?', 'Kategori dengan transaksi tidak bisa dihapus.', 'Hapus', true);
            if (!ok) return;
            const res = await api('/api/categories/' + btn.dataset.delCat, { method: 'DELETE' });
            if (res.error) return toast(res.error, 'error');
            toast('Kategori dihapus', 'success');
            await loadCategories();
            renderCatList();
        };
    });
}

function renderAccList() {
    const container = document.getElementById('accList');
    if (!state.accounts || state.accounts.length === 0) {
        container.innerHTML = `<div class="empty-state" style="padding:20px"><span class="emoji">💼</span><p>Belum ada akun</p></div>`;
        return;
    }
    container.innerHTML = state.accounts.map(a => `
        <div class="card mb-2" style="display:flex;align-items:center;gap:12px;padding:12px">
            <div class="txn-icon" style="background:${a.color}22;color:${a.color}">${a.icon}</div>
            <div style="flex:1">
                <strong style="font-size:.9rem">${a.name}</strong>
                <div style="font-size:.75rem;color:${a.balance < 0 ? 'var(--danger)' : 'var(--text-muted)'}">${fmtRp(a.balance)}</div>
            </div>
            <button class="txn-delete" data-del-acc="${a.id}" title="Hapus">✕</button>
        </div>
    `).join('');
    container.querySelectorAll('[data-del-acc]').forEach(btn => {
        btn.onclick = async () => {
            const ok = await confirmDialog('Hapus Akun?', 'Transaksi terkait akan kehilangan referensi akun.', 'Hapus', true);
            if (!ok) return;
            await api('/api/accounts/' + btn.dataset.delAcc, { method: 'DELETE' });
            toast('Akun dihapus', 'success');
            await loadAccounts();
            renderAccList();
        };
    });
}

async function loadBackupStatus() {
    const list = await api('/api/backups');
    const card = document.getElementById('backupStatusCard');
    if (!card) return;
    if (list.count === 0) {
        card.innerHTML = `
            <div class="empty-state" style="padding:20px">
                <span class="emoji">💾</span>
                <p>Belum ada backup</p>
                <small>Tap "+ Backup" untuk membuat</small>
            </div>`;
        return;
    }
    const latest = list.backups[0];
    card.innerHTML = `
        <div class="summary-label">Backup Terakhir</div>
        <div class="summary-value" style="font-size:.95rem">${latest.filename}</div>
        <div class="summary-sub mt-1">${formatDate(latest.created)} • ${latest.size_human}</div>
        <div class="summary-sub">Total: ${list.count} backup • DB: ${list.db?.size_human || '-'}</div>
    `;
}

async function loadBackupList() {
    const list = await api('/api/backups');
    const container = document.getElementById('backupList');
    if (!container) return;
    if (list.count === 0) { container.innerHTML = ''; return; }
    container.innerHTML = list.backups.map(b => `
        <div class="card mb-2" style="padding:12px">
            <div class="flex-between">
                <div style="flex:1;min-width:0">
                    <div style="font-size:.82rem;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${b.filename}</div>
                    <div style="font-size:.7rem;color:var(--text-muted)">${formatDate(b.created)} • ${b.size_human}</div>
                </div>
                <button class="txn-delete" data-del-bak="${b.filename}" title="Hapus">✕</button>
            </div>
        </div>
    `).join('');
    container.querySelectorAll('[data-del-bak]').forEach(btn => {
        btn.onclick = async () => {
            const ok = await confirmDialog('Hapus Backup?', btn.dataset.delBak, 'Hapus', true);
            if (!ok) return;
            await api('/api/backups/' + encodeURIComponent(btn.dataset.delBak), { method: 'DELETE' });
            toast('Backup dihapus', 'success');
            await loadBackupStatus();
            await loadBackupList();
        };
    });
}

async function createBackup() {
    const res = await api('/api/backups', { method: 'POST', body: JSON.stringify({}) });
    if (res.error) return toast(res.error, 'error');
    toast('Backup dibuat: ' + res.filename, 'success');
    await loadBackupStatus();
    await loadBackupList();
}

async function loadAppInfo() {
    const info = await api('/api/app-info');
    if (!info || info.error) return;
    const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val || '-'; };
    set('aboutName', info.name);
    set('aboutVersion', info.version);
    set('aboutBuild', info.build_date);
    set('aboutAuthor', info.author);
    set('aboutEmail', info.email);
    set('aboutCopyright', info.copyright);
    set('aboutDataDir', info.db_file);
}

/* ═══════════════════════════════════════════════════
   MODAL: TAMBAH TRANSAKSI
   ═══════════════════════════════════════════════════ */
function openTxnModal() {
    const cats = state.categories;
    let selectedCatId = null;

    const catHtml = cats.map(c => `
        <div class="cat-item" data-cid="${c.id}">
            <span class="emoji">${c.icon}</span>
            <span>${c.name}</span>
        </div>
    `).join('');

    const accOpts = state.accounts.map(a =>
        `<option value="${a.id}">${a.icon} ${a.name} (${fmtRp(a.balance)})</option>`
    ).join('');

    const ccOpts = state.creditCards.length > 0
        ? '<option value="">— Tidak pakai CC —</option>' +
          state.creditCards.map(c => `<option value="${c.id}">${c.icon} ${c.name}</option>`).join('')
        : '';

    openModal(`
        <div class="modal-title">Tambah Transaksi</div>
        <div class="form-group">
            <label class="form-label">Jumlah</label>
            <input type="number" class="form-input" id="txnAmount" placeholder="50000" inputmode="numeric" autofocus>
        </div>
        <div class="form-group">
            <label class="form-label">Kategori</label>
            <div class="cat-picker" id="catPicker">${catHtml}</div>
        </div>
        <div class="form-group">
            <label class="form-label">Dari/Ke Akun</label>
            <select class="form-select" id="txnAccount">${accOpts}</select>
        </div>
        ${ccOpts ? `
        <div class="form-group">
            <label class="form-label">Atau Charge ke CC</label>
            <select class="form-select" id="txnCC">${ccOpts}</select>
        </div>` : ''}
        <div class="form-group">
            <label class="form-label">Tanggal</label>
            <input type="datetime-local" class="form-input" id="txnDate" value="${toLocalDatetime(new Date())}">
        </div>
        <div class="form-group">
            <label class="form-label">Catatan</label>
            <input type="text" class="form-input" id="txnNote" placeholder="Opsional">
        </div>
        <div class="modal-actions">
            <button class="btn btn-secondary" onclick="closeModal()">Batal</button>
            <button class="btn btn-primary" id="btnSaveTxn">Simpan</button>
        </div>
    `, (modal) => {
        // Category picker
        modal.querySelectorAll('.cat-item').forEach(el => {
            el.onclick = () => {
                modal.querySelectorAll('.cat-item').forEach(x => x.classList.remove('selected'));
                el.classList.add('selected');
                selectedCatId = el.dataset.cid;
            };
        });
        // Mutually exclusive akun vs CC
        const accSel = modal.querySelector('#txnAccount');
        const ccSel = modal.querySelector('#txnCC');
        if (ccSel) {
            accSel.onchange = () => { if (accSel.value) ccSel.value = ''; };
            ccSel.onchange = () => { if (ccSel.value) accSel.value = ''; };
        }
        // Save
        modal.querySelector('#btnSaveTxn').onclick = async () => {
            const amount = parseFloat(modal.querySelector('#txnAmount').value);
            const accountId = accSel.value || null;
            const ccId = ccSel ? (ccSel.value || null) : null;
            const date = modal.querySelector('#txnDate').value;
            const note = modal.querySelector('#txnNote').value;

            if (!amount || amount <= 0) return toast('Masukkan jumlah valid', 'error');
            if (!selectedCatId) return toast('Pilih kategori dulu', 'error');
            if (!accountId && !ccId) return toast('Pilih akun atau CC', 'error');

            const res = await api('/api/transactions', {
                method: 'POST',
                body: JSON.stringify({
                    amount,
                    category_id: selectedCatId,
                    account_id: ccId ? null : accountId,
                    credit_card_id: ccId,
                    date: date ? new Date(date).toISOString() : new Date().toISOString(),
                    note
                })
            });
            if (res.error) return toast(res.error, 'error');
            closeModal();
            toast('Transaksi tersimpan', 'success');
            setTimeout(() => location.reload(), 400);
        };
    });
}

/* ═══════════════════════════════════════════════════
   MODAL: ANGGARAN BULANAN
   ═══════════════════════════════════════════════════ */
function openBudgetManager() {
    // Buka daftar semua kategori expense + input anggaran
    const expenseCats = state.categories.filter(c => c.type === 'expense');
    const month = new Date().toISOString().slice(0, 7); // YYYY-MM

    const rows = expenseCats.map(c => `
        <div class="card mb-2" style="padding:12px;display:flex;align-items:center;gap:10px">
            <div class="txn-icon" style="background:${c.color}22;color:${c.color}">${c.icon}</div>
            <div style="flex:1">
                <strong style="font-size:.88rem">${c.name}</strong>
            </div>
            <input type="number" class="form-input" style="width:130px;padding:8px" 
                   id="budget_${c.id}" placeholder="0" inputmode="numeric">
        </div>
    `).join('');

    openModal(`
        <div class="modal-title">🎯 Atur Anggaran — ${month}</div>
        <p style="font-size:.8rem;color:var(--text-secondary);margin-bottom:14px">
            Kosongkan / isi 0 jika tidak ingin menganggarkan kategori ini.
        </p>
        <div style="max-height:50vh;overflow-y:auto;padding-right:4px">
            ${rows}
        </div>
        <div class="modal-actions">
            <button class="btn btn-secondary" onclick="closeModal()">Batal</button>
            <button class="btn btn-primary" id="btnSaveBudgets">Simpan Semua</button>
        </div>
    `, async (modal) => {
        // Pre-fill existing budgets
        const existing = await api(`/api/budgets?month=${month}`);
        if (Array.isArray(existing)) {
            existing.forEach(b => {
                const input = modal.querySelector('#budget_' + b.category_id);
                if (input) input.value = b.amount;
            });
        }

        modal.querySelector('#btnSaveBudgets').onclick = async () => {
            const btn = modal.querySelector('#btnSaveBudgets');
            btn.disabled = true;
            btn.textContent = 'Menyimpan...';

            let count = 0;
            for (const c of expenseCats) {
                const input = modal.querySelector('#budget_' + c.id);
                const val = parseFloat(input.value) || 0;
                if (val > 0) {
                    await api('/api/budgets', {
                        method: 'POST',
                        body: JSON.stringify({
                            category_id: c.id,
                            amount: val,
                            month: month,
                        })
                    });
                    count++;
                }
            }
            closeModal();
            toast(`${count} anggaran disimpan`, 'success');
            if (typeof loadBudgetSummary === 'function') loadBudgetSummary();
            if (typeof loadBudgetList === 'function') loadBudgetList();
        };
    });
}

function openBudgetModal() {
    // Shortcut: buka manager langsung
    openBudgetManager();
}

/* ═══════════════════════════════════════════════════
   MODAL: KATEGORI
   ═══════════════════════════════════════════════════ */
function openCatModal(cat = null) {
    const isEdit = !!cat;
    openModal(`
        <div class="modal-title">${isEdit ? 'Edit Kategori' : 'Kategori Baru'}</div>
        <div class="form-group">
            <label class="form-label">Nama</label>
            <input type="text" class="form-input" id="catName" value="${cat?.name || ''}" placeholder="Makanan">
        </div>
        <div class="form-row">
            <div class="form-group">
                <label class="form-label">Icon</label>
                <input type="text" class="form-input" id="catIcon" value="${cat?.icon || '💰'}" maxlength="2">
            </div>
            <div class="form-group">
                <label class="form-label">Warna</label>
                <input type="color" class="form-input" id="catColor" value="${cat?.color || '#3498db'}" style="height:44px;padding:4px">
            </div>
        </div>
        <div class="form-group">
            <label class="form-label">Tipe</label>
            <select class="form-select" id="catType">
                <option value="expense" ${cat?.type === 'expense' ? 'selected' : ''}>Pengeluaran</option>
                <option value="income" ${cat?.type === 'income' ? 'selected' : ''}>Pemasukan</option>
            </select>
        </div>
        <div class="modal-actions">
            <button class="btn btn-secondary" onclick="closeModal()">Batal</button>
            <button class="btn btn-primary" id="btnSaveCat">Simpan</button>
        </div>
    `, (modal) => {
        modal.querySelector('#btnSaveCat').onclick = async () => {
            const payload = {
                name: modal.querySelector('#catName').value.trim(),
                icon: modal.querySelector('#catIcon').value.trim() || '💰',
                color: modal.querySelector('#catColor').value,
                type: modal.querySelector('#catType').value,
            };
            if (!payload.name) return toast('Nama wajib diisi', 'error');

            const url = isEdit ? '/api/categories/' + cat.id : '/api/categories';
            const method = isEdit ? 'PUT' : 'POST';
            const res = await api(url, { method, body: JSON.stringify(payload) });
            if (res.error) return toast(res.error, 'error');
            closeModal();
            toast(isEdit ? 'Kategori diperbarui' : 'Kategori ditambahkan', 'success');
            await loadCategories();
            if (document.getElementById('catList')) renderCatList();
        };
    });
}

/* ═══════════════════════════════════════════════════
   MODAL: AKUN
   ═══════════════════════════════════════════════════ */
function openAccModal(acc = null) {
    const isEdit = !!acc;
    openModal(`
        <div class="modal-title">${isEdit ? 'Edit Akun' : 'Akun Baru'}</div>
        <div class="form-group">
            <label class="form-label">Nama Akun</label>
            <input type="text" class="form-input" id="accName" value="${acc?.name || ''}" placeholder="BCA / OVO / Cash">
        </div>
        <div class="form-row">
            <div class="form-group">
                <label class="form-label">Icon</label>
                <input type="text" class="form-input" id="accIcon" value="${acc?.icon || '💳'}" maxlength="2">
            </div>
            <div class="form-group">
                <label class="form-label">Warna</label>
                <input type="color" class="form-input" id="accColor" value="${acc?.color || '#3498db'}" style="height:44px;padding:4px">
            </div>
        </div>
        <div class="form-group">
            <label class="form-label">Tipe</label>
            <select class="form-select" id="accType">
                <option value="cash" ${acc?.type === 'cash' ? 'selected' : ''}>Cash / Tunai</option>
                <option value="bank" ${acc?.type === 'bank' ? 'selected' : ''}>Rekening Bank</option>
                <option value="ewallet" ${acc?.type === 'ewallet' ? 'selected' : ''}>E-Wallet</option>
                <option value="other" ${acc?.type === 'other' ? 'selected' : ''}>Lainnya</option>
            </select>
        </div>
        <div class="form-group">
            <label class="form-label">Saldo Awal</label>
            <input type="number" class="form-input" id="accInitial" value="${acc?.initial_balance || 0}" inputmode="numeric">
        </div>
        <div class="modal-actions">
            <button class="btn btn-secondary" onclick="closeModal()">Batal</button>
            <button class="btn btn-primary" id="btnSaveAcc">Simpan</button>
        </div>
    `, (modal) => {
        modal.querySelector('#btnSaveAcc').onclick = async () => {
            const payload = {
                name: modal.querySelector('#accName').value.trim(),
                icon: modal.querySelector('#accIcon').value.trim() || '💳',
                color: modal.querySelector('#accColor').value,
                type: modal.querySelector('#accType').value,
                initial_balance: parseFloat(modal.querySelector('#accInitial').value) || 0,
            };
            if (!payload.name) return toast('Nama wajib diisi', 'error');

            const url = isEdit ? '/api/accounts/' + acc.id : '/api/accounts';
            const method = isEdit ? 'PUT' : 'POST';
            const res = await api(url, { method, body: JSON.stringify(payload) });
            if (res.error) return toast(res.error, 'error');
            closeModal();
            toast(isEdit ? 'Akun diperbarui' : 'Akun ditambahkan', 'success');
            await loadAccounts();
            if (document.getElementById('accList')) renderAccList();
        };
    });
}

/* ═══════════════════════════════════════════════════
   MODAL: ASET (Tambah/Edit + Detail)
   ═══════════════════════════════════════════════════ */
function openAssetModal(asset = null) {
    const isEdit = !!asset;
    const accOpts = state.accounts.map(a =>
        `<option value="${a.id}" ${asset?.account_id == a.id ? 'selected' : ''}>${a.icon} ${a.name}</option>`
    ).join('');

    openModal(`
        <div class="modal-title">${isEdit ? 'Edit Aset' : 'Aset Baru'}</div>
        <div class="form-group">
            <label class="form-label">Nama Aset</label>
            <input type="text" class="form-input" id="assetName" value="${asset?.name || ''}" placeholder="Emas / Saham BBCA">
        </div>
        <div class="form-row">
            <div class="form-group">
                <label class="form-label">Icon</label>
                <input type="text" class="form-input" id="assetIcon" value="${asset?.icon || '🥇'}" maxlength="2">
            </div>
            <div class="form-group">
                <label class="form-label">Warna</label>
                <input type="color" class="form-input" id="assetColor" value="${asset?.color || '#f39c12'}" style="height:44px;padding:4px">
            </div>
        </div>
        <div class="form-row">
            <div class="form-group">
                <label class="form-label">Jumlah</label>
                <input type="number" class="form-input" id="assetQty" value="${asset?.quantity || 0}" step="0.001" inputmode="decimal">
            </div>
            <div class="form-group">
                <label class="form-label">Satuan</label>
                <input type="text" class="form-input" id="assetUnit" value="${asset?.unit || 'gram'}" placeholder="gram / lembar">
            </div>
        </div>
        <div class="form-row">
            <div class="form-group">
                <label class="form-label">Harga Beli/unit</label>
                <input type="number" class="form-input" id="assetBuy" value="${asset?.buy_price || 0}" inputmode="numeric">
            </div>
            <div class="form-group">
                <label class="form-label">Harga Sekarang/unit</label>
                <input type="number" class="form-input" id="assetCurrent" value="${asset?.current_price || 0}" inputmode="numeric">
            </div>
        </div>
        <div class="form-group">
            <label class="form-label">Simpan di Akun (opsional)</label>
            <select class="form-select" id="assetAccount">
                <option value="">— Tidak terkait akun —</option>
                ${accOpts}
            </select>
        </div>
        <div class="modal-actions">
            <button class="btn btn-secondary" onclick="closeModal()">Batal</button>
            <button class="btn btn-primary" id="btnSaveAsset">Simpan</button>
        </div>
    `, (modal) => {
        modal.querySelector('#btnSaveAsset').onclick = async () => {
            const payload = {
                name: modal.querySelector('#assetName').value.trim(),
                icon: modal.querySelector('#assetIcon').value.trim() || '🥇',
                color: modal.querySelector('#assetColor').value,
                quantity: parseFloat(modal.querySelector('#assetQty').value) || 0,
                unit: modal.querySelector('#assetUnit').value.trim() || 'unit',
                buy_price: parseFloat(modal.querySelector('#assetBuy').value) || 0,
                current_price: parseFloat(modal.querySelector('#assetCurrent').value) || 0,
                account_id: modal.querySelector('#assetAccount').value || null,
            };
            if (!payload.name) return toast('Nama wajib diisi', 'error');

            const url = isEdit ? '/api/assets/' + asset.id : '/api/assets';
            const method = isEdit ? 'PUT' : 'POST';
            const res = await api(url, { method, body: JSON.stringify(payload) });
            if (res.error) return toast(res.error, 'error');
            closeModal();
            toast(isEdit ? 'Aset diperbarui' : 'Aset ditambahkan', 'success');
            await loadAssets();
            await loadAccounts();
        };
    });
}

function openAssetDetail(asset) {
    const profitClass = asset.profit >= 0 ? 'up' : 'down';
    const sign = asset.profit >= 0 ? '+' : '';
    const pct = asset.cost > 0 ? (asset.profit / asset.cost * 100).toFixed(1) : '0.0';

    openModal(`
        <div class="modal-title">${asset.icon} ${asset.name}</div>
        <div class="card mb-2" style="padding:14px">
            <div class="summary-label">Nilai Saat Ini</div>
            <div class="summary-value">${fmtRp(asset.value)}</div>
            <div class="summary-sub ${profitClass === 'up' ? 'text-success' : 'text-danger'}" style="margin-top:4px">
                ${sign}${fmtRp(asset.profit)} (${sign}${pct}%)
            </div>
        </div>
        <div class="card mb-2" style="padding:14px">
            <div class="flex-between mb-1">
                <span class="text-muted" style="font-size:.82rem">Kepemilikan</span>
                <strong>${asset.quantity} ${asset.unit}</strong>
            </div>
            <div class="flex-between mb-1">
                <span class="text-muted" style="font-size:.82rem">Harga Beli Rata-rata</span>
                <strong>${fmtRp(asset.buy_price)}</strong>
            </div>
            <div class="flex-between mb-1">
                <span class="text-muted" style="font-size:.82rem">Harga Sekarang</span>
                <strong>${fmtRp(asset.current_price)}</strong>
            </div>
            <div class="flex-between">
                <span class="text-muted" style="font-size:.82rem">Total Modal</span>
                <strong>${fmtRp(asset.cost)}</strong>
            </div>
        </div>
        <div class="modal-actions" style="flex-wrap:wrap">
            <button class="btn btn-secondary" id="btnEditAsset">✎ Edit</button>
            <button class="btn btn-danger" id="btnDelAsset">🗑 Hapus</button>
        </div>
    `, async (modal) => {
        modal.querySelector('#btnEditAsset').onclick = () => {
            closeModal();
            setTimeout(() => openAssetModal(asset), 100);
        };
        modal.querySelector('#btnDelAsset').onclick = async () => {
            const ok = await confirmDialog('Hapus Aset?', `"${asset.name}" akan dihapus.`, 'Hapus', true);
            if (!ok) return;
            await api('/api/assets/' + asset.id, { method: 'DELETE' });
            closeModal();
            toast('Aset dihapus', 'success');
            await loadAssets();
            await loadAccounts();
        };
    });
}

/* ═══════════════════════════════════════════════════
   MODAL: KARTU KREDIT
   ═══════════════════════════════════════════════════ */
function openCCModal(cc = null) {
    const isEdit = !!cc;
    openModal(`
        <div class="modal-title">${isEdit ? 'Edit Kartu' : 'Kartu Kredit Baru'}</div>
        <div class="form-group">
            <label class="form-label">Nama Kartu</label>
            <input type="text" class="form-input" id="ccName" value="${cc?.name || ''}" placeholder="BCA Visa / Mandiri">
        </div>
        <div class="form-row">
            <div class="form-group">
                <label class="form-label">Icon</label>
                <input type="text" class="form-input" id="ccIcon" value="${cc?.icon || '💳'}" maxlength="2">
            </div>
            <div class="form-group">
                <label class="form-label">Warna</label>
                <input type="color" class="form-input" id="ccColor" value="${cc?.color || '#e74c3c'}" style="height:44px;padding:4px">
            </div>
        </div>
        <div class="form-group">
            <label class="form-label">Limit</label>
            <input type="number" class="form-input" id="ccLimit" value="${cc?.limit || 0}" inputmode="numeric">
        </div>
        <div class="form-group">
            <label class="form-label">Tagihan Berjalan</label>
            <input type="number" class="form-input" id="ccBalance" value="${cc?.current_balance || 0}" inputmode="numeric">
        </div>
        <div class="form-group">
            <label class="form-label">Tanggal Jatuh Tempo</label>
            <input type="number" class="form-input" id="ccDueDay" value="${cc?.due_day || 15}" min="1" max="28">
        </div>
        <div class="modal-actions">
            <button class="btn btn-secondary" onclick="closeModal()">Batal</button>
            <button class="btn btn-primary" id="btnSaveCC">Simpan</button>
        </div>
    `, (modal) => {
        modal.querySelector('#btnSaveCC').onclick = async () => {
            const payload = {
                name: modal.querySelector('#ccName').value.trim(),
                icon: modal.querySelector('#ccIcon').value.trim() || '💳',
                color: modal.querySelector('#ccColor').value,
                limit: parseFloat(modal.querySelector('#ccLimit').value) || 0,
                current_balance: parseFloat(modal.querySelector('#ccBalance').value) || 0,
                due_day: parseInt(modal.querySelector('#ccDueDay').value) || 15,
            };
            if (!payload.name) return toast('Nama wajib diisi', 'error');

            const url = isEdit ? '/api/credit-cards/' + cc.id : '/api/credit-cards';
            const method = isEdit ? 'PUT' : 'POST';
            const res = await api(url, { method, body: JSON.stringify(payload) });
            if (res.error) return toast(res.error, 'error');
            closeModal();
            toast(isEdit ? 'Kartu diperbarui' : 'Kartu ditambahkan', 'success');
            await loadCreditCards();
        };
    });
}

function openPayCCModal(cc) {
    const accOpts = state.accounts.map(a =>
        `<option value="${a.id}">${a.icon} ${a.name} (${fmtRp(a.balance)})</option>`
    ).join('');

    openModal(`
        <div class="modal-title">💳 Bayar Tagihan CC</div>
        <div class="card mb-2" style="padding:12px;background:var(--bg-input);border:none">
            <strong>${cc.icon} ${cc.name}</strong>
            <div class="summary-sub">Tagihan: <strong>${fmtRp(cc.current_balance)}</strong></div>
        </div>
        <div class="form-group">
            <label class="form-label">Bayar Dari Akun</label>
            <select class="form-select" id="payCCFrom">${accOpts}</select>
        </div>
        <div class="form-group">
            <label class="form-label">Jumlah Bayar</label>
            <input type="number" class="form-input" id="payCCAmount" value="${cc.current_balance}" inputmode="numeric">
        </div>
        <div class="form-group">
            <label class="form-label">Tanggal Pembayaran</label>
            <input type="datetime-local" class="form-input" id="payCCDate" value="${toLocalDatetime(new Date())}">
        </div>
        <div class="form-group">
            <label class="form-label">Catatan</label>
            <input type="text" class="form-input" id="payCCNote" placeholder="Opsional">
        </div>
        <div class="modal-actions">
            <button class="btn btn-secondary" onclick="closeModal()">Batal</button>
            <button class="btn btn-primary" id="btnSavePayCC">Bayar</button>
        </div>
    `, (modal) => {
        modal.querySelector('#btnSavePayCC').onclick = async () => {
            const amount = parseFloat(modal.querySelector('#payCCAmount').value);
            const from_account_id = modal.querySelector('#payCCFrom').value;
            const date = modal.querySelector('#payCCDate').value;
            const note = modal.querySelector('#payCCNote').value;

            if (!amount || amount <= 0) return toast('Jumlah tidak valid', 'error');

            const res = await api(`/api/credit-cards/${cc.id}/pay`, {
                method: 'POST',
                body: JSON.stringify({
                    amount, from_account_id, note,
                    date: date ? new Date(date).toISOString() : null,
                })
            });
            if (res.error) return toast(res.error, 'error');
            closeModal();
            toast('Pembayaran CC berhasil', 'success');
            await loadCreditCards();
            await loadAccounts();
        };
    });
}

/* ═══════════════════════════════════════════════════
   MODAL: KPR / PINJAMAN
   ═══════════════════════════════════════════════════ */
function openLoanModal(loan = null) {
    const isEdit = !!loan;
    openModal(`
        <div class="modal-title">${isEdit ? 'Edit Pinjaman' : 'Pinjaman Baru'}</div>
        <div class="form-group">
            <label class="form-label">Nama</label>
            <input type="text" class="form-input" id="loanName" value="${loan?.name || ''}" placeholder="KPR BTN">
        </div>
        <div class="form-row">
            <div class="form-group">
                <label class="form-label">Icon</label>
                <input type="text" class="form-input" id="loanIcon" value="${loan?.icon || '🏠'}" maxlength="2">
            </div>
            <div class="form-group">
                <label class="form-label">Tipe</label>
                <select class="form-select" id="loanType">
                    <option value="kpr" ${loan?.loan_type === 'kpr' ? 'selected' : ''}>🏠 KPR</option>
                    <option value="vehicle" ${loan?.loan_type === 'vehicle' ? 'selected' : ''}>🚗 Kendaraan</option>
                    <option value="personal" ${loan?.loan_type === 'personal' ? 'selected' : ''}>👤 Pribadi</option>
                </select>
            </div>
        </div>
        <div class="form-group">
            <label class="form-label">Pokok Awal</label>
            <input type="number" class="form-input" id="loanInitial" value="${loan?.initial_principal || 0}" inputmode="numeric">
            <div class="form-hint">Dari kontrak, untuk hitung progress</div>
        </div>
        <div class="form-group">
            <label class="form-label">Sisa Pokok Sekarang</label>
            <input type="number" class="form-input" id="loanPrincipal" value="${loan?.principal || 0}" inputmode="numeric">
        </div>
        <div class="form-row">
            <div class="form-group">
                <label class="form-label">Bunga/tahun (%)</label>
                <input type="number" class="form-input" id="loanRate" value="${loan?.interest_rate || 0}" step="0.01">
            </div>
            <div class="form-group">
                <label class="form-label">Sisa Tenor (bulan)</label>
                <input type="number" class="form-input" id="loanTenor" value="${loan?.tenor_months || 0}">
            </div>
        </div>
        <div id="loanPreview" class="card mb-2" style="padding:12px;background:var(--bg-input);border:none;font-size:.82rem">
            Isi sisa pokok, bunga, dan tenor untuk lihat estimasi.
        </div>
        <div class="modal-actions">
            <button class="btn btn-secondary" onclick="closeModal()">Batal</button>
            <button class="btn btn-primary" id="btnSaveLoan">Simpan</button>
        </div>
    `, (modal) => {
        const updatePreview = () => {
            const p = parseFloat(modal.querySelector('#loanPrincipal').value) || 0;
            const r = parseFloat(modal.querySelector('#loanRate').value) || 0;
            const t = parseInt(modal.querySelector('#loanTenor').value) || 0;
            const preview = modal.querySelector('#loanPreview');
            if (p <= 0 || t <= 0) {
                preview.innerHTML = 'Isi sisa pokok, bunga, dan tenor untuk lihat estimasi.';
                return;
            }
            let monthly;
            if (r === 0) monthly = p / t;
            else { const rr = (r / 100) / 12; monthly = p * rr / (1 - Math.pow(1 + rr, -t)); }
            preview.innerHTML = `
                <div style="font-weight:600;margin-bottom:4px">Estimasi Cicilan</div>
                <div>Cicilan/bulan: <strong style="color:var(--success)">${fmtRp(monthly)}</strong></div>
                <div>Total bayar: ${fmtRp(monthly * t)}</div>
            `;
        };
        ['loanPrincipal', 'loanRate', 'loanTenor'].forEach(id => {
            modal.querySelector('#' + id).addEventListener('input', updatePreview);
        });
        updatePreview();

        modal.querySelector('#btnSaveLoan').onclick = async () => {
            const payload = {
                name: modal.querySelector('#loanName').value.trim(),
                icon: modal.querySelector('#loanIcon').value.trim() || '🏠',
                loan_type: modal.querySelector('#loanType').value,
                initial_principal: parseFloat(modal.querySelector('#loanInitial').value) || 0,
                principal: parseFloat(modal.querySelector('#loanPrincipal').value) || 0,
                interest_rate: parseFloat(modal.querySelector('#loanRate').value) || 0,
                tenor_months: parseInt(modal.querySelector('#loanTenor').value) || 0,
            };
            if (!payload.name || payload.principal <= 0 || payload.tenor_months <= 0) {
                return toast('Nama, sisa pokok, dan tenor wajib diisi', 'error');
            }

            const url = isEdit ? '/api/loans/' + loan.id : '/api/loans';
            const method = isEdit ? 'PUT' : 'POST';
            // Note: PUT /api/loans/<id> belum ada di app_android.py — kita fallback ke POST
            const res = await api(url, { method: method === 'PUT' ? 'POST' : method, body: JSON.stringify(payload) });
            if (res.error) return toast(res.error, 'error');
            closeModal();
            toast(isEdit ? 'Pinjaman diperbarui' : 'Pinjaman ditambahkan', 'success');
            await loadLoans();
        };
    });
}

function openPayLoanModal(loan) {
    const accOpts = state.accounts.map(a =>
        `<option value="${a.id}">${a.icon} ${a.name} (${fmtRp(a.balance)})</option>`
    ).join('');

    openModal(`
        <div class="modal-title">🏦 Bayar Cicilan</div>
        <div class="card mb-2" style="padding:12px;background:var(--bg-input);border:none">
            <strong>${loan.icon} ${loan.name}</strong>
            <div class="summary-sub">Sisa pokok: <strong>${fmtRp(loan.principal)}</strong></div>
            <div class="summary-sub">Estimasi bulan ini: ${fmtRp(loan.monthly_payment)}</div>
        </div>
        <div class="form-group">
            <label class="form-label">Jumlah Bayar (keluar dari akun)</label>
            <input type="number" class="form-input" id="payLoanAmount" value="${loan.monthly_payment || 0}" inputmode="numeric">
        </div>
        <div class="form-group">
            <label class="form-label">Nilai Pokok Terbayar</label>
            <input type="number" class="form-input" id="payLoanPrincipal" value="0" inputmode="numeric">
            <div class="form-hint">Dari "Tagihan Pokok" di app bank</div>
        </div>
        <div id="payLoanComp" class="card mb-2" style="padding:12px;background:var(--bg-input);border:none;font-size:.82rem"></div>
        <div class="form-group">
            <label class="form-label">Bayar Dari Akun</label>
            <select class="form-select" id="payLoanFrom">${accOpts}</select>
        </div>
        <div class="form-group">
            <label class="form-label">Tanggal</label>
            <input type="datetime-local" class="form-input" id="payLoanDate" value="${toLocalDatetime(new Date())}">
        </div>
        <div class="modal-actions">
            <button class="btn btn-secondary" onclick="closeModal()">Batal</button>
            <button class="btn btn-primary" id="btnSavePayLoan">Bayar</button>
        </div>
    `, (modal) => {
        const updateComp = () => {
            const amount = parseFloat(modal.querySelector('#payLoanAmount').value) || 0;
            const principal = parseFloat(modal.querySelector('#payLoanPrincipal').value) || 0;
            const comp = modal.querySelector('#payLoanComp');
            if (amount <= 0) { comp.innerHTML = 'Isi jumlah bayar.'; return; }
            if (principal > amount) {
                comp.innerHTML = '<span class="text-danger">⚠️ Pokok tidak boleh melebihi total bayar</span>';
                return;
            }
            const interest = amount - principal;
            comp.innerHTML = `
                <div>Pokok: <strong class="text-success">${fmtRp(principal)}</strong></div>
                <div>Bunga: <strong class="text-danger">${fmtRp(interest)}</strong></div>
                <div style="margin-top:4px;padding-top:4px;border-top:1px solid var(--border)">
                    Total: <strong>${fmtRp(amount)}</strong>
                </div>
            `;
        };
        ['payLoanAmount', 'payLoanPrincipal'].forEach(id => {
            modal.querySelector('#' + id).addEventListener('input', updateComp);
        });
        updateComp();

        modal.querySelector('#btnSavePayLoan').onclick = async () => {
            const amount = parseFloat(modal.querySelector('#payLoanAmount').value);
            const principal_paid = parseFloat(modal.querySelector('#payLoanPrincipal').value) || 0;
            const from_account_id = modal.querySelector('#payLoanFrom').value;
            const date = modal.querySelector('#payLoanDate').value;

            if (!amount || amount <= 0) return toast('Jumlah tidak valid', 'error');
            if (principal_paid > amount) return toast('Pokok > total bayar', 'error');

            const res = await api(`/api/loans/${loan.id}/pay`, {
                method: 'POST',
                body: JSON.stringify({
                    amount, principal_paid, from_account_id,
                    date: date ? new Date(date).toISOString() : null,
                })
            });
            if (res.error) return toast(res.error, 'error');
            closeModal();
            toast('Pembayaran cicilan berhasil', 'success');
            await loadLoans();
            await loadAccounts();
        };
    });
}

/* ═══════════════════════════════════════════════════
   MODAL: TRANSFER (bonus, dipakai dari halaman mana pun)
   ═══════════════════════════════════════════════════ */
function openTransferModal() {
    if (state.accounts.length < 2) {
        return toast('Butuh minimal 2 akun untuk transfer', 'warning');
    }
    const opts = state.accounts.map(a =>
        `<option value="${a.id}">${a.icon} ${a.name} (${fmtRp(a.balance)})</option>`
    ).join('');

    openModal(`
        <div class="modal-title">⇄ Transfer Antar Akun</div>
        <div class="form-group">
            <label class="form-label">Dari Akun</label>
            <select class="form-select" id="trfFrom">${opts}</select>
        </div>
        <div class="form-group">
            <label class="form-label">Ke Akun</label>
            <select class="form-select" id="trfTo">${opts}</select>
        </div>
        <div class="form-group">
            <label class="form-label">Jumlah</label>
            <input type="number" class="form-input" id="trfAmount" inputmode="numeric">
        </div>
        <div class="form-group">
            <label class="form-label">Biaya Admin (opsional)</label>
            <input type="number" class="form-input" id="trfFee" value="0" inputmode="numeric">
        </div>
        <div class="form-group">
            <label class="form-label">Tanggal</label>
            <input type="datetime-local" class="form-input" id="trfDate" value="${toLocalDatetime(new Date())}">
        </div>
        <div class="form-group">
            <label class="form-label">Catatan</label>
            <input type="text" class="form-input" id="trfNote" placeholder="Opsional">
        </div>
        <div class="modal-actions">
            <button class="btn btn-secondary" onclick="closeModal()">Batal</button>
            <button class="btn btn-primary" id="btnSaveTrf">Transfer</button>
        </div>
    `, (modal) => {
        modal.querySelector('#btnSaveTrf').onclick = async () => {
            const amount = parseFloat(modal.querySelector('#trfAmount').value);
            const admin_fee = parseFloat(modal.querySelector('#trfFee').value) || 0;
            const from_account_id = modal.querySelector('#trfFrom').value;
            const to_account_id = modal.querySelector('#trfTo').value;
            const date = modal.querySelector('#trfDate').value;
            const note = modal.querySelector('#trfNote').value;

            if (!amount || amount <= 0) return toast('Jumlah tidak valid', 'error');
            if (from_account_id === to_account_id) return toast('Akun harus berbeda', 'error');

            const res = await api('/api/transfer', {
                method: 'POST',
                body: JSON.stringify({
                    amount, admin_fee, from_account_id, to_account_id,
                    date: date ? new Date(date).toISOString() : null, note,
                })
            });
            if (res.error) return toast(res.error, 'error');
            closeModal();
            toast('Transfer berhasil', 'success');
            await loadAccounts();
        };
    });
}

/* ═══════════════════════════════════════════════════
   EXPORT GLOBAL (agar bisa dipanggil dari onclick HTML)
   ═══════════════════════════════════════════════════ */
window.closeModal = closeModal;
window.openAssetModal = openAssetModal;
window.openCCModal = openCCModal;
window.openLoanModal = openLoanModal;
window.openCatModal = openCatModal;
window.openAccModal = openAccModal;
window.openTransferModal = openTransferModal;