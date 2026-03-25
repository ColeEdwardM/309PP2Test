# Use Node base image
FROM node:20.19.1

# Set working directory
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm install

# Copy everything
COPY . .

# Generate Prisma client for Linux
RUN npx prisma generate

# Build Next.js app
RUN npm run build

# Expose port
EXPOSE 3000

RUN apt-get update && apt-get install -y netcat-openbsd

# Start app in production
COPY entrypoint.sh .
CMD ["sh", "entrypoint.sh"]