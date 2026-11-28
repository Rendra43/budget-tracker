"""
Budget Tracker — Android Edition
Entry point untuk py2apk (Web UI mode).
Single-user, offline, SQLite di internal storage Android.
"""
from flask import Flask, render_template, request, jsonify, send_file
from models import (db, User, Category, Transaction, Budget, Account, Asset,
                    CreditCard, Loan, AssetPurchase, AssetSale)
from datetime import datetime, timedelta
from sqlalchemy import func
from pathlib import Path
import os
import sqlite3

import version as v

# ═══════════════════════════════════════════════════
#  PATH CONFIG — Android internal storage
# ═══════════════════════════════════════════════════
# py2apk menyediakan HOME yang bisa ditulis. Kita pakai subfolder khusus.
def _get_data_dir():
    # Coba beberapa lokasi yang valid di Android via py2apk
    candidates = []
    env = os.environ.get('BUDGET_TRACKER_DATA_DIR')
    if env:
        candidates.append(Path(env))
    if os.environ.get('HOME'):
        candidates.append(Path(os.environ['HOME']) / 'BudgetTracker')
    if os.environ.get('EXTERNAL_STORAGE'):
        candidates.append(Path(os.environ['EXTERNAL_STORAGE']) / 'BudgetTracker')
    # Fallback: current dir
    candidates.append(Path.cwd() / 'BudgetTracker')

    for c in candidates:
        try:
            c.mkdir(parents=True, exist_ok=True)
            test = c / '.write_test'
            test.write_text('ok')
            test.unlink()
            return c
        except Exception:
            continue
    raise RuntimeError('Tidak ada folder yang bisa ditulis')


BASE_DIR = _get_data_dir()
INSTANCE_DIR = BASE_DIR / 'instance'
BACKUP_DIR = BASE_DIR / 'backups'
DB_FILE = INSTANCE_DIR / 'expenses.db'

INSTANCE_DIR.mkdir(parents=True, exist_ok=True)
BACKUP_DIR.mkdir(parents=True, exist_ok=True)

# ═══════════════════════════════════════════════════
#  APP
# ═══════════════════════════════════════════════════
app = Flask(__name__)
app.config['SQLALCHEMY_DATABASE_URI'] = f'sqlite:///{DB_FILE}'
app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False
app.config['SECRET_KEY'] = 'android-local-single-user-secret'
app.config['MAX_CONTENT_LENGTH'] = 16 * 1024 * 1024

db.init_app(app)

# ═══════════════════════════════════════════════════
#  SEED DATA (single user)
# ═══════════════════════════════════════════════════
def get_or_create_user():
    user = User.query.first()
    if not user:
        user = User(username='me', display_name='Saya', is_admin=True)
        user.set_password('local')  # tidak dipakai, tapi wajib diisi
        db.session.add(user)
        db.session.commit()
        seed_user_data(user)
    return user


def seed_user_data(user):
    default_cats = [
        ('Makanan', '🍔', '#e74c3c', 'expense'),
        ('Transport', '🚗', '#3498db', 'expense'),
        ('Belanja', '🛍️', '#9b59b6', 'expense'),
        ('Hiburan', '🎮', '#f39c12', 'expense'),
        ('Tagihan', '📄', '#16a085', 'expense'),
        ('Kesehatan', '💊', '#e91e63', 'expense'),
        ('Pendidikan', '📚', '#3f51b5', 'expense'),
        ('Investasi', '📈', '#f39c12', 'expense'),
        ('Cicilan', '🏦', '#9b59b6', 'expense'),
        ('Pembayaran Kartu Kredit', '💳', '#e74c3c', 'expense'),
        ('Biaya Admin', '🏦', '#e67e22', 'expense'),
        ('Lainnya', '📦', '#7f8c8d', 'expense'),
        ('Gaji', '💵', '#27ae60', 'income'),
        ('Bonus', '🎁', '#2ecc71', 'income'),
        ('Transfer Masuk', '📥', '#16a085', 'income'),
        ('Hasil Jual Aset', '💵', '#27ae60', 'income'),
    ]
    for i, (name, icon, color, type_) in enumerate(default_cats):
        db.session.add(Category(
            user_id=user.id, name=name, icon=icon, color=color,
            type=type_, is_default=True, sort_order=i
        ))

    default_accs = [
        ('Cash', '💵', '#27ae60', 'cash', 0),
        ('Rekening Bank', '🏦', '#3498db', 'bank', 0),
        ('E-Wallet', '📱', '#9b59b6', 'ewallet', 0),
    ]
    for name, icon, color, type_, init_bal in default_accs:
        db.session.add(Account(
            user_id=user.id, name=name, icon=icon, color=color,
            type=type_, initial_balance=init_bal, is_default=True
        ))
    db.session.commit()


# ═══════════════════════════════════════════════════
#  HELPERS: AMORTISASI
# ═══════════════════════════════════════════════════
def calculate_monthly_payment(principal, annual_rate, months):
    if months <= 0:
        return 0
    if annual_rate == 0:
        return principal / months
    r = (annual_rate / 100) / 12
    return principal * r / (1 - (1 + r) ** (-months))


def generate_amortization_schedule(principal, annual_rate, months):
    schedule = []
    if months <= 0:
        return schedule
    r = (annual_rate / 100) / 12 if annual_rate > 0 else 0
    monthly = calculate_monthly_payment(principal, annual_rate, months)
    remaining = principal
    for i in range(1, months + 1):
        interest = remaining * r
        principal_part = monthly - interest
        remaining -= principal_part
        schedule.append({
            'month': i, 'payment': round(monthly, 2),
            'interest': round(interest, 2),
            'principal': round(principal_part, 2),
            'remaining': round(max(remaining, 0), 2)
        })
    return schedule


# ═══════════════════════════════════════════════════
#  HELPERS: SALDO
# ═══════════════════════════════════════════════════
def get_account_balance(user_id, account_id):
    acc = Account.query.filter_by(id=account_id, user_id=user_id).first()
    if not acc:
        return None
    income = db.session.query(
        func.coalesce(func.sum(Transaction.amount), 0)
    ).filter(
        Transaction.user_id == user_id,
        Transaction.account_id == account_id,
        Transaction.type == 'income'
    ).scalar()
    expense = db.session.query(
        func.coalesce(func.sum(Transaction.amount), 0)
    ).filter(
        Transaction.user_id == user_id,
        Transaction.account_id == account_id,
        Transaction.type == 'expense'
    ).scalar()
    transfer_in = db.session.query(
        func.coalesce(func.sum(Transaction.amount), 0)
    ).filter(
        Transaction.user_id == user_id,
        Transaction.to_account_id == account_id,
        Transaction.type == 'transfer'
    ).scalar()
    transfer_out = db.session.query(
        func.coalesce(func.sum(Transaction.amount), 0)
    ).filter(
        Transaction.user_id == user_id,
        Transaction.account_id == account_id,
        Transaction.type == 'transfer'
    ).scalar()
    return acc.initial_balance + income + transfer_in - expense - transfer_out


def check_balance_sufficient(user_id, account_id, amount):
    if not account_id:
        return True, None
    current = get_account_balance(user_id, account_id)
    if current is None:
        return False, 'Akun tidak ditemukan'
    if current < amount:
        acc = Account.query.get(account_id)
        short = amount - current
        return False, (
            f'Saldo {acc.name} tidak cukup. '
            f'Saldo: Rp {int(current):,}. '
            f'Dibutuhkan: Rp {int(amount):,}. '
            f'Kurang: Rp {int(short):,}'
        )
    return True, current


# ═══════════════════════════════════════════════════
#  PAGE ROUTES (mobile-first, tanpa login)
# ═══════════════════════════════════════════════════
@app.route('/')
def index():
    return render_template('index.html')


@app.route('/transactions')
def transactions_page():
    return render_template('transactions.html')


@app.route('/assets')
def assets_page():
    return render_template('assets.html')


@app.route('/reports')
def reports_page():
    return render_template('reports.html')


@app.route('/settings')
def settings_page():
    return render_template('settings.html')


# ═══════════════════════════════════════════════════
#  API: APP INFO
# ═══════════════════════════════════════════════════
@app.route('/api/app-info')
def get_app_info():
    return jsonify({
        'name': v.APP_NAME,
        'version': v.APP_VERSION,
        'build_date': v.APP_BUILD_DATE,
        'author': v.AUTHOR,
        'email': v.EMAIL,
        'copyright': v.COPYRIGHT,
        'description': v.DESCRIPTION,
        'data_dir': str(BASE_DIR),
        'db_file': str(DB_FILE),
    })


@app.route('/api/health')
def health():
    return jsonify({'status': 'ok', 'db': DB_FILE.exists()})


# ═══════════════════════════════════════════════════
#  API: CATEGORIES
# ═══════════════════════════════════════════════════
@app.route('/api/categories', methods=['GET'])
def get_categories():
    user = get_or_create_user()
    cats = Category.query.filter_by(user_id=user.id).order_by(Category.sort_order).all()
    return jsonify([{
        'id': c.id, 'name': c.name, 'icon': c.icon,
        'color': c.color, 'type': c.type, 'is_default': c.is_default
    } for c in cats])


@app.route('/api/categories', methods=['POST'])
def add_category():
    user = get_or_create_user()
    data = request.json or {}
    cat = Category(
        user_id=user.id, name=data['name'],
        icon=data.get('icon', '💰'),
        color=data.get('color', '#3498db'),
        type=data.get('type', 'expense')
    )
    db.session.add(cat)
    db.session.commit()
    return jsonify({'id': cat.id, 'message': 'OK'}), 201


@app.route('/api/categories/<int:cat_id>', methods=['PUT'])
def update_category(cat_id):
    user = get_or_create_user()
    cat = Category.query.filter_by(id=cat_id, user_id=user.id).first_or_404()
    data = request.json or {}
    cat.name = data.get('name', cat.name)
    cat.icon = data.get('icon', cat.icon)
    cat.color = data.get('color', cat.color)
    cat.type = data.get('type', cat.type)
    db.session.commit()
    return jsonify({'message': 'OK'})


@app.route('/api/categories/<int:cat_id>', methods=['DELETE'])
def delete_category(cat_id):
    user = get_or_create_user()
    cat = Category.query.filter_by(id=cat_id, user_id=user.id).first_or_404()
    # cegah hapus kalau ada transaksi terkait
    if Transaction.query.filter_by(category_id=cat_id).count() > 0:
        return jsonify({'error': 'Kategori punya transaksi, tidak bisa dihapus'}), 400
    db.session.delete(cat)
    db.session.commit()
    return jsonify({'message': 'OK'})


# ═══════════════════════════════════════════════════
#  API: ACCOUNTS
# ═══════════════════════════════════════════════════
@app.route('/api/accounts', methods=['GET'])
def get_accounts():
    user = get_or_create_user()
    accounts = Account.query.filter_by(user_id=user.id).all()
    result = []
    for acc in accounts:
        balance = get_account_balance(user.id, acc.id)
        asset_value = db.session.query(
            func.coalesce(func.sum(Asset.quantity * Asset.current_price), 0)
        ).filter(Asset.user_id == user.id, Asset.account_id == acc.id).scalar()
        result.append({
            'id': acc.id, 'name': acc.name, 'icon': acc.icon,
            'color': acc.color, 'type': acc.type,
            'initial_balance': acc.initial_balance, 'balance': balance,
            'asset_value': asset_value,
            'total_wealth': balance + asset_value,
            'is_negative': balance < 0,
            'is_default': acc.is_default
        })
    return jsonify(result)


@app.route('/api/accounts', methods=['POST'])
def add_account():
    user = get_or_create_user()
    data = request.json or {}
    acc = Account(
        user_id=user.id, name=data['name'],
        icon=data.get('icon', '💳'),
        color=data.get('color', '#3498db'),
        type=data.get('type', 'cash'),
        initial_balance=float(data.get('initial_balance', 0))
    )
    db.session.add(acc)
    db.session.commit()
    return jsonify({'id': acc.id, 'message': 'OK'}), 201


@app.route('/api/accounts/<int:acc_id>', methods=['PUT'])
def update_account(acc_id):
    user = get_or_create_user()
    data = request.json or {}
    acc = Account.query.filter_by(id=acc_id, user_id=user.id).first_or_404()
    acc.name = data.get('name', acc.name)
    acc.icon = data.get('icon', acc.icon)
    acc.color = data.get('color', acc.color)
    acc.type = data.get('type', acc.type)
    if 'initial_balance' in data:
        acc.initial_balance = float(data['initial_balance'])
    db.session.commit()
    return jsonify({'message': 'OK'})


@app.route('/api/accounts/<int:acc_id>', methods=['DELETE'])
def delete_account(acc_id):
    user = get_or_create_user()
    acc = Account.query.filter_by(id=acc_id, user_id=user.id).first_or_404()
    Transaction.query.filter_by(account_id=acc_id).update({'account_id': None})
    Transaction.query.filter_by(to_account_id=acc_id).update({'to_account_id': None})
    Asset.query.filter_by(account_id=acc_id).update({'account_id': None})
    db.session.delete(acc)
    db.session.commit()
    return jsonify({'message': 'OK'})


# ═══════════════════════════════════════════════════
#  API: TRANSACTIONS
# ═══════════════════════════════════════════════════
@app.route('/api/transactions', methods=['GET'])
def get_transactions():
    user = get_or_create_user()
    start = request.args.get('start')
    end = request.args.get('end')
    type_filter = request.args.get('type')
    cat_id = request.args.get('category_id')

    query = Transaction.query.filter_by(user_id=user.id)
    if start:
        query = query.filter(Transaction.date >= datetime.fromisoformat(start))
    if end:
        query = query.filter(Transaction.date <= datetime.fromisoformat(end))
    if type_filter:
        query = query.filter(Transaction.type == type_filter)
    if cat_id:
        query = query.filter(Transaction.category_id == int(cat_id))

    txns = query.order_by(Transaction.date.desc()).all()
    return jsonify([{
        'id': t.id, 'amount': t.amount, 'note': t.note,
        'date': t.date.isoformat(),
        'category_id': t.category_id,
        'category_name': t.category.name if t.category else '—',
        'category_icon': t.category.icon if t.category else '❓',
        'category_color': t.category.color if t.category else '#888',
        'type': t.type,
        'account_id': t.account_id,
        'account_name': t.account.name if t.account else '—',
        'account_icon': t.account.icon if t.account else '❓',
        'credit_card_id': t.credit_card_id,
        'credit_card_name': t.credit_card.name if t.credit_card else None,
    } for t in txns])


@app.route('/api/transactions', methods=['POST'])
def add_transaction():
    user = get_or_create_user()
    data = request.json or {}
    date_val = datetime.fromisoformat(data['date']) if data.get('date') else datetime.utcnow()
    cat = Category.query.filter_by(id=data['category_id'], user_id=user.id).first()
    if not cat:
        return jsonify({'error': 'Kategori tidak ditemukan'}), 404

    amount = float(data['amount'])
    account_id = data.get('account_id')
    credit_card_id = data.get('credit_card_id')

    if credit_card_id:
        account_id = None

    if cat.type == 'expense' and account_id and not credit_card_id:
        ok, msg = check_balance_sufficient(user.id, account_id, amount)
        if not ok:
            return jsonify({'error': msg, 'code': 'insufficient_balance'}), 400

    if credit_card_id and cat.type == 'expense':
        cc = CreditCard.query.filter_by(id=credit_card_id, user_id=user.id).first()
        if cc and cc.limit > 0 and cc.current_balance + amount > cc.limit:
            sisa = cc.limit - cc.current_balance
            return jsonify({
                'error': f'Limit kartu {cc.name} tidak cukup. '
                         f'Tersedia: Rp {int(sisa):,}',
                'code': 'insufficient_credit'
            }), 400

    txn = Transaction(
        user_id=user.id, amount=amount,
        note=data.get('note', ''), date=date_val,
        category_id=cat.id, type=cat.type,
        account_id=account_id,
        credit_card_id=credit_card_id
    )
    db.session.add(txn)

    if txn.type == 'expense' and txn.credit_card_id:
        cc = CreditCard.query.filter_by(id=txn.credit_card_id, user_id=user.id).first()
        if cc:
            cc.current_balance += txn.amount

    db.session.commit()
    return jsonify({'id': txn.id, 'message': 'OK'}), 201


@app.route('/api/transactions/<int:txn_id>', methods=['DELETE'])
def delete_transaction(txn_id):
    user = get_or_create_user()
    txn = Transaction.query.filter_by(id=txn_id, user_id=user.id).first_or_404()
    effects = []

    if txn.type == 'expense' and txn.credit_card_id:
        cc = CreditCard.query.filter_by(id=txn.credit_card_id, user_id=user.id).first()
        if cc:
            cc.current_balance = max(0, cc.current_balance - txn.amount)
            effects.append(f'Hutang CC {cc.name} dikurangi')

    if txn.type == 'expense' and txn.paid_cc_id:
        cc = CreditCard.query.filter_by(id=txn.paid_cc_id, user_id=user.id).first()
        if cc:
            cc.current_balance += txn.amount
            effects.append(f'Hutang CC {cc.name} dikembalikan')

    if txn.type == 'expense' and txn.loan_id:
        loan = Loan.query.filter_by(id=txn.loan_id, user_id=user.id).first()
        if loan:
            import re
            m_p = re.search(r'Pokok:\s*([\d,]+)', txn.note or '')
            m_i = re.search(r'Bunga:\s*([\d,]+)', txn.note or '')
            principal_paid = float(m_p.group(1).replace(',', '')) if m_p else loan.last_principal_paid
            interest_paid = float(m_i.group(1).replace(',', '')) if m_i else (txn.amount - principal_paid)
            loan.principal += principal_paid
            loan.remaining_principal = loan.principal
            loan.paid_principal = max(0, loan.paid_principal - principal_paid)
            loan.paid_interest = max(0, loan.paid_interest - interest_paid)
            loan.paid_months = max(0, loan.paid_months - 1)
            if loan.last_payment == txn.amount:
                loan.last_payment = 0
                loan.last_principal_paid = 0
                loan.last_payment_date = None
            loan.monthly_payment = calculate_monthly_payment(
                loan.principal, loan.interest_rate, loan.tenor_months)
            effects.append(f'KPR {loan.name}: sisa pokok dikembalikan')

    db.session.delete(txn)
    db.session.commit()
    return jsonify({'message': 'Transaksi dihapus', 'effects': effects})


# ═══════════════════════════════════════════════════
#  API: TRANSFER
# ═══════════════════════════════════════════════════
@app.route('/api/transfer', methods=['POST'])
def transfer():
    user = get_or_create_user()
    data = request.json or {}
    amount = float(data['amount'])
    admin_fee = float(data.get('admin_fee', 0) or 0)
    from_id = data['from_account_id']
    to_id = data['to_account_id']

    if from_id == to_id:
        return jsonify({'error': 'Akun harus berbeda'}), 400

    total_out = amount + admin_fee
    ok, msg = check_balance_sufficient(user.id, from_id, total_out)
    if not ok:
        return jsonify({'error': msg, 'code': 'insufficient_balance'}), 400

    cat = Category.query.filter_by(name='Transfer Masuk', user_id=user.id).first()
    if not cat:
        cat = Category(user_id=user.id, name='Transfer Masuk',
                       icon='📥', type='income')
        db.session.add(cat)
        db.session.commit()

    date_val = datetime.fromisoformat(data['date']) if data.get('date') else datetime.utcnow()

    txn = Transaction(
        user_id=user.id, amount=amount,
        note=data.get('note', 'Transfer antar akun'),
        date=date_val, category_id=cat.id, type='transfer',
        account_id=from_id, to_account_id=to_id, admin_fee=admin_fee
    )
    db.session.add(txn)

    if admin_fee > 0:
        admin_cat = Category.query.filter_by(name='Biaya Admin', user_id=user.id).first()
        if not admin_cat:
            admin_cat = Category(user_id=user.id, name='Biaya Admin',
                                 icon='🏦', type='expense', color='#e67e22')
            db.session.add(admin_cat)
            db.session.flush()
        db.session.add(Transaction(
            user_id=user.id, amount=admin_fee,
            note=f'Biaya admin transfer' + (f' — {data.get("note")}' if data.get('note') else ''),
            date=date_val, category_id=admin_cat.id, type='expense',
            account_id=from_id
        ))

    db.session.commit()
    return jsonify({'id': txn.id, 'total_out': total_out,
                    'admin_fee': admin_fee, 'message': 'OK'}), 201


# ═══════════════════════════════════════════════════
#  API: STATS (dipakai dashboard & reports)
# ═══════════════════════════════════════════════════
@app.route('/api/stats/filtered')
def get_filtered_stats():
    user = get_or_create_user()
    start = request.args.get('start')
    end = request.args.get('end')
    category_id = request.args.get('category_id')
    type_filter = request.args.get('type', 'expense')

    if not start:
        now = datetime.utcnow()
        start = datetime(now.year, now.month, 1).isoformat()
    if not end:
        now = datetime.utcnow()
        end = (datetime(now.year + 1, 1, 1) if now.month == 12
               else datetime(now.year, now.month + 1, 1)).isoformat()

    start_dt = datetime.fromisoformat(start.replace('Z', ''))
    end_dt = datetime.fromisoformat(end.replace('Z', ''))

    query = Transaction.query.filter(
        Transaction.user_id == user.id,
        Transaction.date >= start_dt,
        Transaction.date < end_dt
    )
    if category_id and category_id != 'all':
        query = query.filter(Transaction.category_id == int(category_id))

    txns = query.order_by(Transaction.date.asc()).all()

    if type_filter == 'expense':
        filtered = [t for t in txns if t.type == 'expense']
    elif type_filter == 'income':
        filtered = [t for t in txns if t.type == 'income']
    else:
        filtered = txns

    total_amount = sum(t.amount for t in filtered)

    daily_map = {}
    for t in filtered:
        d = t.date.strftime('%Y-%m-%d')
        daily_map[d] = daily_map.get(d, 0) + t.amount

    all_days = []
    cur = start_dt.replace(hour=0, minute=0, second=0, microsecond=0)
    end_day = end_dt.replace(hour=0, minute=0, second=0, microsecond=0)
    while cur < end_day:
        ds = cur.strftime('%Y-%m-%d')
        all_days.append({'date': ds, 'total': daily_map.get(ds, 0)})
        cur += timedelta(days=1)

    by_cat = {}
    for t in filtered:
        key = t.category_id
        if key not in by_cat:
            by_cat[key] = {
                'id': t.category_id,
                'name': t.category.name if t.category else '—',
                'icon': t.category.icon if t.category else '❓',
                'color': t.category.color if t.category else '#888',
                'total': 0, 'count': 0
            }
        by_cat[key]['total'] += t.amount
        by_cat[key]['count'] += 1

    by_cat_list = sorted(by_cat.values(), key=lambda x: x['total'], reverse=True)
    top_txns = sorted(filtered, key=lambda x: x.amount, reverse=True)[:10]

    return jsonify({
        'total': total_amount,
        'total_expense': sum(t.amount for t in txns if t.type == 'expense'),
        'total_income': sum(t.amount for t in txns if t.type == 'income'),
        'count': len(filtered),
        'daily': all_days,
        'by_category': by_cat_list,
        'top_transactions': [{
            'id': t.id, 'amount': t.amount, 'note': t.note,
            'date': t.date.isoformat(),
            'category_name': t.category.name if t.category else '—',
            'category_icon': t.category.icon if t.category else '❓',
            'category_color': t.category.color if t.category else '#888',
            'account_name': t.account.name if t.account else '—',
            'account_icon': t.account.icon if t.account else '❓',
        } for t in top_txns],
        'start': start_dt.isoformat(),
        'end': end_dt.isoformat(),
    })


# ═══════════════════════════════════════════════════
#  API: BUDGET (Anggaran Bulanan) — FITUR BARU
# ═══════════════════════════════════════════════════
@app.route('/api/budgets', methods=['GET'])
def get_budgets():
    """Ambil anggaran bulan tertentu + progress pemakaian."""
    user = get_or_create_user()
    month = request.args.get('month') or datetime.utcnow().strftime('%Y-%m')
    year, m = map(int, month.split('-'))
    start = datetime(year, m, 1)
    end = datetime(year + 1, 1, 1) if m == 12 else datetime(year, m + 1, 1)

    budgets = Budget.query.filter_by(user_id=user.id, month=month).all()
    result = []
    for b in budgets:
        used = db.session.query(
            func.coalesce(func.sum(Transaction.amount), 0)
        ).filter(
            Transaction.user_id == user.id,
            Transaction.category_id == b.category_id,
            Transaction.type == 'expense',
            Transaction.date >= start,
            Transaction.date < end
        ).scalar()

        pct = (used / b.amount * 100) if b.amount > 0 else 0
        result.append({
            'id': b.id,
            'category_id': b.category_id,
            'category_name': b.category.name if b.category else '—',
            'category_icon': b.category.icon if b.category else '❓',
            'category_color': b.category.color if b.category else '#888',
            'amount': b.amount,
            'used': used,
            'remaining': max(0, b.amount - used),
            'percentage': min(100, pct),
            'is_over': used > b.amount,
            'month': b.month,
        })
    return jsonify(result)


@app.route('/api/budgets', methods=['POST'])
def set_budget():
    """Set/update anggaran untuk kategori di bulan tertentu."""
    user = get_or_create_user()
    data = request.json or {}
    month = data.get('month') or datetime.utcnow().strftime('%Y-%m')
    category_id = int(data['category_id'])
    amount = float(data['amount'])

    existing = Budget.query.filter_by(
        user_id=user.id, category_id=category_id, month=month
    ).first()

    if existing:
        existing.amount = amount
    else:
        db.session.add(Budget(
            user_id=user.id, category_id=category_id,
            amount=amount, month=month
        ))
    db.session.commit()
    return jsonify({'message': 'OK'}), 201


@app.route('/api/budgets/<int:budget_id>', methods=['DELETE'])
def delete_budget(budget_id):
    user = get_or_create_user()
    b = Budget.query.filter_by(id=budget_id, user_id=user.id).first_or_404()
    db.session.delete(b)
    db.session.commit()
    return jsonify({'message': 'OK'})


@app.route('/api/budgets/summary')
def budget_summary():
    """Ringkasan anggaran bulan ini (untuk widget dashboard)."""
    user = get_or_create_user()
    month = request.args.get('month') or datetime.utcnow().strftime('%Y-%m')
    year, m = map(int, month.split('-'))
    start = datetime(year, m, 1)
    end = datetime(year + 1, 1, 1) if m == 12 else datetime(year, m + 1, 1)

    budgets = Budget.query.filter_by(user_id=user.id, month=month).all()
    total_budget = sum(b.amount for b in budgets)
    total_used = 0
    for b in budgets:
        used = db.session.query(
            func.coalesce(func.sum(Transaction.amount), 0)
        ).filter(
            Transaction.user_id == user.id,
            Transaction.category_id == b.category_id,
            Transaction.type == 'expense',
            Transaction.date >= start,
            Transaction.date < end
        ).scalar()
        total_used += used

    return jsonify({
        'month': month,
        'total_budget': total_budget,
        'total_used': total_used,
        'total_remaining': max(0, total_budget - total_used),
        'percentage': (total_used / total_budget * 100) if total_budget > 0 else 0,
        'category_count': len(budgets),
    })


# ═══════════════════════════════════════════════════
#  API: CREDIT CARDS
# ═══════════════════════════════════════════════════
@app.route('/api/credit-cards', methods=['GET'])
def get_credit_cards():
    user = get_or_create_user()
    cards = CreditCard.query.filter_by(user_id=user.id).all()
    return jsonify([{
        'id': c.id, 'name': c.name, 'icon': c.icon, 'color': c.color,
        'limit': c.limit, 'current_balance': c.current_balance,
        'available': c.limit - c.current_balance,
        'utilization': (c.current_balance / c.limit * 100) if c.limit else 0,
        'due_day': c.due_day,
    } for c in cards])


@app.route('/api/credit-cards', methods=['POST'])
def add_credit_card():
    user = get_or_create_user()
    data = request.json or {}
    cc = CreditCard(
        user_id=user.id, name=data['name'],
        icon=data.get('icon', '💳'),
        color=data.get('color', '#e74c3c'),
        limit=float(data.get('limit', 0)),
        current_balance=float(data.get('current_balance', 0)),
        due_day=int(data.get('due_day', 15))
    )
    db.session.add(cc)
    db.session.commit()
    return jsonify({'id': cc.id, 'message': 'OK'}), 201


@app.route('/api/credit-cards/<int:cc_id>', methods=['PUT'])
def update_credit_card(cc_id):
    user = get_or_create_user()
    data = request.json or {}
    cc = CreditCard.query.filter_by(id=cc_id, user_id=user.id).first_or_404()
    cc.name = data.get('name', cc.name)
    cc.icon = data.get('icon', cc.icon)
    cc.color = data.get('color', cc.color)
    if 'limit' in data: cc.limit = float(data['limit'])
    if 'current_balance' in data: cc.current_balance = float(data['current_balance'])
    if 'due_day' in data: cc.due_day = int(data['due_day'])
    db.session.commit()
    return jsonify({'message': 'OK'})


@app.route('/api/credit-cards/<int:cc_id>', methods=['DELETE'])
def delete_credit_card(cc_id):
    user = get_or_create_user()
    cc = CreditCard.query.filter_by(id=cc_id, user_id=user.id).first_or_404()
    Transaction.query.filter_by(credit_card_id=cc_id).update({'credit_card_id': None})
    db.session.delete(cc)
    db.session.commit()
    return jsonify({'message': 'OK'})


@app.route('/api/credit-cards/<int:cc_id>/pay', methods=['POST'])
def pay_credit_card(cc_id):
    user = get_or_create_user()
    data = request.json or {}
    amount = float(data['amount'])
    from_account_id = data['from_account_id']
    cc = CreditCard.query.filter_by(id=cc_id, user_id=user.id).first_or_404()

    if amount <= 0:
        return jsonify({'error': 'Jumlah harus > 0'}), 400

    ok, msg = check_balance_sufficient(user.id, from_account_id, amount)
    if not ok:
        return jsonify({'error': msg, 'code': 'insufficient_balance'}), 400

    cat = Category.query.filter_by(name='Pembayaran Kartu Kredit', user_id=user.id).first()
    if not cat:
        cat = Category(user_id=user.id, name='Pembayaran Kartu Kredit',
                       icon='💳', type='expense', color='#e74c3c')
        db.session.add(cat)
        db.session.commit()

    txn = Transaction(
        user_id=user.id, amount=amount,
        note=data.get('note', f'Bayar tagihan {cc.name}'),
        date=datetime.fromisoformat(data['date']) if data.get('date') else datetime.utcnow(),
        category_id=cat.id, type='expense',
        account_id=from_account_id, paid_cc_id=cc.id
    )
    db.session.add(txn)
    cc.current_balance = max(0, cc.current_balance - amount)
    db.session.commit()
    return jsonify({'id': txn.id, 'message': 'OK'}), 201


# ═══════════════════════════════════════════════════
#  API: LOANS
# ═══════════════════════════════════════════════════
@app.route('/api/loans', methods=['GET'])
def get_loans():
    user = get_or_create_user()
    loans = Loan.query.filter_by(user_id=user.id).all()
    result = []
    for l in loans:
        progress = ((l.initial_principal - l.principal) / l.initial_principal * 100
                    if l.initial_principal > 0 else 0)
        progress = max(0, min(100, progress))
        est_next = calculate_monthly_payment(l.principal, l.interest_rate, l.tenor_months)
        result.append({
            'id': l.id, 'name': l.name, 'icon': l.icon, 'color': l.color,
            'principal': l.principal,
            'initial_principal': l.initial_principal,
            'interest_rate': l.interest_rate,
            'tenor_months': l.tenor_months,
            'monthly_payment': est_next,
            'last_payment': l.last_payment,
            'paid_months': l.paid_months,
            'progress': progress,
            'loan_type': l.loan_type,
            'note': l.note
        })
    return jsonify(result)


@app.route('/api/loans', methods=['POST'])
def add_loan():
    user = get_or_create_user()
    data = request.json or {}
    principal = float(data['principal'])
    initial_principal = float(data.get('initial_principal', 0) or principal)
    rate = float(data.get('interest_rate', 0))
    tenor = int(data['tenor_months'])
    monthly = calculate_monthly_payment(principal, rate, tenor)

    loan = Loan(
        user_id=user.id, name=data['name'],
        icon=data.get('icon', '🏠'),
        color=data.get('color', '#9b59b6'),
        principal=principal, initial_principal=initial_principal,
        interest_rate=rate, tenor_months=tenor,
        start_date=datetime.fromisoformat(data['start_date']) if data.get('start_date') else datetime.utcnow(),
        monthly_payment=monthly, remaining_principal=principal,
        loan_type=data.get('loan_type', 'kpr'), note=data.get('note', '')
    )
    db.session.add(loan)
    db.session.commit()
    return jsonify({'id': loan.id, 'monthly_payment': monthly, 'message': 'OK'}), 201


@app.route('/api/loans/<int:loan_id>', methods=['DELETE'])
def delete_loan(loan_id):
    user = get_or_create_user()
    l = Loan.query.filter_by(id=loan_id, user_id=user.id).first_or_404()
    Transaction.query.filter_by(loan_id=loan_id).update({'loan_id': None})
    db.session.delete(l)
    db.session.commit()
    return jsonify({'message': 'OK'})


@app.route('/api/loans/<int:loan_id>/pay', methods=['POST'])
def pay_loan(loan_id):
    user = get_or_create_user()
    data = request.json or {}
    l = Loan.query.filter_by(id=loan_id, user_id=user.id).first_or_404()
    from_account_id = data['from_account_id']
    amount = float(data['amount'])
    principal_paid = float(data.get('principal_paid', 0))

    if amount <= 0:
        return jsonify({'error': 'Jumlah bayar harus > 0'}), 400
    if principal_paid < 0:
        return jsonify({'error': 'Nilai pokok tidak boleh negatif'}), 400
    if principal_paid > amount:
        return jsonify({'error': 'Nilai pokok > jumlah bayar'}), 400
    if principal_paid > l.principal:
        return jsonify({'error': f'Pokok melebihi sisa (Rp {int(l.principal):,})'}), 400

    interest_paid = amount - principal_paid
    ok, msg = check_balance_sufficient(user.id, from_account_id, amount)
    if not ok:
        return jsonify({'error': msg, 'code': 'insufficient_balance'}), 400

    l.principal = max(0, l.principal - principal_paid)
    l.remaining_principal = l.principal
    l.paid_principal += principal_paid
    l.paid_interest += interest_paid
    l.paid_months += 1
    l.last_payment = amount
    l.last_principal_paid = principal_paid
    l.last_payment_date = datetime.fromisoformat(data['date']) if data.get('date') else datetime.utcnow()
    l.monthly_payment = calculate_monthly_payment(l.principal, l.interest_rate, l.tenor_months)

    cat = Category.query.filter_by(name='Cicilan', user_id=user.id).first()
    if not cat:
        cat = Category(user_id=user.id, name='Cicilan', icon='🏦',
                       type='expense', color='#9b59b6')
        db.session.add(cat)
        db.session.commit()

    note = data.get('note') or (
        f'Cicilan {l.name} bulan {l.paid_months} '
        f'(Pokok: {int(principal_paid):,}, Bunga: {int(interest_paid):,})'
    )
    db.session.add(Transaction(
        user_id=user.id, amount=amount, note=note,
        date=l.last_payment_date, category_id=cat.id,
        type='expense', account_id=from_account_id, loan_id=l.id
    ))
    db.session.commit()
    return jsonify({
        'id': l.id, 'interest_paid': interest_paid,
        'principal_paid': principal_paid,
        'remaining_principal': l.principal,
        'next_estimate': l.monthly_payment, 'message': 'OK'
    }), 201


@app.route('/api/loans/<int:loan_id>/schedule')
def loan_schedule(loan_id):
    user = get_or_create_user()
    l = Loan.query.filter_by(id=loan_id, user_id=user.id).first_or_404()
    return jsonify(generate_amortization_schedule(
        l.principal, l.interest_rate, l.tenor_months))


# ═══════════════════════════════════════════════════
#  API: ASSETS (ringkas — detail di halaman aset)
# ═══════════════════════════════════════════════════
@app.route('/api/assets', methods=['GET'])
def get_assets():
    user = get_or_create_user()
    assets = Asset.query.filter_by(user_id=user.id).all()
    return jsonify([{
        'id': a.id, 'name': a.name, 'unit': a.unit,
        'quantity': a.quantity, 'buy_price': a.buy_price,
        'current_price': a.current_price, 'icon': a.icon,
        'color': a.color, 'account_id': a.account_id,
        'account_name': a.account.name if a.account else None,
        'value': a.quantity * a.current_price,
        'cost': a.quantity * a.buy_price,
        'profit': a.quantity * (a.current_price - a.buy_price),
    } for a in assets])


@app.route('/api/assets/<int:asset_id>', methods=['PUT'])
def update_asset(asset_id):
    user = get_or_create_user()
    data = request.json or {}
    a = Asset.query.filter_by(id=asset_id, user_id=user.id).first_or_404()
    a.name = data.get('name', a.name)
    a.unit = data.get('unit', a.unit)
    if 'quantity' in data: a.quantity = float(data['quantity'])
    if 'buy_price' in data: a.buy_price = float(data['buy_price'])
    if 'current_price' in data: a.current_price = float(data['current_price'])
    a.icon = data.get('icon', a.icon)
    a.color = data.get('color', a.color)
    a.note = data.get('note', a.note)
    db.session.commit()
    return jsonify({'message': 'OK'})


@app.route('/api/assets/<int:asset_id>', methods=['DELETE'])
def delete_asset(asset_id):
    user = get_or_create_user()
    a = Asset.query.filter_by(id=asset_id, user_id=user.id).first_or_404()
    db.session.delete(a)
    db.session.commit()
    return jsonify({'message': 'OK'})


# ═══════════════════════════════════════════════════
#  API: BACKUP (tanpa open_folder / export Documents)
# ═══════════════════════════════════════════════════
def _human_size(n):
    for unit in ['B', 'KB', 'MB', 'GB']:
        if n < 1024:
            return f'{n:.1f} {unit}'
        n /= 1024
    return f'{n:.1f} TB'


@app.route('/api/backups', methods=['GET'])
def list_backups():
    backups = []
    for f in sorted(BACKUP_DIR.glob('*.db'),
                    key=lambda p: p.stat().st_mtime, reverse=True):
        st = f.stat()
        backups.append({
            'filename': f.name, 'size': st.st_size,
            'size_human': _human_size(st.st_size),
            'created': datetime.fromtimestamp(st.st_mtime).isoformat(),
        })
    db_info = None
    if DB_FILE.exists():
        st = DB_FILE.stat()
        db_info = {
            'size': st.st_size, 'size_human': _human_size(st.st_size),
            'modified': datetime.fromtimestamp(st.st_mtime).isoformat(),
        }
    return jsonify({'backups': backups, 'count': len(backups), 'db': db_info})


@app.route('/api/backups', methods=['POST'])
def create_backup():
    if not DB_FILE.exists():
        return jsonify({'error': 'Database tidak ditemukan'}), 404
    data = request.json or {}
    label = (data.get('label') or '').strip()
    stamp = datetime.now().strftime('%Y%m%d_%H%M%S')
    filename = f'backup_{stamp}_{label}.db' if label else f'backup_{stamp}.db'
    dest = BACKUP_DIR / filename
    try:
        src = sqlite3.connect(str(DB_FILE))
        dst = sqlite3.connect(str(dest))
        with dst:
            src.backup(dst)
        dst.close()
        src.close()
    except Exception as e:
        return jsonify({'error': f'Gagal backup: {e}'}), 500
    st = dest.stat()
    return jsonify({'message': 'Backup dibuat', 'filename': filename,
                    'size_human': _human_size(st.st_size)}), 201


@app.route('/api/backups/<filename>/download')
def download_backup(filename):
    if '/' in filename or '\\' in filename or '..' in filename:
        return jsonify({'error': 'Nama tidak valid'}), 400
    fp = BACKUP_DIR / filename
    if not fp.exists():
        return jsonify({'error': 'Tidak ditemukan'}), 404
    return send_file(str(fp), as_attachment=True,
                     download_name=filename, mimetype='application/x-sqlite3')


@app.route('/api/backups/<filename>', methods=['DELETE'])
def delete_backup(filename):
    if '/' in filename or '\\' in filename or '..' in filename:
        return jsonify({'error': 'Nama tidak valid'}), 400
    fp = BACKUP_DIR / filename
    if not fp.exists():
        return jsonify({'error': 'Tidak ditemukan'}), 404
    fp.unlink()
    return jsonify({'message': 'Backup dihapus'})


# ═══════════════════════════════════════════════════
#  INIT
# ═══════════════════════════════════════════════════
with app.app_context():
    db.create_all()
    get_or_create_user()

# ═══════════════════════════════════════════════════
#  API: RESET DATA (untuk Zona Bahaya di Settings)
# ═══════════════════════════════════════════════════
@app.route('/api/reset-data', methods=['POST'])
def reset_data():
    user = get_or_create_user()
    # Hapus transaksi, budget, aset, CC, KPR, akun, kategori
    Transaction.query.filter_by(user_id=user.id).delete()
    Budget.query.filter_by(user_id=user.id).delete()
    AssetPurchase.query.filter_by(user_id=user.id).delete()
    AssetSale.query.filter_by(user_id=user.id).delete()
    Asset.query.filter_by(user_id=user.id).delete()
    CreditCard.query.filter_by(user_id=user.id).delete()
    Loan.query.filter_by(user_id=user.id).delete()
    Account.query.filter_by(user_id=user.id).delete()
    Category.query.filter_by(user_id=user.id).delete()
    db.session.commit()

    # Seed ulang kategori & akun default
    seed_user_data(user)
    return jsonify({'message': 'Data berhasil direset'})
    
# ═══════════════════════════════════════════════════
#  ENTRY POINT — untuk py2apk
# ═══════════════════════════════════════════════════
if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    app.run(debug=False, host='127.0.0.1', port=port)