FROM node:24-alpine

WORKDIR /app

COPY package.json ./
COPY server/package*.json ./server/
COPY client/package*.json ./client/

RUN npm --prefix server install --omit=dev && npm --prefix client install

COPY client ./client
RUN npm --prefix client run build

COPY server ./server

ENV NODE_ENV=production
ENV PORT=4001

EXPOSE 4001

CMD ["node", "server/src/index.js"]
