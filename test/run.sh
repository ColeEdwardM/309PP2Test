#!/usr/bin/env bash
set -euo pipefail

echo "----------------------------------------"
echo "Starting backend server..."
echo "----------------------------------------"

# Ensure dependencies exist
if [ ! -d "node_modules" ]; then
  echo "Dependencies not installed."
  echo "Please run ./startup.sh first."
  exit 1
fi

npm run dev