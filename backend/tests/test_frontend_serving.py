"""Production mode: the API serving the built frontend (app/frontend.py), on a small fake build."""
from fastapi import APIRouter, FastAPI
from fastapi.testclient import TestClient

from app.frontend import frontend_dist, frontend_router


def fake_build(tmp_path):
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text("<!doctype html><title>QC</title><div id=root></div>")
    (dist / "assets" / "index-abc123.js").write_text("console.log('app')")
    (dist / "favicon.svg").write_text("<svg/>")
    (tmp_path / "secret.txt").write_text("outside dist")
    return dist


def test_serves_the_built_frontend(tmp_path, check):
    dist = fake_build(tmp_path)
    app = FastAPI()
    api = APIRouter(prefix="/api")

    @api.get("/ping")
    def ping():
        return {"pong": True}

    app.include_router(api)
    app.include_router(frontend_router(dist))  # last, as in app/main.py
    c = TestClient(app)

    r = c.get("/")
    check(r.status_code == 200 and "<div id=root>" in r.text, "/ serves index.html")
    check(r.headers.get("cache-control") == "no-cache", "index.html is always re-checked (a new build shows up at once)")
    r = c.get("/analytics")
    check(r.status_code == 200 and "<div id=root>" in r.text, "a page address like /analytics also gets index.html (refresh works)")
    r = c.get("/assets/index-abc123.js")
    check(r.status_code == 200 and "console.log" in r.text and "immutable" in r.headers.get("cache-control", ""),
          "built assets are served and cached long (their names change with each build)")
    check(c.get("/favicon.svg").text == "<svg/>", "other files in dist are served")
    check(c.get("/api/ping").json() == {"pong": True}, "API routes still answer")
    r = c.get("/api/nothing-here")
    check(r.status_code == 404 and r.headers["content-type"].startswith("application/json"),
          "an unknown /api address is a JSON 404, not the page")
    r = c.get("/..%2Fsecret.txt")
    check("outside dist" not in r.text, "files outside dist can't be reached")


def test_which_folder(tmp_path, monkeypatch, check):
    dist = fake_build(tmp_path)
    monkeypatch.setenv("FRONTEND_DIST", str(dist))
    check(frontend_dist() == dist.resolve(), "FRONTEND_DIST picks the folder")
    monkeypatch.setenv("FRONTEND_DIST", str(tmp_path / "missing"))
    check(frontend_dist() is None, "no index.html there -> nothing served, the API runs alone")
    monkeypatch.setenv("FRONTEND_DIST", "off")
    check(frontend_dist() is None, "FRONTEND_DIST=off switches it off")
