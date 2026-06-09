FROM ghcr.io/puppeteer/puppeteer:21

WORKDIR /app

COPY package.json ./
RUN npm install

COPY controller.js ./

EXPOSE 3001

CMD ["node", "controller.js"]