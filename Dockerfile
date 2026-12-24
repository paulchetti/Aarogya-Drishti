FROM node:22-slim AS source

WORKDIR /app

# Install all deps to build the Vite frontend, then prune devDependencies
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN node scripts/evaluateResearch.mjs > src/data/researchAudit.json
FROM source AS checks
CMD ["sh", "-ec", "npm test -- --maxWorkers=2 --minWorkers=1 && node server/offlineScreening.check.js && node --test server/findingKnowledge.check.mjs server/supabasePersistence.check.mjs knowledge/check.mjs aarogya-drishti-ai/tests/clinical_ai.test.ts && node scripts/evaluateRetrieval.mjs && EVAL_SET=holdout node scripts/evaluateRetrieval.mjs && EVAL_SET=challenge node scripts/evaluateRetrieval.mjs"]

FROM source AS build
ARG VITE_SYNTHETIC_TRIAL=0
RUN npm run build && npm prune --omit=dev

FROM node:22-slim
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/server ./server
COPY --from=build /app/src ./src
COPY --from=build /app/shared ./shared
COPY --from=build /app/knowledge ./knowledge
COPY --from=build /app/aarogya-drishti-ai/oncology_dictionary.json ./aarogya-drishti-ai/
COPY --from=build /app/aarogya-drishti-ai/src ./aarogya-drishti-ai/src
COPY --from=build /app/dist ./dist

# Ensure runtime SQLite database and media upload directories exist
RUN mkdir -p /app/server/data /app/server/uploads /var/lib/aarogya && chown node:node /app/server/data /app/server/uploads /var/lib/aarogya
USER node

ENV NODE_ENV=production
ENV PORT=4000

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server/index.js"]

