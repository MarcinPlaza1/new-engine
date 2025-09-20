FROM node:20-alpine
WORKDIR /app
COPY package.json ./
COPY apps/runtime/package.json ./apps/runtime/
COPY packages ./packages
RUN npm install --workspace=@ugc/runtime || true
COPY . .
CMD ["npm", "run", "dev", "--workspace=@ugc/runtime", "--", "--host", "0.0.0.0"]
