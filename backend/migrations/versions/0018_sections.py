"""Protect explicit heading section boundaries from older clients."""
from alembic import op
import sqlalchemy as sa
revision='0018_sections'
down_revision='0017_office'
branch_labels=None
depends_on=None

def upgrade():
    op.add_column('accounts',sa.Column('sections_enabled',sa.Boolean(),nullable=False,server_default=sa.false()))

def downgrade():
    op.drop_column('accounts','sections_enabled')
