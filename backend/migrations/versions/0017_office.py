"""Office attachment MIME types and disposable PDF preview cache."""
from alembic import op
import sqlalchemy as sa
revision='0017_office'
down_revision='0016_snoozes'
branch_labels=None
depends_on=None
def upgrade():
    with op.batch_alter_table('attachments') as batch:
        batch.alter_column('mime',existing_type=sa.String(40),type_=sa.String(128))
        batch.add_column(sa.Column('preview_data',sa.LargeBinary(),nullable=True))
def downgrade():
    with op.batch_alter_table('attachments') as batch:
        batch.drop_column('preview_data')
    # Keep the wider MIME column: narrowing could truncate stored Office types.
