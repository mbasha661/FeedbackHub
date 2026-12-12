# syntax=docker/dockerfile:1
# FeedbackHub - frontend (Vite SPA) image served by nginx as a non-root user.

# ---------- Stage 1: build ----------
FROM node:24-alpine AS build

WORKDIR /app

# Vite inlines VITE_* variables at build time, so they must be build args
ARG VITE_API_URL=http://localhost:8000
ARG VITE_PUBLIC_BASE_URL=http://localhost:3000
ENV VITE_API_URL=$VITE_API_URL \
    VITE_PUBLIC_BASE_URL=$VITE_PUBLIC_BASE_URL

# A lockfile is required: reproducible installs only (fails if package-lock.json is missing)
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# ---------- Stage 2: serve ----------
FROM nginx:1.30-alpine AS runtime

# Origin of the API, used in the Content-Security-Policy connect-src (rendered at start-up)
ENV API_ORIGIN=http://localhost:8000

# Run nginx as the unprivileged "nginx" user: drop the `user` directive, move the pid file to
# /tmp, and let the user write the rendered config (templates -> conf.d) and cache dirs.
RUN sed -i -e '/^user /d' -e 's#^pid .*#pid /tmp/nginx.pid;#' /etc/nginx/nginx.conf \
 && rm -f /etc/nginx/conf.d/default.conf \
 && mkdir -p /etc/nginx/templates \
 && chown -R nginx:nginx /var/cache/nginx /usr/share/nginx/html /etc/nginx/conf.d

COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build --chown=nginx:nginx /app/dist /usr/share/nginx/html

USER nginx

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
