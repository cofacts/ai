# --- builder ---
FROM node:22-alpine AS builder
RUN corepack enable pnpm
WORKDIR /app

# Install deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

# Copy source and build
COPY . .
# Storybook goes into public/ before the app build: Nitro bakes its static-asset
# manifest at build time, so files added to .output/public afterwards 404.
# Served at /storybook/; .storybook/main.ts sends /storybook there.
RUN pnpm run build-storybook --output-dir public/storybook
# node-cluster: the server is worker.mjs, which can share its port with other processes.
RUN NITRO_PRESET=node-cluster pnpm run build

# --- runtime ---
FROM node:22-alpine
WORKDIR /app
# TanStack Start / Nitro outputs a self-contained server in .output/
COPY --from=builder /app/.output ./.output
COPY scripts/serve.mjs ./scripts/serve.mjs
EXPOSE 3000
ENV PORT=3000
# NITRO_CLUSTER_WORKERS=n runs n processes; one by default.
CMD ["node", "scripts/serve.mjs"]
