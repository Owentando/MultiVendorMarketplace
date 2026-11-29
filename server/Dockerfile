FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY . .
ENV NODE_ENV=production
EXPOSE 5000
# Apply the schema, then start the API (workers run inside it unless RUN_WORKERS=false)
CMD ["sh", "-c", "node db/migrate.js && node server.js"]
