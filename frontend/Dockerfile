FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Read at build time: it decides where /api is sent.
ARG BACKEND_URL=http://api:4000
ENV BACKEND_URL=$BACKEND_URL NEXT_TELEMETRY_DISABLED=1
RUN npm run build && chown -R node:node /app/.next
USER node
EXPOSE 3000
CMD ["npx", "next", "start", "-p", "3000"]
