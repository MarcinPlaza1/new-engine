# syntax=docker/dockerfile:1.6

FROM node:20-alpine
WORKDIR /app

# Copy lockfiles and only the workspace manifests first for better cache reuse
COPY package.json package-lock.json ./
COPY tsconfig.base.json ./tsconfig.base.json
COPY apps/runtime/package.json ./apps/runtime/package.json
COPY packages/engine/package.json ./packages/engine/package.json
COPY packages/types/package.json ./packages/types/package.json
COPY packages/voxels/package.json ./packages/voxels/package.json

# Install only required workspaces with cache mount
RUN --mount=type=cache,target=/root/.npm npm ci \
  --workspace=@ugc/runtime \
  --workspace=@ugc/engine \
  --workspace=@ugc/voxels \
  --workspace=@ugc/types \
  --include-workspace-root=false

# Copy sources after deps to leverage cache
COPY apps/runtime ./apps/runtime
COPY packages/engine ./packages/engine
COPY packages/types ./packages/types
COPY packages/voxels ./packages/voxels
COPY packages/wasm/pkg ./packages/wasm/pkg

EXPOSE 5183
CMD ["npm", "run", "dev", "--workspace=@ugc/runtime", "--", "--host", "0.0.0.0"]
