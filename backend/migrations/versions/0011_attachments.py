"""Bounded file storage in the same transactional backup as notes."""
from alembic import op
import sqlalchemy as sa
revision='0011_attachments'
down_revision='0010_tables'
branch_labels=None
depends_on=None

def upgrade():
    op.add_column('accounts',sa.Column('attachment_cursor',sa.BigInteger(),nullable=False,server_default='0'))
    op.create_table('attachments',
        sa.Column('owner_id',sa.Uuid(),sa.ForeignKey('accounts.id'),primary_key=True),
        sa.Column('id',sa.Uuid(),primary_key=True),sa.Column('note_id',sa.Uuid(),nullable=False),
        sa.Column('name',sa.String(180),nullable=False),sa.Column('mime',sa.String(40),nullable=False),
        sa.Column('size',sa.Integer(),nullable=False),sa.Column('sha256',sa.String(64),nullable=False),
        sa.Column('data',sa.LargeBinary(),nullable=True),sa.Column('deleted_at',sa.BigInteger(),nullable=True),
        sa.Column('cursor',sa.BigInteger(),nullable=False))
    op.create_index('ix_attachments_note_id','attachments',['note_id'])
    op.create_index('ix_attachments_cursor','attachments',['cursor'])

def downgrade():
    op.drop_table('attachments')
    op.drop_column('accounts','attachment_cursor')
