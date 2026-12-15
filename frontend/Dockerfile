# ---- Frontend SPA (React + Vite) servido por nginx ----

# 1) Build de produccion. VITE_API_URL se inyecta en build (Vite lo hornea en el bundle).
FROM node:20-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --ignore-scripts \
    && npm rebuild esbuild --ignore-scripts=false
COPY . .
ARG VITE_API_URL
ARG VITE_SEAT_API_URL
ENV VITE_API_URL=$VITE_API_URL
ENV VITE_SEAT_API_URL=$VITE_SEAT_API_URL
RUN npm run build

# 2) Servir los estaticos con nginx (config con fallback SPA)
FROM nginxinc/nginx-unprivileged:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
USER nginx
EXPOSE 8080
CMD ["nginx", "-g", "daemon off;"]
