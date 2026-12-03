import json
import os
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def test_civilization_engine_files_and_schema():
    assert os.path.exists(os.path.join(ROOT, "server.js"))
    assert os.path.exists(os.path.join(ROOT, "engine", "simulation.js"))
    assert os.path.exists(os.path.join(ROOT, "public", "index.html"))
    with open(os.path.join(ROOT, "public", "index.html"), "r") as f:
        html = f.read()
    assert "ZOTH CIVILIZATION" in html
    assert "3cIfZg27PdKo2D64Ocfw40X" in html
    assert "GG2eQbVh8ut1BK6j1A2tz7pSySdLpD38BgyEhGcxdXoK" in html


def _spawn_guarded_server(port):
    import subprocess
    import time
    env = os.environ.copy()
    env["PORT"] = str(port)
    proc = subprocess.Popen(["node", os.path.join(ROOT, "server.js")],
                            cwd=ROOT, env=env,
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(60):
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/status", timeout=0.5) as r:
                if r.status == 200:
                    break
        except Exception:
            time.sleep(0.25)
    return proc


def _raw_request(port, method, path, headers, body=None):
    import http.client
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
    conn.putrequest(method, path, skip_host=True)
    for k, v in headers.items():
        conn.putheader(k, v)
    conn.endheaders(body)
    resp = conn.getresponse()
    data = resp.read()
    out = (resp.status, dict(resp.getheaders()), data)
    conn.close()
    return out


def test_live_civilization_api_status_and_reflections():
    proc = _spawn_guarded_server(19591)
    try:
        with urllib.request.urlopen("http://127.0.0.1:19591/api/status", timeout=5) as r:
            assert r.status == 200
            data = json.loads(r.read().decode())
            assert "state" in data
            st = data["state"]
            assert st.get("day", 0) >= 1
            assert len(data.get("agents", [])) >= 21
            assert len(data.get("tarotKeys", [])) == 22
    finally:
        proc.terminate()
        proc.wait(timeout=5)


def test_civics_controls_snapshot_and_poll():
    with open(os.path.join(ROOT, "public", "civics.html"), "r") as f:
        html = f.read()
    # Poll-interval selector persisted client-side only
    assert 'id="pollSel"' in html
    assert "zoth.civics.pollMs" in html
    # Copy-JSON-snapshot button wired to clipboard, zero egress.
    # Clipboard is delegated to civics_clipboard.js (injectable, unit-tested),
    # so HTML must load the helper and call copySnapshotText, not embed the API.
    assert 'id="snapBtn"' in html
    assert "copySnapshot" in html
    assert "lastSnapshot" in html
    assert "civics_clipboard.js" in html
    assert "copySnapshotText" in html
    # The clipboard helper stays client-side only in its own file (no network).
    # No new network writes: only the pre-existing loopback GETs
    assert "fetch(" in html
    assert html.count("fetch(") == 1
    assert "XMLHttpRequest" not in html


def test_host_allowlist_blocks_evil_host():
    proc = _spawn_guarded_server(19592)
    try:
        code, _, _ = _raw_request(19592, "GET", "/api/status", {"Host": "evil.example.com"})
        assert code == 403
        code, _, _ = _raw_request(19592, "POST", "/api/control", {"Host": "169.254.169.254"})
        assert code == 403
        code, _, _ = _raw_request(19592, "GET", "/", {"Host": "127.0.0.1:19592"})
        assert code == 200
    finally:
        proc.terminate()
        proc.wait(timeout=5)


def test_cors_echoes_loopback_only_and_options_preflight():
    proc = _spawn_guarded_server(19593)
    try:
        code, headers, _ = _raw_request(19593, "GET", "/api/status",
                                        {"Host": "127.0.0.1", "Origin": "http://127.0.0.1:3000"})
        assert code == 200
        assert headers.get("Access-Control-Allow-Origin") == "http://127.0.0.1:3000"
        assert headers.get("Vary") == "Origin"
        _, headers, _ = _raw_request(19593, "GET", "/api/status",
                                     {"Host": "127.0.0.1", "Origin": "https://evil.example.com"})
        assert "Access-Control-Allow-Origin" not in headers
        code, headers, _ = _raw_request(19593, "OPTIONS", "/api/control",
                                        {"Host": "127.0.0.1", "Origin": "http://127.0.0.1:3000"})
        assert code == 204
        assert headers.get("Access-Control-Allow-Origin") == "http://127.0.0.1:3000"
    finally:
        proc.terminate()
        proc.wait(timeout=5)


def test_security_headers_and_oversize_body_refused():
    proc = _spawn_guarded_server(19594)
    try:
        _, headers, _ = _raw_request(19594, "GET", "/api/status", {"Host": "127.0.0.1"})
        assert headers.get("X-Content-Type-Options") == "nosniff"
        assert headers.get("Referrer-Policy") == "no-referrer"
        # Oversize POST bodies are refused at the transport (destroyed stream).
        import socket
        s = socket.create_connection(("127.0.0.1", 19594), timeout=10)
        s.sendall(b"POST /api/control HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Length: 2097152\r\nContent-Type: application/json\r\n\r\n" + b'x' * 1100000)
        try:
            data = s.recv(64)
        except (ConnectionResetError, socket.timeout, BrokenPipeError):
            data = b""
        s.close()
        assert data == b"" or b"413" in data or b"400" in data
        # Server still healthy afterwards (no socket corruption).
        with urllib.request.urlopen("http://127.0.0.1:19594/api/status", timeout=5) as r:
            assert r.status == 200
    finally:
        proc.terminate()
        proc.wait(timeout=5)
