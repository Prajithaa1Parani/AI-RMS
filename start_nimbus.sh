#!/usr/bin/env bash
# Start (or restart) AI-RMS on ByteXL Nimbus. Safe to run every time the workspace is opened:
#   bash /home/workspace/AI-RMS/start_nimbus.sh
# It reinstalls Python if the workspace lost it (no admin rights needed), installs the
# packages, builds the frontend if needed and starts the app on port 5000.
set -e
cd "$(dirname "$0")"
VENV=/home/workspace/.venv

if ! "$VENV/bin/python3" --version >/dev/null 2>&1; then
  echo "== Installing Python 3.12 in the user folder"
  export PATH="$HOME/.local/bin:$PATH"
  command -v uv >/dev/null 2>&1 || curl -LsSf https://astral.sh/uv/install.sh | sh
  export PATH="$HOME/.local/bin:$PATH"
  uv python install 3.12
  rm -rf "$VENV"
  uv venv --seed --python 3.12 "$VENV"
fi
source "$VENV/bin/activate"

if [ ! -f backend/.env ]; then
  echo "backend/.env is missing - create it with your API keys first."
  exit 1
fi

echo "== Checking Python packages"
python3 -m pip install -q -r backend/requirements.txt

if [ ! -f frontend/dist/index.html ]; then
  echo "== Building the frontend"
  (cd frontend && npm install && npm run build)
fi

echo "== Starting AI-RMS on port ${PORT:-5000} (keep this terminal open)"
cd backend
exec python3 -m gunicorn --bind "0.0.0.0:${PORT:-5000}" --workers 1 --threads 8 --timeout 180 app:app
