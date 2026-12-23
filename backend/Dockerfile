# Build from the repository root: the API shares the contract types and calls the Python reader.
FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv git && rm -rf /var/lib/apt/lists/*
RUN python3 -m venv /opt/venv && /opt/venv/bin/pip install --no-cache-dir pdfplumber==0.11.11 python-docx==1.2.0 openpyxl==3.1.5
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci
COPY backend ./
COPY ml/kc_ml ../ml/kc_ml
COPY frontend/src/types ../frontend/src/types
COPY data/starter ../data/starter
COPY data/test ../data/test
ENV PYTHON_BIN=/opt/venv/bin/python ML_DIR=/app/ml STORAGE_DIR=/app/storage MODELS_DIR=/app/data/models
RUN mkdir -p /app/storage && chown -R node:node /app
USER node
CMD ["npm", "start"]
