# One image for the whole app: the React build is served by Django.

FROM node:22-slim AS frontend
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
# An empty base URL makes the page call the API on its own address.
ENV VITE_API_BASE_URL=""
RUN npm run build

FROM python:3.14-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /app
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ ./
COPY --from=frontend /app/dist ./frontend_dist

# One process on purpose: the forecast cache and the shared forecast limit live in memory.
# Threads serve requests side by side and keep streamed weather responses open.
CMD ["sh", "-c", "gunicorn config.wsgi --bind 0.0.0.0:${PORT:-8000} --workers 1 --threads 16 --timeout 120"]
