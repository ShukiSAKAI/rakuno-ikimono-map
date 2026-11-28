"""iNaturalist API の観測 dict を GeoJSON Feature に変換する純粋関数群。

公開データには観測者の本名（user.name）と写真の attribution 文字列を含めない。
"""

RANKS = ["kingdom", "phylum", "class", "order", "family", "genus"]


def fiscal_year(observed_on):
    """観測日 "YYYY-MM-DD" から 4 月始まりの年度を返す。"""
    if not observed_on or len(observed_on) < 7:
        return None
    try:
        year, month = int(observed_on[0:4]), int(observed_on[5:7])
    except ValueError:
        return None
    return year if month >= 4 else year - 1


def _lineage(taxon_detail):
    if not taxon_detail:
        return []
    return list(taxon_detail.get("ancestors") or []) + [taxon_detail]


def _photo(obs):
    photos = obs.get("photos") or []
    if not photos:
        return None, None
    first = photos[0]
    license_code = first.get("license_code")
    url = first.get("url")
    if not license_code or not url:
        # ライセンスなし（All rights reserved）の写真は公開しない
        return None, None
    return url.replace("square", "medium"), license_code


def observation_to_feature(obs, taxa):
    geojson = obs.get("geojson") or {}
    coords = geojson.get("coordinates") if isinstance(geojson, dict) else None
    if not isinstance(coords, list) or len(coords) < 2 or coords[0] is None or coords[1] is None:
        return None
    lon, lat = round(float(coords[0]), 6), round(float(coords[1]), 6)

    taxon = obs.get("taxon") or {}
    taxon_id = taxon.get("id")
    detail = taxa.get(taxon_id) if taxon_id is not None else None

    props = {
        "obs_id": obs.get("id"),
        "observed_on": obs.get("observed_on") or None,
        "fiscal_year": fiscal_year(obs.get("observed_on")),
        "common_name": (detail or {}).get("preferred_common_name") or taxon.get("preferred_common_name"),
        "scientific_name": taxon.get("name"),
        "taxon_rank": taxon.get("rank"),
        "taxon_id": taxon_id,
    }
    for r in RANKS:
        props[f"{r}_scientific"] = None
        props[f"{r}_common"] = None
    for anc in _lineage(detail):
        r = anc.get("rank")
        if r in RANKS:
            props[f"{r}_scientific"] = anc.get("name")
            props[f"{r}_common"] = anc.get("preferred_common_name")

    photo_url, photo_license = _photo(obs)
    obs_id = obs.get("id")
    props.update({
        "quality_grade": obs.get("quality_grade"),
        "user_login": (obs.get("user") or {}).get("login"),
        "photo_url": photo_url,
        "photo_license": photo_license,
        "obs_license": obs.get("license_code"),
        "obscured": bool(obs.get("obscured")),
        "observation_url": f"https://www.inaturalist.org/observations/{obs_id}" if obs_id else None,
    })
    return {"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]}, "properties": props}


def build_feature_collection(observations, taxa):
    by_id = {}
    for obs in observations:
        feature = observation_to_feature(obs, taxa)
        if feature is None:
            continue
        by_id.setdefault(feature["properties"]["obs_id"], feature)
    features = [by_id[k] for k in sorted(by_id)]
    return {"type": "FeatureCollection", "features": features}
