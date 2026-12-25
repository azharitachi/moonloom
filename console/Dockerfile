# Image for the online eStore Operations Console (Cloudflare Containers, linux/amd64).
#
# Pushing the image to Cloudflare's registry times out on big layers ("timeout awaiting response headers"). So the image is
# kept as small as it can be and split into several layers: a layer that is already in the registry is not sent again, and a
# failed one is retried alone. Two things keep it small:
#   * only what the Console runs is installed (`npm ci --omit=dev`): wrangler and pg are real dependencies, the test and lint tools are not
#   * npm's download cache is cleaned in the same step it is made (it can be hundreds of MB)
FROM --platform=linux/amd64 node:22-bookworm-slim AS packages
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 CI=1
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
# the two biggest packages (the workerd program, and the image library) are set aside to become layers of their own
RUN mkdir /big && mv node_modules/@cloudflare/workerd-linux-64 /big/workerd && mv node_modules/@img /big/img
COPY web/package.json web/package-lock.json ./web/
RUN npm --prefix web ci --no-audit --no-fund && npm cache clean --force

FROM --platform=linux/amd64 node:22-bookworm-slim
ENV CI=1 NODE_ENV=development MOONLOOM_CLOUD=1
RUN apt-get update && apt-get install -y --no-install-recommends tar gzip ca-certificates git && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=packages /big/workerd ./node_modules/@cloudflare/workerd-linux-64
COPY --from=packages /big/img ./node_modules/@img
COPY --from=packages /app/node_modules ./node_modules
COPY --from=packages /app/web/node_modules ./web/node_modules
COPY . .
RUN npm --prefix web run build && npm --prefix web run build:console && rm -rf web/node_modules/.vite web/node_modules/.cache /root/.npm /tmp/*
EXPOSE 4780
CMD ["node", "scripts/cloud-boot.mjs", "--port=4780"]
