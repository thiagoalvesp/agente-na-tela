FROM node:24-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM nginx:1.29-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /src/dist/web /usr/share/nginx/html
COPY --from=build /src/dist/mfe /usr/share/nginx/html/mfe
HEALTHCHECK --interval=5s --timeout=3s CMD wget -qO- http://127.0.0.1/ > /dev/null || exit 1
