# syntax=docker/dockerfile:1.6

FROM node:20-alpine
WORKDIR /app

# Install only the API workspace deps using lockfile for speed and reproducibility
COPY package.json package-lock.json ./
COPY apps/api/package.json ./apps/api/package.json
COPY tsconfig.base.json ./tsconfig.base.json

RUN --mount=type=cache,target=/root/.npm npm ci --workspace=@ugc/api --include-workspace-root=false

# Copy source after deps to leverage cache effectively
COPY apps/api ./apps/api

EXPOSE 4000
CMD ["npm", "run", "start:dev", "--workspace=@ugc/api"]
