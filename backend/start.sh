#!/bin/bash
cd "$(dirname "$0")"
source venv/bin/activate

# Resolve SSL certificate verification errors on macOS Python
export SSL_CERT_FILE=$(python -c "import certifi; print(certifi.where())" 2>/dev/null)
echo "SSL_CERT_FILE is set to: $SSL_CERT_FILE"

while true; do
  PID=$(lsof -ti :8000)
  if [ -n "$PID" ]; then
    kill -15 $PID 2>/dev/null   # ask nicely first (SIGTERM)
    sleep 5
    kill -9 $PID 2>/dev/null    # force kill if still alive
  fi
  echo "$(date): Starting backend..."
  # Use one worker per instance so in-memory metadata cache is shared consistently.
  uvicorn main:app --host localhost --port 8000 --workers 1
  echo "$(date): Backend crashed, restarting in 3s..."
  sleep 3
done
