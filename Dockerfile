FROM node:24-alpine

RUN apk add --no-cache tesseract-ocr tesseract-ocr-data-eng tesseract-ocr-data-tha

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

COPY src ./src

EXPOSE 3000

CMD ["node", "src/server.js"]
