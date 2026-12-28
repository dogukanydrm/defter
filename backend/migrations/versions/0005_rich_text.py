"""Optional validated rich document plus a legacy-client capability fence."""
from alembic import op
import sqlalchemy as sa
revision='0005_rich_text'
down_revision='0004_folders'
branch_labels=None
depends_on=None

def upgrade():
    op.add_column('notes',sa.Column('rich_text',sa.JSON(none_as_null=True),nullable=True))
    op.add_column('accounts',sa.Column('rich_text_enabled',sa.Boolean(),nullable=False,server_default=sa.false()))

def downgrade():
    op.drop_column('accounts','rich_text_enabled')
    op.drop_column('notes','rich_text')
