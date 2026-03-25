#!/bin/bash
echo "----------------------------------------"
echo "Stopping Docker Compose services..."
echo "----------------------------------------"

set -e

docker-compose down

echo "----------------------------------------"
echo "Services stopped successfully."
echo "----------------------------------------"