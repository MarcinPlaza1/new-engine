FROM node:20-alpine
WORKDIR /app
COPY package.json ./
COPY apps/api/package.json ./apps/api/
COPY packages ./packages
RUN npm install --workspace=@ugc/api || true
COPY . .
CMD ["npm", "run", "start:dev", "--workspace=@ugc/api"]
