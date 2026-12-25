FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production DATA_DIR=/app/data BACKUP_DIR=/app/backups
COPY package*.json .npmrc ./
RUN npm ci --omit=dev
COPY src ./src
COPY public ./public
COPY scripts ./scripts
RUN mkdir -p data backups && chown -R node:node data backups
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=4s CMD node -e "fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node","src/server.js"]
