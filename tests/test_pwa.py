"""Installation resources must work through the shipped HTTP server after build."""

import struct
from html.parser import HTMLParser
from urllib.parse import urlparse

import pytest
from fastapi.testclient import TestClient

from server.main import DIST, app


class HeadLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = {}
        self.metadata = {}
        self.scripts = []

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == "link" and values.get("rel"):
            self.links[values["rel"]] = values.get("href", "")
        if tag == "meta" and values.get("name"):
            self.metadata[values["name"]] = values.get("content", "")
        if tag == "script" and values.get("src"):
            self.scripts.append(values["src"])


@pytest.fixture
def client():
    if not (DIST / "index.html").is_file():
        pytest.skip("Compile a interface com pnpm build antes de testar recursos PWA")
    # No lifespan/background jobs or external database is needed for static HTTP.
    browser = TestClient(app)
    yield browser
    browser.close()


def png_dimensions(response):
    assert response.status_code == 200
    assert response.headers["content-type"].split(";", 1)[0] == "image/png"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.content[:8] == b"\x89PNG\r\n\x1a\n"
    return struct.unpack(">II", response.content[16:24])


def test_android_manifest_and_declared_png_icons_are_served_correctly(client):
    response = client.get("/manifest.webmanifest")
    assert response.status_code == 200
    assert response.headers["content-type"].split(";", 1)[0] == "application/manifest+json"
    assert response.headers["cache-control"] == "no-cache"
    manifest = response.json()
    assert manifest["name"] == "Meu Personal Crono"
    assert manifest["display"] == "standalone"
    assert manifest["scope"] == "/"
    assert urlparse(manifest["start_url"]).path == "/"
    assert manifest["id"]
    declared = set()
    for icon in manifest["icons"]:
        if icon["type"] != "image/png":
            continue
        parsed = urlparse(icon["src"])
        assert not parsed.netloc and parsed.path.startswith("/")
        width, height = png_dimensions(client.get(icon["src"]))
        assert f"{width}x{height}" in icon["sizes"].split()
        declared.add((width, height))
    assert {(192, 192), (512, 512)} <= declared


def test_iphone_installation_head_and_touch_icon_are_served(client):
    response = client.get("/")
    assert response.status_code == 200
    parser = HeadLinks()
    parser.feed(response.text)
    assert parser.links["manifest"] == "/manifest.webmanifest"
    assert parser.metadata["apple-mobile-web-app-capable"] == "yes"
    assert png_dimensions(client.get(parser.links["apple-touch-icon"])) == (180, 180)


def test_service_worker_is_javascript_and_always_revalidated(client):
    response = client.get("/sw.js")
    assert response.status_code == 200
    assert response.headers["content-type"].split(";", 1)[0] in {
        "application/javascript",
        "text/javascript",
    }
    assert response.headers["cache-control"] == "no-cache"
    assert response.headers["service-worker-allowed"] == "/"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert "addEventListener" in response.text and "fetch" in response.text
    assert "<!doctype html>" not in response.text.lower()
    assert "__PWA_BUILD_ID__" not in response.text
    assert "__PWA_PRECACHE__" not in response.text
    parser = HeadLinks()
    parser.feed(client.get("/index.html").text)
    assert parser.scripts
    assert all(script in response.text for script in parser.scripts)


@pytest.mark.parametrize(
    "path",
    [
        "/icons/missing-icon.png",
        "/icons/missing-resource",
        "/fonts/missing.woff2",
        "/assets/missing-pwa-script.js",
        "/missing-worker.js",
        "/missing-manifest.webmanifest",
    ],
)
def test_missing_static_resources_return_404_instead_of_spa_html(client, path):
    response = client.get(path)
    assert response.status_code == 404
    assert "<!doctype html>" not in response.text.lower()


def test_installation_spa_route_and_private_api_cache_policy_remain_separate(client):
    response = client.get("/instalar")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/html")
    assert response.headers["cache-control"] == "no-cache"
    private = client.get("/api/auth/me")
    assert private.status_code == 401
    assert private.headers["cache-control"] == "no-store"
