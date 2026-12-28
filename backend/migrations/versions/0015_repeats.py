"""Fence older clients after recurring tasks are used."""
from alembic import op
import sqlalchemy as sa
revision='0015_repeats'
down_revision='0014_inline_attachments'
branch_labels=None
depends_on=None
def upgrade():
    op.add_column('accounts',sa.Column('repeats_enabled',sa.Boolean(),nullable=False,server_default=sa.false()))
def downgrade():
    op.drop_column('accounts','repeats_enabled')
