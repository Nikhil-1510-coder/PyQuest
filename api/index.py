"""
PyQuest — Vercel Serverless API Handler
Converts Flask app to work with Vercel's serverless Python functions
"""

import os
import sys
import json
import traceback
from io import StringIO
from contextlib import redirect_stdout

# Add backend directory to path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'backend'))

# Import Flask app
from server import app

# Vercel serverless handler
def handler(request):
    """ASGI-compatible handler for Vercel"""
    return app(request)
