"""Preserve inline attachment blocks against old clients."""
from alembic import op
import sqlalchemy as sa
revision='0014_inline_attachments'
down_revision='0013_reminders'
branch_labels=None
depends_on=None
def upgrade():
    op.add_column('accounts',sa.Column('inline_attachments_enabled',sa.Boolean(),nullable=False,server_default=sa.false()))
def downgrade():
    op.drop_column('accounts','inline_attachments_enabled')
