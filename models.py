from flask_sqlalchemy import SQLAlchemy
from datetime import datetime

db = SQLAlchemy()


class User(db.Model):
    __tablename__ = 'users'
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(80), unique=True, nullable=False)
    display_name = db.Column(db.String(120))
    password_hash = db.Column(db.String(255))
    is_admin = db.Column(db.Boolean, default=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    last_login = db.Column(db.DateTime)

    categories = db.relationship('Category', backref='user', cascade='all, delete-orphan')
    accounts = db.relationship('Account', backref='user', cascade='all, delete-orphan')
    transactions = db.relationship('Transaction', backref='user', cascade='all, delete-orphan')
    budgets = db.relationship('Budget', backref='user', cascade='all, delete-orphan')

    # ─── PERBAIKAN: BYPASS PASSWORD UNTUK ANDROID ───
    def set_password(self, pw):
        self.password_hash = 'no_password_needed'

    def check_password(self, pw):
        return True

    def to_dict(self):
        return {
            'id': self.id, 'username': self.username,
            'display_name': self.display_name,
            'is_admin': self.is_admin,
        }


class Category(db.Model):
    __tablename__ = 'categories'
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)
    name = db.Column(db.String(80), nullable=False)
    icon = db.Column(db.String(8), default='💰')
    color = db.Column(db.String(16), default='#3498db')
    type = db.Column(db.String(16), default='expense')
    is_default = db.Column(db.Boolean, default=False)
    sort_order = db.Column(db.Integer, default=0)


class Account(db.Model):
    __tablename__ = 'accounts'
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)
    name = db.Column(db.String(80), nullable=False)
    icon = db.Column(db.String(8), default='💳')
    color = db.Column(db.String(16), default='#3498db')
    type = db.Column(db.String(16), default='cash')
    initial_balance = db.Column(db.Float, default=0)
    is_default = db.Column(db.Boolean, default=False)


class Transaction(db.Model):
    __tablename__ = 'transactions'
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)
    amount = db.Column(db.Float, nullable=False)
    note = db.Column(db.String(255), default='')
    date = db.Column(db.DateTime, default=datetime.utcnow, index=True)
    category_id = db.Column(db.Integer, db.ForeignKey('categories.id'))
    type = db.Column(db.String(16), default='expense')
    account_id = db.Column(db.Integer, db.ForeignKey('accounts.id'))
    to_account_id = db.Column(db.Integer, db.ForeignKey('accounts.id'))
    credit_card_id = db.Column(db.Integer, db.ForeignKey('credit_cards.id'))
    paid_cc_id = db.Column(db.Integer, db.ForeignKey('credit_cards.id'))
    loan_id = db.Column(db.Integer, db.ForeignKey('loans.id'))
    admin_fee = db.Column(db.Float, default=0)

    category = db.relationship('Category')
    account = db.relationship('Account', foreign_keys=[account_id])
    credit_card = db.relationship('CreditCard', foreign_keys=[credit_card_id])


class Budget(db.Model):
    __tablename__ = 'budgets'
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)
    category_id = db.Column(db.Integer, db.ForeignKey('categories.id'), nullable=False)
    amount = db.Column(db.Float, nullable=False, default=0)
    month = db.Column(db.String(7), nullable=False)  # format: '2025-01'
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    category = db.relationship('Category')

    __table_args__ = (
        db.UniqueConstraint('user_id', 'category_id', 'month', name='uq_budget'),
    )


class Asset(db.Model):
    __tablename__ = 'assets'
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)
    name = db.Column(db.String(120), nullable=False)
    unit = db.Column(db.String(20), default='unit')
    quantity = db.Column(db.Float, default=0)
    buy_price = db.Column(db.Float, default=0)
    current_price = db.Column(db.Float, default=0)
    icon = db.Column(db.String(8), default='🥇')
    color = db.Column(db.String(16), default='#f39c12')
    account_id = db.Column(db.Integer, db.ForeignKey('accounts.id'))
    note = db.Column(db.String(255), default='')

    account = db.relationship('Account')


class AssetPurchase(db.Model):
    __tablename__ = 'asset_purchases'
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)
    asset_id = db.Column(db.Integer, db.ForeignKey('assets.id'))
    quantity = db.Column(db.Float, nullable=False)
    price_per_unit = db.Column(db.Float, nullable=False)
    total = db.Column(db.Float, nullable=False)
    account_id = db.Column(db.Integer, db.ForeignKey('accounts.id'))
    note = db.Column(db.String(255), default='')
    date = db.Column(db.DateTime, default=datetime.utcnow)

    asset = db.relationship('Asset')
    account = db.relationship('Account')


class AssetSale(db.Model):
    __tablename__ = 'asset_sales'
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)
    asset_id = db.Column(db.Integer, db.ForeignKey('assets.id'))
    quantity = db.Column(db.Float, nullable=False)
    price_per_unit = db.Column(db.Float, nullable=False)
    total = db.Column(db.Float, nullable=False)
    avg_cost_at_sale = db.Column(db.Float, default=0)
    realized_profit = db.Column(db.Float, default=0)
    account_id = db.Column(db.Integer, db.ForeignKey('accounts.id'))
    note = db.Column(db.String(255), default='')
    date = db.Column(db.DateTime, default=datetime.utcnow)

    asset = db.relationship('Asset')
    account = db.relationship('Account')


class CreditCard(db.Model):
    __tablename__ = 'credit_cards'
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)
    name = db.Column(db.String(80), nullable=False)
    icon = db.Column(db.String(8), default='💳')
    color = db.Column(db.String(16), default='#e74c3c')
    limit = db.Column(db.Float, default=0)
    current_balance = db.Column(db.Float, default=0)
    due_day = db.Column(db.Integer, default=15)
    is_default = db.Column(db.Boolean, default=False)


class Loan(db.Model):
    __tablename__ = 'loans'
    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey('users.id'), nullable=False)
    name = db.Column(db.String(80), nullable=False)
    icon = db.Column(db.String(8), default='🏠')
    color = db.Column(db.String(16), default='#9b59b6')
    principal = db.Column(db.Float, default=0)
    initial_principal = db.Column(db.Float, default=0)
    interest_rate = db.Column(db.Float, default=0)
    tenor_months = db.Column(db.Integer, default=0)
    start_date = db.Column(db.DateTime, default=datetime.utcnow)
    monthly_payment = db.Column(db.Float, default=0)
    last_payment = db.Column(db.Float, default=0)
    last_principal_paid = db.Column(db.Float, default=0)
    last_payment_date = db.Column(db.DateTime)
    remaining_principal = db.Column(db.Float, default=0)
    paid_principal = db.Column(db.Float, default=0)
    paid_interest = db.Column(db.Float, default=0)
    paid_months = db.Column(db.Integer, default=0)
    loan_type = db.Column(db.String(20), default='kpr')
    note = db.Column(db.String(255), default='')