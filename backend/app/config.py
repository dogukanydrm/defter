from functools import lru_cache
import json
import os
from urllib.parse import urlparse
from uuid import UUID
from pydantic import SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

def configure_render_environment():
    """Apply Render origin defaults to both the web process and shell/admin commands."""
    if os.environ.get('DEFTER_ENVIRONMENT') != 'production':
        return
    origin = os.environ.get('DEFTER_APP_ORIGIN') or os.environ.get('RENDER_EXTERNAL_URL')
    if origin:
        os.environ.setdefault('DEFTER_APP_ORIGIN', origin)
        os.environ.setdefault('DEFTER_CORS_ORIGINS', json.dumps([origin]))
        os.environ.setdefault('DEFTER_ALLOWED_HOSTS', json.dumps([urlparse(origin).hostname, '127.0.0.1', 'localhost']))

configure_render_environment()

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file='.env', env_prefix='DEFTER_', extra='ignore')
    database_url: str = 'postgresql+psycopg://defter:defter@127.0.0.1:5432/defter'
    api_token: SecretStr | None = None
    owner_id: UUID | None = None
    cors_origins: list[str] = ['http://127.0.0.1:5173']
    environment: str = 'development'
    app_origin: str = 'http://127.0.0.1:5173'
    allowed_hosts: list[str] = ['127.0.0.1','localhost','testserver']
    allow_legacy_token: bool = False
    vapid_private_key: SecretStr | None = None
    vapid_public_key: str = ''
    session_days: int = 7
    static_dir: str = '../dist'

    @model_validator(mode='after')
    def production(self):
        if self.environment == 'production':
            if not self.database_url.startswith(('postgresql://','postgresql+psycopg://')):
                raise ValueError('Production requires PostgreSQL')
            if not self.app_origin.startswith('https://') or '*' in self.allowed_hosts or self.allow_legacy_token:
                raise ValueError('Production requires HTTPS, explicit hosts, and session authentication')
            if self.cors_origins != [self.app_origin]:
                raise ValueError('Production CORS must match app_origin exactly')
        return self

@lru_cache
def get_settings():
    return Settings()
