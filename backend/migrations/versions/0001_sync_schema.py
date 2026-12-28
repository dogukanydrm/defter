"""Initial sync storage. Independent of future ORM changes."""
from alembic import op
import sqlalchemy as sa
revision = '0001_sync_schema'
down_revision = None
branch_labels = None
depends_on = None

def upgrade():
    op.create_table('accounts', sa.Column('id', sa.Uuid(), primary_key=True), sa.Column('cursor', sa.BigInteger(), nullable=False))
    op.create_table('notes',
        sa.Column('owner_id', sa.Uuid(), sa.ForeignKey('accounts.id'), primary_key=True),
        sa.Column('id', sa.Uuid(), primary_key=True),
        sa.Column('title', sa.Text(), nullable=False), sa.Column('body', sa.Text(), nullable=False),
        sa.Column('tags', sa.JSON(), nullable=False), sa.Column('pinned', sa.Boolean(), nullable=False),
        sa.Column('inbox', sa.Boolean(), nullable=False), sa.Column('created_at', sa.BigInteger(), nullable=False),
        sa.Column('updated_at', sa.BigInteger(), nullable=False), sa.Column('deleted_at', sa.BigInteger()),
        sa.Column('version', sa.Integer(), nullable=False), sa.Column('updated_by', sa.Uuid(), nullable=False))
    op.create_table('note_changes',
        sa.Column('owner_id', sa.Uuid(), sa.ForeignKey('accounts.id'), primary_key=True),
        sa.Column('cursor', sa.BigInteger(), primary_key=True), sa.Column('note_id', sa.Uuid(), nullable=False),
        sa.Column('version', sa.Integer(), nullable=False), sa.Column('snapshot', sa.JSON(), nullable=False))
    op.create_index('ix_note_changes_note_id', 'note_changes', ['note_id'])
    op.create_table('mutation_receipts',
        sa.Column('owner_id', sa.Uuid(), sa.ForeignKey('accounts.id'), primary_key=True),
        sa.Column('mutation_id', sa.Uuid(), primary_key=True), sa.Column('request_hash', sa.String(64), nullable=False),
        sa.Column('response', sa.JSON(), nullable=False))

def downgrade():
    op.drop_table('mutation_receipts')
    op.drop_table('note_changes')
    op.drop_table('notes')
    op.drop_table('accounts')
