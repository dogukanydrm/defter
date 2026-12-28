"""Protect table documents from older clients."""
from alembic import op
import sqlalchemy as sa
revision='0010_tables'
down_revision='0009_groups'
branch_labels=None
depends_on=None

def upgrade():
    op.add_column('accounts',sa.Column('tables_enabled',sa.Boolean(),nullable=False,server_default=sa.false()))

def downgrade():
    op.drop_column('accounts','tables_enabled')
