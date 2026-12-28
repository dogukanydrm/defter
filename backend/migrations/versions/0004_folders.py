"""Folder entities share the durable mutation/history/cursor stream."""
from alembic import op
import sqlalchemy as sa
revision='0004_folders'
down_revision='0003_auth_clock'
branch_labels=None
depends_on=None

def upgrade():
    op.add_column('notes',sa.Column('kind',sa.String(10),nullable=False,server_default='note'))
    op.add_column('notes',sa.Column('folder_id',sa.Uuid(),nullable=True))

def downgrade():
    op.drop_column('notes','folder_id')
    op.drop_column('notes','kind')
