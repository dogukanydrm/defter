"""Protect snoozed reminders from older clients."""
from alembic import op
import sqlalchemy as sa
revision='0016_snoozes'
down_revision='0015_repeats'
branch_labels=None
depends_on=None
def upgrade():
    op.add_column('accounts',sa.Column('snoozes_enabled',sa.Boolean(),nullable=False,server_default=sa.false()))
def downgrade():
    op.drop_column('accounts','snoozes_enabled')
