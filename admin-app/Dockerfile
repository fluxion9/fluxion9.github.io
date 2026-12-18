FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json* ./
COPY scripts ./scripts
COPY client/package.json client/package-lock.json* ./client/
RUN SKIP_CLIENT_BUILD=1 npm install --omit=dev && npm --prefix client install --include=dev
COPY . .
RUN npm --prefix client run build && rm -rf client/node_modules
ENV NODE_ENV=production
EXPOSE 3000
CMD ["node", "server.js"]
