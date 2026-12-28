"""Protect nested folders and note links from older clients."""
from alembic import op
import sqlalchemy as sa
revision='0008_organization'
down_revision='0007_tasks'
branch_labels=None
depends_on=None

def upgrade():
    op.add_column('accounts',sa.Column('organization_enabled',sa.Boolean(),nullable=False,server_default=sa.false()))

def downgrade():
    op.drop_column('accounts','organization_enabled')
