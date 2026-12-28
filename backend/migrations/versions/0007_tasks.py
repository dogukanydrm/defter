"""Capability fence for task list documents."""
from alembic import op
import sqlalchemy as sa
revision='0007_tasks'
down_revision='0006_purge_sessions'
branch_labels=None
depends_on=None
def upgrade():
    op.add_column('accounts',sa.Column('tasks_enabled',sa.Boolean(),nullable=False,server_default=sa.false()))
def downgrade():
    op.drop_column('accounts','tasks_enabled')
