"""Vercel entry point: exposes the Flask app (backend/app.py) as a Python serverless function.
Vercel serves the built React app (frontend/dist) as static files and rewrites /api/* here."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "backend"))

from app import app  # noqa: E402,F401
