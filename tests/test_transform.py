import json

from fetch.transform import build_feature_collection, fiscal_year, observation_to_feature
from tests.fixtures import make_obs, taxa_fixture


def test_fiscal_year_boundaries():
    assert fiscal_year("2026-03-31") == 2025
    assert fiscal_year("2026-04-01") == 2026
    assert fiscal_year(None) is None
    assert fiscal_year("") is None


def test_feature_basic_fields():
    f = observation_to_feature(make_obs(), taxa_fixture())
    p = f["properties"]
    assert f["geometry"]["coordinates"] == [141.507788, 43.068716]
    assert p["photo_url"].endswith("/medium.jpg")
    assert p["photo_license"] == "cc-by-nc"
    assert p["class_scientific"] == "Aves" and p["class_common"] == "鳥綱"
    assert p["genus_scientific"] == "Emberiza"
    assert p["common_name"] == "ホオジロ"
    assert p["fiscal_year"] == 2026
    assert p["observation_url"] == "https://www.inaturalist.org/observations/1"


def test_no_personal_name_published():
    p = observation_to_feature(make_obs(), taxa_fixture())["properties"]
    assert "user_name" not in p and "attribution" not in p
    assert "Real Name" not in json.dumps(p, ensure_ascii=False)
    assert p["user_login"] == "tester"


def test_photo_without_license_is_not_published():
    p = observation_to_feature(make_obs(photo_license=None), taxa_fixture())["properties"]
    assert p["photo_url"] is None and p["photo_license"] is None


def test_missing_observed_on():
    p = observation_to_feature(make_obs(observed_on=None), taxa_fixture())["properties"]
    assert p["observed_on"] is None and p["fiscal_year"] is None


def test_observation_without_taxon():
    p = observation_to_feature(make_obs(taxon=None), {})["properties"]
    assert p["class_scientific"] is None and p["scientific_name"] is None


def test_obscured_flag():
    assert observation_to_feature(make_obs(obscured=True), taxa_fixture())["properties"]["obscured"] is True


def test_no_coordinates_returns_none():
    assert observation_to_feature(make_obs(geojson=None), taxa_fixture()) is None


def test_collection_dedupes_and_sorts():
    fc = build_feature_collection([make_obs(id=2), make_obs(id=1), make_obs(id=2)], taxa_fixture())
    assert fc["type"] == "FeatureCollection"
    assert [f["properties"]["obs_id"] for f in fc["features"]] == [1, 2]
