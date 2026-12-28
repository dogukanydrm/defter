"""Render shell commands must receive the same production defaults as serve.py."""
import os
import subprocess
import sys


def render_shell(database='postgresql://test:test@localhost/test', **overrides):
    env = {k: v for k, v in os.environ.items() if not k.startswith(('DEFTER_', 'RENDER_'))}
    env.update(DEFTER_ENVIRONMENT='production', DEFTER_DATABASE_URL=database,
               RENDER_EXTERNAL_URL='https://defter-test.onrender.com', **overrides)
    return subprocess.run([sys.executable, '-c',
        'from app.config import Settings; s=Settings(_env_file=None); '
        'assert s.cors_origins == [s.app_origin]; '
        'assert s.app_origin.startswith("https://"); '
        'assert "*" not in s.allowed_hosts; print(s.app_origin)'],
        env=env, capture_output=True, text=True)


def test_render_shell_loads_origin_without_web_startup():
    result = render_shell()
    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == 'https://defter-test.onrender.com'


def test_explicit_production_domain_takes_precedence():
    result = render_shell(DEFTER_APP_ORIGIN='https://notes.example.com')
    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == 'https://notes.example.com'


def test_production_rejects_sqlite_before_connecting():
    result = render_shell(database='sqlite:///./must-not-create.db')
    assert result.returncode != 0
    assert 'Production requires PostgreSQL' in result.stderr
