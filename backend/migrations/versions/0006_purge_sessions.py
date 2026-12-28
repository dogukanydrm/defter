"""Permanent erasure markers and revocable session metadata."""
from uuid import uuid4
from alembic import op
import sqlalchemy as sa
revision='0006_purge_sessions'
down_revision='0005_rich_text'
branch_labels=None
depends_on=None

def upgrade():
    op.add_column('notes',sa.Column('purged_at',sa.BigInteger(),nullable=True))
    op.add_column('auth_sessions',sa.Column('public_id',sa.Uuid(),nullable=True))
    if op.get_bind().dialect.name=='postgresql':
        op.execute('UPDATE auth_sessions SET public_id=gen_random_uuid()')
    else:
        for row in op.get_bind().execute(sa.text('SELECT token_hash FROM auth_sessions')):
            op.get_bind().execute(sa.text('UPDATE auth_sessions SET public_id=:id WHERE token_hash=:token'),{'id':uuid4().hex,'token':row[0]})
    # Existing sessions stay valid; their creation/device metadata is unknown.
    for name,kind in [('created_at',sa.BigInteger()),('last_seen_at',sa.BigInteger()),('user_agent',sa.String(300)),('ip_address',sa.String(64))]:
        op.add_column('auth_sessions',sa.Column(name,kind,nullable=True))
    op.create_index('ix_auth_sessions_public_id','auth_sessions',['public_id'],unique=True)

def downgrade():
    op.drop_index('ix_auth_sessions_public_id',table_name='auth_sessions')
    for name in ['public_id','created_at','last_seen_at','user_agent','ip_address']:op.drop_column('auth_sessions',name)
    op.drop_column('notes','purged_at')
