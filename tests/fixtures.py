"""テスト用の iNaturalist API 形状の観測・分類 dict を作る。"""

_MISSING = object()


def make_taxon(id, rank, name, common, ancestors=None):
    return {
        "id": id,
        "rank": rank,
        "name": name,
        "preferred_common_name": common,
        "ancestors": ancestors or [],
    }


def taxa_fixture():
    anc = [
        make_taxon(1, "kingdom", "Animalia", "動物界"),
        make_taxon(2, "phylum", "Chordata", "脊索動物門"),
        make_taxon(3, "class", "Aves", "鳥綱"),
        make_taxon(4, "order", "Passeriformes", "スズメ目"),
        make_taxon(5, "family", "Emberizidae", "ホオジロ科"),
        make_taxon(6, "genus", "Emberiza", "ホオジロ属"),
    ]
    return {100: make_taxon(100, "species", "Emberiza cioides", "ホオジロ", anc)}


def make_obs(id=1, observed_on="2026-05-10", taxon=_MISSING, geojson=_MISSING,
             photo_license="cc-by-nc", obscured=False):
    if taxon is _MISSING:
        taxon = {"id": 100, "name": "Emberiza cioides", "rank": "species",
                 "preferred_common_name": "ホオジロ"}
    if geojson is _MISSING:
        geojson = {"type": "Point", "coordinates": [141.5077875432, 43.0687157431]}
    return {
        "id": id,
        "observed_on": observed_on,
        "taxon": taxon,
        "geojson": geojson,
        "user": {"login": "tester", "name": "Real Name"},
        "quality_grade": "research",
        "license_code": "cc-by-nc",
        "obscured": obscured,
        "photos": [{
            "url": "https://inaturalist-open-data.s3.amazonaws.com/photos/9/square.jpg",
            "license_code": photo_license,
            "attribution": "(c) Real Name, some rights reserved (CC BY-NC)",
        }],
    }
