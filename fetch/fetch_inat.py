"""iNaturalist から観測を取得し docs/data に GeoJSON と meta.json を書き出す。

実行: python -m fetch.fetch_inat
"""

import json
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests

from fetch.transform import build_feature_collection

PROJECT_ID = "biodiversity-of-rakuno-gakuen-university-hokkaido-japan"
API = "https://api.inaturalist.org/v1"
PER_PAGE = 200
TAXA_CHUNK = 30
SLEEP_SEC = 0.2
USER_AGENT = "rakuno-ikimono-map (+https://github.com/ShukiSAKAI/rakuno-ikimono-map)"
JST = timezone(timedelta(hours=9))


def _new_session():
    s = requests.Session()
    s.headers["User-Agent"] = USER_AGENT
    return s


SESSION_FACTORY = _new_session


def _now_iso():
    return datetime.now(JST).isoformat(timespec="seconds")


def fetch_observations(project_id, session):
    results, page = [], 1
    while True:
        r = session.get(f"{API}/observations", params={
            "project_id": project_id, "page": page, "per_page": PER_PAGE,
            "order_by": "id", "order": "asc", "locale": "ja",
        }, timeout=60)
        r.raise_for_status()
        data = r.json()
        batch = data.get("results") or []
        results.extend(batch)
        total = data.get("total_results") or 0
        print(f"page={page} fetched={len(batch)} so_far={len(results)} total={total}")
        if len(results) >= total:
            return results
        if not batch:
            raise RuntimeError(f"取得が途中で途切れました: {len(results)} / {total} 件")
        page += 1
        time.sleep(SLEEP_SEC)


def fetch_taxa(taxon_ids, session):
    ids = sorted({int(t) for t in taxon_ids if t is not None})
    taxa = {}
    for i in range(0, len(ids), TAXA_CHUNK):
        chunk = ids[i:i + TAXA_CHUNK]
        r = session.get(f"{API}/taxa/{','.join(map(str, chunk))}", params={"locale": "ja"}, timeout=30)
        r.raise_for_status()
        for t in r.json().get("results") or []:
            taxa[t["id"]] = t
        time.sleep(SLEEP_SEC)
    return taxa


def _dump(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"))


def write_if_changed(path, data):
    path = Path(path)
    text = _dump(data)
    if path.exists() and path.read_text(encoding="utf-8") == text:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    tmp.replace(path)
    return True


MAX_DROP_RATIO = 0.2


def _check_not_suspicious(path, new_count):
    """0 件や前回から 2 割超の減少は API 側の異常とみなし、公開データを上書きしない。"""
    if new_count == 0:
        raise RuntimeError("取得結果が 0 件でした。プロジェクト名や iNaturalist 側の状態を確認してください。")
    if not path.exists():
        return
    try:
        old_count = len(json.loads(path.read_text(encoding="utf-8")).get("features", []))
    except (ValueError, AttributeError):
        return
    if old_count and new_count < old_count * (1 - MAX_DROP_RATIO):
        raise RuntimeError(f"件数が {old_count} → {new_count} と大きく減りました。意図した削除なら docs/data を手動で更新してください。")


def main(out_dir=Path("docs/data")):
    out_dir = Path(out_dir)
    session = SESSION_FACTORY()
    observations = fetch_observations(PROJECT_ID, session)
    taxa = fetch_taxa([(o.get("taxon") or {}).get("id") for o in observations], session)
    fc = build_feature_collection(observations, taxa)
    _check_not_suspicious(out_dir / "observations.geojson", len(fc["features"]))
    changed = write_if_changed(out_dir / "observations.geojson", fc)
    if changed or not (out_dir / "meta.json").exists():
        write_if_changed(out_dir / "meta.json", {
            "updated_at": _now_iso(), "count": len(fc["features"]), "project_id": PROJECT_ID,
        })
    print(f"features={len(fc['features'])} changed={changed}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
