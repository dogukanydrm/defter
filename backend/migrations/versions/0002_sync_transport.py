"""LWW metadata, persistent server identity, and lossless mutation receipts."""
from uuid import uuid4
from alembic import op
import sqlalchemy as sa
revision = '0002_sync_transport'
down_revision = '0001_sync_schema'
branch_labels = None
depends_on = None

def upgrade():
    op.add_column('notes', sa.Column('winning_mutation', sa.Uuid(), nullable=False, server_default='00000000000000000000000000000000'))
    op.add_column('notes', sa.Column('server_updated_at', sa.BigInteger(), nullable=False, server_default='0'))
    op.add_column('notes', sa.Column('cursor', sa.BigInteger(), nullable=False, server_default='0'))
    op.add_column('notes', sa.Column('delete_version', sa.Integer(), nullable=False, server_default='0'))
    op.execute('UPDATE notes SET delete_version = version WHERE deleted_at IS NOT NULL')
    op.execute('UPDATE notes SET cursor = COALESCE((SELECT MAX(cursor) FROM note_changes WHERE note_changes.owner_id = notes.owner_id AND note_changes.note_id = notes.id), 0)')
    op.add_column('mutation_receipts', sa.Column('request', sa.JSON(), nullable=False, server_default='{}'))
    identity = op.create_table('sync_identity', sa.Column('id', sa.Integer(), primary_key=True), sa.Column('server_id', sa.Uuid(), nullable=False))
    op.bulk_insert(identity, [{'id':1, 'server_id':uuid4()}])

def downgrade():
    op.drop_table('sync_identity')
    op.drop_column('mutation_receipts', 'request')
    for column in ['delete_version','cursor','server_updated_at','winning_mutation']:
        op.drop_column('notes', column)
