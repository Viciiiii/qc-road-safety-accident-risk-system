"""
Serving the built frontend from the API, for production.

In development the frontend runs on its own (npm run dev, port 5173). For production, build it
once (npm run build, which writes frontend/dist) and the API serves those files itself, so the
whole app runs as one program on one address: the pages at /, the API at /api/... Because the
pages and the API share one address, the sign-in cookie works without any CORS setup.

  FRONTEND_DIST   folder with the built frontend (default: frontend/dist next to backend/).
                  Set it to "off" to never serve the frontend from the API.

If the folder has no index.html, nothing is served and the API runs on its own, as in development.
"""
import os
from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

DEFAULT_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"

# Built files under assets/ have a content hash in their name, so browsers may keep them for a year.
# index.html must always be checked again, so a new build is picked up straight away.
LONG_CACHE = {"Cache-Control": "public, max-age=31536000, immutable"}
NO_CACHE = {"Cache-Control": "no-cache"}


def frontend_dist():
    """The folder to serve, or None when the frontend isn't built (or serving is switched off)."""
    setting = os.getenv("FRONTEND_DIST", "").strip()
    if setting.lower() in ("off", "false", "0", "none"):
        return None
    folder = Path(setting).expanduser() if setting else DEFAULT_DIST
    return folder.resolve() if (folder / "index.html").is_file() else None


def frontend_router(dist: Path) -> APIRouter:
    """Serves the files in dist; any other page address gets index.html, so React Router can show
    the right page when someone opens or refreshes e.g. /analytics. Unknown /api/... addresses
    still answer 404 as JSON, never the page."""
    dist = dist.resolve()
    index = dist / "index.html"
    router = APIRouter(include_in_schema=False)

    @router.get("/{path:path}")
    def serve(path: str):
        if path == "api" or path.startswith("api/"):
            raise HTTPException(404, "Not Found")
        if path:
            target = (dist / path).resolve()
            # Only files inside dist: "../" tricks fall through to index.html instead.
            if target.is_relative_to(dist) and target.is_file():
                headers = LONG_CACHE if (dist / "assets") in target.parents else NO_CACHE
                return FileResponse(target, headers=headers)
        return FileResponse(index, headers=NO_CACHE)

    return router
