#!/bin/sh

#This script was generated using ChatGPT with the prompt "Generate me an entrypoint script for my porject that prints when each stage is done"

echo "⏳ Waiting for database to be ready..."

# simple wait loop
until nc -z db 5432; do
  sleep 1
done

echo "✅ Database is ready"

echo "📦 Running Prisma migrations..."
npx prisma migrate deploy

echo "🌱 Seeding database..."
npx prisma db seed

echo "🚀 Starting app..."
npm start