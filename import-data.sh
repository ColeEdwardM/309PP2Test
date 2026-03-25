#!/bin/bash
set -e

echo "----------------------------------------"
echo "Importing data into SportsDeck..."
echo "----------------------------------------"

# Make sure docker-compose is installed
if ! command -v docker-compose &> /dev/null; then
    echo "docker-compose not found. Please install Docker Compose first."
    exit 1
fi

# Start only the app and db services (in case not running)
docker-compose up -d --build db app

# Wait for the app container to be healthy / database ready
echo "Waiting for the backend to be ready..."
sleep 10

# Run the seed script inside the app container
echo "Running seed script (database + Redis)..."
docker-compose exec app npx tsx prisma/seed.ts

echo "----------------------------------------"
echo "Data import completed successfully."
echo "Database is prepopulated and Redis cache is warmed."
echo "----------------------------------------"