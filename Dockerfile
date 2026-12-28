FROM node:24.22.1-bookworm-slim AS frontend
WORKDIR /build
COPY package*.json ./
RUN npm ci
COPY index.html tsconfig.json vite.config.ts ./
COPY src ./src
COPY public ./public
COPY scripts ./scripts
RUN npm run build

FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app/backend
COPY backend/requirements.lock.txt ./
RUN pip install --no-cache-dir -r requirements.lock.txt && useradd --create-home app
COPY backend/app ./app
COPY backend/migrations ./migrations
COPY backend/alembic.ini backend/bootstrap.py backend/prepare_restored_database.py backend/serve.py ./
COPY --from=frontend /build/dist /app/dist
USER app
EXPOSE 8000
CMD ["python", "serve.py"]
