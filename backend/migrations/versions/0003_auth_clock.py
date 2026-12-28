"""Persistent sessions and Lamport order; no content or identity is discarded."""
from alembic import op
import sqlalchemy as sa
revision='0003_auth_clock'
down_revision='0002_sync_transport'
branch_labels=None
depends_on=None

def upgrade():
    op.add_column('notes',sa.Column('logical_time',sa.BigInteger(),nullable=False,server_default='0'))
    op.execute('UPDATE notes SET logical_time = version')
    op.create_table('users',sa.Column('id',sa.Uuid(),sa.ForeignKey('accounts.id'),primary_key=True),sa.Column('username',sa.String(254),nullable=False,unique=True),sa.Column('password_hash',sa.Text(),nullable=False))
    op.create_table('auth_sessions',sa.Column('token_hash',sa.String(64),primary_key=True),sa.Column('user_id',sa.Uuid(),sa.ForeignKey('users.id'),nullable=False),sa.Column('expires_at',sa.BigInteger(),nullable=False))
    op.create_index('ix_auth_sessions_user_id','auth_sessions',['user_id'])
    op.create_index('ix_auth_sessions_expires_at','auth_sessions',['expires_at'])
    op.create_table('login_attempts',sa.Column('key',sa.String(64),primary_key=True),sa.Column('window_start',sa.BigInteger(),nullable=False),sa.Column('count',sa.Integer(),nullable=False))

def downgrade():
    op.drop_table('login_attempts');op.drop_table('auth_sessions');op.drop_table('users');op.drop_column('notes','logical_time')
