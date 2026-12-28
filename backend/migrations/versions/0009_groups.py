"""Protect folder groups from older clients."""
from alembic import op
import sqlalchemy as sa
revision='0009_groups'
down_revision='0008_organization'
branch_labels=None
depends_on=None

def upgrade():
    op.add_column('accounts',sa.Column('groups_enabled',sa.Boolean(),nullable=False,server_default=sa.false()))

def downgrade():
    op.drop_column('accounts','groups_enabled')
