"""Tests for the optional TwelveLabs Pegasus visual analyzer.

No-network tests cover response parsing and the opt-in selection logic. The live
test exercises a real Pegasus scene analysis and is skipped automatically unless
TWELVELABS_API_KEY is set.

Run from apps/processor-modal:  pytest tests/test_twelvelabs_analyzer.py
"""

import os
import sys

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from src.services.twelvelabs_analyzer import TwelveLabsVisionAnalyzer  # noqa: E402


def _make_analyzer() -> TwelveLabsVisionAnalyzer:
    """Construct without touching Gemini by injecting a dummy fallback."""
    return TwelveLabsVisionAnalyzer(api_key="tlk_test", fallback=object())


# --- no-network: response parsing -------------------------------------------

def test_parse_well_formed_json():
    svc = _make_analyzer()
    result = svc._parse(
        '{"description":"a forest","objects":["tree"],"topics":["nature"],"keywords":["green"]}'
    )
    assert result == {
        "description": "a forest",
        "objects": ["tree"],
        "topics": ["nature"],
        "keywords": ["green"],
    }


def test_parse_strips_markdown_fences():
    svc = _make_analyzer()
    result = svc._parse('```json\n{"description":"hi"}\n```')
    assert result["description"] == "hi"
    assert result["objects"] == []


def test_parse_falls_back_to_raw_text():
    svc = _make_analyzer()
    result = svc._parse("not json at all")
    assert result["description"] == "not json at all"
    assert result["objects"] == []
    assert result["topics"] == []
    assert result["keywords"] == []


def test_missing_key_raises():
    from src.core.exceptions import VisionAnalysisError

    old = os.environ.pop("TWELVELABS_API_KEY", None)
    try:
        with pytest.raises(VisionAnalysisError):
            TwelveLabsVisionAnalyzer(api_key=None, fallback=object())
    finally:
        if old is not None:
            os.environ["TWELVELABS_API_KEY"] = old


def test_model_defaults_to_pegasus15():
    assert _make_analyzer().model == "pegasus1.5"
    assert TwelveLabsVisionAnalyzer(api_key="t", model="pegasus1.2", fallback=object()).model == "pegasus1.2"
    # Unknown model names are coerced to the safe default.
    assert TwelveLabsVisionAnalyzer(api_key="t", model="bogus", fallback=object()).model == "pegasus1.5"


# --- live wiring check (skipped unless a key is present) --------------------

@pytest.mark.skipif(not os.getenv("TWELVELABS_API_KEY"), reason="requires TWELVELABS_API_KEY")
@pytest.mark.asyncio
async def test_live_analyze_scene_url():
    svc = TwelveLabsVisionAnalyzer()  # real Gemini fallback is fine; unused here
    result = await svc.analyze_scene_url(
        "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_1MB.mp4",
        0,
        10,
    )
    assert isinstance(result["description"], str)
    assert len(result["description"]) > 0
    assert isinstance(result["objects"], list)
