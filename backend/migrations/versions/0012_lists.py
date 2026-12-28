"""Protect list documents from older clients."""
from alembic import op
import sqlalchemy as sa
revision='0012_lists'
down_revision='0011_attachments'
branch_labels=None
depends_on=None

def upgrade():
    op.add_column('accounts',sa.Column('lists_enabled',sa.Boolean(),nullable=False,server_default=sa.false()))

def downgrade():
    op.drop_column('accounts','lists_enabled')
