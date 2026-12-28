"""Scheduled task capability and durable, session-bound Web Push delivery."""
from alembic import op
import sqlalchemy as sa
revision='0013_reminders'
down_revision='0012_lists'
branch_labels=None
depends_on=None

def upgrade():
    op.add_column('accounts',sa.Column('schedules_enabled',sa.Boolean(),nullable=False,server_default=sa.false()))
    op.create_table('push_subscriptions',sa.Column('id',sa.String(64),primary_key=True),sa.Column('owner_id',sa.Uuid(),sa.ForeignKey('accounts.id'),nullable=False),sa.Column('session_hash',sa.String(64),nullable=False),sa.Column('endpoint',sa.Text(),nullable=False),sa.Column('keys',sa.JSON(),nullable=False))
    op.create_index('ix_push_subscriptions_owner_id','push_subscriptions',['owner_id'])
    op.create_index('ix_push_subscriptions_session_hash','push_subscriptions',['session_hash'])
    op.create_table('reminder_deliveries',sa.Column('id',sa.String(64),primary_key=True),sa.Column('owner_id',sa.Uuid(),sa.ForeignKey('accounts.id'),nullable=False),sa.Column('sent_at',sa.BigInteger()),sa.Column('attempts',sa.Integer(),nullable=False),sa.Column('retry_at',sa.BigInteger(),nullable=False))
    op.create_index('ix_reminder_deliveries_owner_id','reminder_deliveries',['owner_id'])

def downgrade():
    op.drop_table('reminder_deliveries');op.drop_table('push_subscriptions');op.drop_column('accounts','schedules_enabled')
