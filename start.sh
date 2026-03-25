#!/bin/bash
echo "----------------------------------------"
echo "Starting Docker Compose services..."
echo "----------------------------------------"

set -e

docker-compose up -d --build

echo "----------------------------------------"
echo "Services started successfully."
echo "You can check logs with 'docker-compose logs -f'."
echo "----------------------------------------"