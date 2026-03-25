#!/bin/bash

echo "----------------------------------------"
echo "Starting project setup..."
echo "----------------------------------------"

set -e

if ! command -v node &> /dev/null
then
    echo "Node.js is not installed. Please install Node before running this script."
    exit 1
fi

echo "Node version:"
node -v

echo "NPM version:"
npm -v

echo "Installing npm dependencies..."
npm install

if [ ! -f .env ]; then
    if [ -f .env.example ]; then
        echo ".env file not found. Copying from .env.example..."
        cp .env.example .env
    else
        echo "Error: .env file not found and no .env.example available."
        exit 1
    fi
fi

echo "Generating Prisma client..."
npx prisma generate

echo "Running database migrations..."
npx prisma migrate deploy

if grep -q "\"seed\"" package.json; then
    echo "Seeding database..."
    npx prisma db seed
else
    echo "No seed script found in package.json. Skipping seed step."
fi

#TODO: Fetch external sports API data

echo "----------------------------------------"
echo "Startup completed successfully."
echo "You may now run ./run.sh"
echo "----------------------------------------"