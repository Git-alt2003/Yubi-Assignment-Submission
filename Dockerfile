FROM node:22.14.0-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

COPY tsconfig.json ./
COPY src ./src
COPY tests ./tests
COPY samples ./samples
COPY Makefile ./

RUN mkdir -p artifacts

CMD ["sh", "-c", "npm run lint && npm test && npm run demo"]
