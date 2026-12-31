# Etapa de Compilación
FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
# Embudo web: "true" lo prende (también hace falta EMBUDO_WEB_HABILITADO en turnos).
ARG VITE_EMBUDO_WEB=false
ENV VITE_EMBUDO_WEB=$VITE_EMBUDO_WEB
RUN npm run build

# Servidor Web Nginx para servir estáticos
FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
