#!/usr/bin/env bash
# One-command deployment for ByteXL Nimbus (or any Linux server).
#   bash deploy.sh
# Before running, create backend/.env with the real keys (see backend/.env.example).
set -e
cd "$(dirname "$0")"

if [ ! -f backend/.env ]; then
  echo "backend/.env is missing. Copy backend/.env.example to backend/.env and add your API keys first."
  exit 1
fi

echo "== 1/3 Installing backend packages"
python3 -m pip install -r backend/requirements.txt

echo "== 2/3 Building the frontend"
cd frontend
npm install
npm run build
cd ..

echo "== 3/3 Starting the app on port ${PORT:-5050}"
cd backend
# gunicorn = production web server; Flask serves the built frontend and the /api routes together.
exec python3 -m gunicorn --bind "0.0.0.0:${PORT:-5050}" --workers 1 --threads 8 --timeout 180 app:app
