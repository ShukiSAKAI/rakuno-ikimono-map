import json

import pytest
import requests

from fetch import fetch_inat
from fetch.fetch_inat import fetch_observations, fetch_taxa, main, write_if_changed
from tests.fixtures import make_obs


class FakeResponse:
    def __init__(self, payload, status=200):
        self._payload = payload
        self.status_code = status

    def json(self):
        return self._payload

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(f"{self.status_code}")


class FakeSession:
    """観測 203 件（200 + 3）と、要求された id の taxa を返す。"""

    def __init__(self, total=203, fail=False):
        self.total = total
        self.fail = fail
        self.taxa_calls = 0
        self.headers = {}

    def get(self, url, params=None, timeout=None):
        if self.fail:
            return FakeResponse({}, status=503)
        if url.endswith("/observations"):
            page, per = params["page"], params["per_page"]
            start = (page - 1) * per
            n = max(0, min(per, self.total - start))
            results = [make_obs(id=start + i + 1) for i in range(n)]
            return FakeResponse({"total_results": self.total, "results": results})
        self.taxa_calls += 1
        ids = url.rsplit("/", 1)[1].split(",")
        return FakeResponse({"results": [{"id": int(i), "rank": "species", "name": "x", "ancestors": []} for i in ids]})


@pytest.fixture(autouse=True)
def no_sleep(monkeypatch):
    monkeypatch.setattr(fetch_inat.time, "sleep", lambda s: None)


def test_fetch_observations_pages_until_total():
    assert len(fetch_observations("p", FakeSession())) == 203


def test_fetch_taxa_chunks_by_30():
    s = FakeSession()
    taxa = fetch_taxa(range(1, 62), s)
    assert s.taxa_calls == 3
    assert len(taxa) == 61


def test_fetch_taxa_raises_on_error():
    with pytest.raises(requests.HTTPError):
        fetch_taxa([1, 2], FakeSession(fail=True))


def test_write_if_changed(tmp_path):
    p = tmp_path / "a.json"
    assert write_if_changed(p, {"x": 1}) is True
    assert write_if_changed(p, {"x": 1}) is False
    assert write_if_changed(p, {"x": 2}) is True


def test_main_writes_meta_only_on_change(tmp_path, monkeypatch):
    monkeypatch.setattr(fetch_inat, "SESSION_FACTORY", lambda: FakeSession(total=5))
    assert main(tmp_path) == 0
    meta = json.loads((tmp_path / "meta.json").read_text(encoding="utf-8"))
    assert meta["count"] == 5
    first = (tmp_path / "meta.json").read_text(encoding="utf-8")
    monkeypatch.setattr(fetch_inat, "_now_iso", lambda: "2099-01-01T00:00:00+09:00")
    assert main(tmp_path) == 0
    assert (tmp_path / "meta.json").read_text(encoding="utf-8") == first


def test_main_does_not_overwrite_on_fetch_error(tmp_path, monkeypatch):
    (tmp_path / "observations.geojson").write_text("OLD", encoding="utf-8")
    monkeypatch.setattr(fetch_inat, "SESSION_FACTORY", lambda: FakeSession(fail=True))
    with pytest.raises(requests.HTTPError):
        main(tmp_path)
    assert (tmp_path / "observations.geojson").read_text(encoding="utf-8") == "OLD"


class TruncatedSession(FakeSession):
    """total=203 と言いながら 2 ページ目を空で返す。"""

    def get(self, url, params=None, timeout=None):
        if url.endswith("/observations") and params["page"] == 2:
            return FakeResponse({"total_results": self.total, "results": []})
        return super().get(url, params, timeout)


def test_fetch_observations_raises_when_truncated():
    with pytest.raises(RuntimeError):
        fetch_observations("p", TruncatedSession())


def test_main_refuses_empty_result(tmp_path, monkeypatch):
    (tmp_path / "observations.geojson").write_text("OLD", encoding="utf-8")
    monkeypatch.setattr(fetch_inat, "SESSION_FACTORY", lambda: FakeSession(total=0))
    with pytest.raises(RuntimeError):
        main(tmp_path)
    assert (tmp_path / "observations.geojson").read_text(encoding="utf-8") == "OLD"


def test_main_refuses_sharp_drop(tmp_path, monkeypatch):
    monkeypatch.setattr(fetch_inat, "SESSION_FACTORY", lambda: FakeSession(total=100))
    main(tmp_path)
    before = (tmp_path / "observations.geojson").read_text(encoding="utf-8")
    monkeypatch.setattr(fetch_inat, "SESSION_FACTORY", lambda: FakeSession(total=50))
    with pytest.raises(RuntimeError):
        main(tmp_path)
    assert (tmp_path / "observations.geojson").read_text(encoding="utf-8") == before


def test_main_allows_small_drop(tmp_path, monkeypatch):
    monkeypatch.setattr(fetch_inat, "SESSION_FACTORY", lambda: FakeSession(total=100))
    main(tmp_path)
    monkeypatch.setattr(fetch_inat, "SESSION_FACTORY", lambda: FakeSession(total=95))
    assert main(tmp_path) == 0
