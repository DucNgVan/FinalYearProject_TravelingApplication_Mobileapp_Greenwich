FROM node:20-alpine

WORKDIR /usr/src/app

# Install production dependencies deterministically
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy application source, public assets, and migrations
COPY src ./src
COPY public ./public
COPY migrations ./migrations
COPY knexfile.js ./

ENV NODE_ENV=production
ENV PORT=5001

# Run as non-root node user for container security
USER node

EXPOSE 5001

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:5001/health || exit 1

CMD ["node", "src/server.js"]
