"""Optional vision analysis backend powered by TwelveLabs Pegasus.

Pegasus is a native video-understanding model: instead of sampling keyframes
and describing them with a multimodal image model, it reasons over the actual
footage (motion, audio context, on-screen text) for a scene window. The deeper
understanding comes from analyzing a video URL + time window, which Pegasus
requires (it rejects stills and windows shorter than 4 seconds).

This analyzer is fully opt-in. The video indexer selects it only when
``VISUAL_ANALYZER=twelvelabs`` and ``TWELVELABS_API_KEY`` are set; otherwise the
default Gemini analyzer is used and this stays dormant. Get a free API key with
a generous free tier at https://twelvelabs.io.

Because Pegasus is video-only, the frame- and text-based methods of the
``VisionAnalyzer`` interface (single keyframes, transcript-only understanding)
are delegated to an internal Gemini analyzer. The Pegasus capability is exposed
through :meth:`analyze_scene_url`, which the indexer uses when an asset's source
URL and a scene window are available.
"""

import os
import json
from typing import List, Dict, Any, Optional
import httpx
from dotenv import load_dotenv

from ..core.interfaces import VisionAnalyzer
from ..core.exceptions import VisionAnalysisError
from .vision_analyzer import GeminiVisionAnalyzer

load_dotenv()


# Pegasus requires the analysis window to be at least 4 seconds.
MIN_WINDOW_SEC = 4.0

ANALYSIS_PROMPT = """Analyze this segment of a video.

Describe:
1. What is happening visually - actions, setting, composition, lighting, mood
2. Key objects, people, or entities visible
3. High-level topics or themes
4. Any text visible on screen
5. Important keywords that describe this segment

Return a JSON object with this exact shape:
{
  "description": "detailed visual description",
  "objects": ["object1", "object2"],
  "topics": ["topic1", "topic2"],
  "keywords": ["keyword1", "keyword2"]
}

Return raw JSON only. No markdown, no backticks."""

RESPONSE_SCHEMA = {
    "type": "object",
    "properties": {
        "description": {"type": "string"},
        "objects": {"type": "array", "items": {"type": "string"}},
        "topics": {"type": "array", "items": {"type": "string"}},
        "keywords": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["description"],
}


class TwelveLabsVisionAnalyzer(VisionAnalyzer):
    """Vision analyzer using TwelveLabs Pegasus for native footage understanding."""

    def __init__(
        self,
        api_key: Optional[str] = None,
        model: Optional[str] = None,
        fallback: Optional[VisionAnalyzer] = None,
    ):
        self.api_key = api_key or os.getenv("TWELVELABS_API_KEY")
        if not self.api_key:
            raise VisionAnalysisError("TWELVELABS_API_KEY not configured")

        configured = model or os.getenv("TWELVELABS_PEGASUS_MODEL", "pegasus1.5")
        self.model = configured if configured == "pegasus1.2" else "pegasus1.5"
        self.base_url = "https://api.twelvelabs.io/v1.3"

        # Pegasus is video-only. Keyframe/text paths delegate to Gemini, which
        # also serves as the per-scene fallback if a Pegasus call fails. Built
        # lazily so a TwelveLabs-only deployment never needs a Google key.
        self._fallback = fallback

    @property
    def fallback(self) -> VisionAnalyzer:
        if self._fallback is None:
            self._fallback = GeminiVisionAnalyzer()
        return self._fallback

    async def analyze_scene_url(
        self,
        video_url: str,
        start_sec: float,
        end_sec: float,
        context: str = "",
    ) -> Dict[str, Any]:
        """Analyze a scene window of a public video URL with Pegasus.

        Returns a structured scene dict with the same shape produced by the
        default Gemini analyzer ({description, objects, topics, keywords}) so the
        two backends are interchangeable.
        """
        # Widen windows shorter than Pegasus's 4s minimum.
        safe_end = start_sec + MIN_WINDOW_SEC if (end_sec - start_sec) < MIN_WINDOW_SEC else end_sec

        prompt = f"{context}\n\n{ANALYSIS_PROMPT}" if context else ANALYSIS_PROMPT
        payload = {
            "model_name": self.model,
            "video": {"type": "url", "url": video_url},
            "prompt": prompt,
            "start_time": start_sec,
            "end_time": safe_end,
            "max_tokens": 1024,
            "stream": False,
            "response_format": {"type": "json_schema", "json_schema": RESPONSE_SCHEMA},
        }

        try:
            async with httpx.AsyncClient(timeout=300) as client:
                response = await client.post(
                    f"{self.base_url}/analyze",
                    headers={"x-api-key": self.api_key, "Content-Type": "application/json"},
                    json=payload,
                )
                response.raise_for_status()
                raw = response.json().get("data", "")
                return self._parse(raw)
        except httpx.HTTPStatusError as e:
            raise VisionAnalysisError(
                f"Pegasus API error: {e.response.status_code} - {e.response.text}"
            )
        except httpx.RequestError as e:
            raise VisionAnalysisError(f"Network error: {str(e)}")

    def _parse(self, raw: str) -> Dict[str, Any]:
        """Parse Pegasus output into the canonical scene shape, tolerating stray markdown."""
        try:
            cleaned = raw.replace("```json", "").replace("```", "").strip()
            parsed = json.loads(cleaned)
        except json.JSONDecodeError:
            return {
                "description": raw[:500] if raw else "Analysis failed",
                "objects": [],
                "topics": [],
                "keywords": [],
            }

        return {
            "description": parsed.get("description", "No description"),
            "objects": parsed.get("objects", []) if isinstance(parsed.get("objects"), list) else [],
            "topics": parsed.get("topics", []) if isinstance(parsed.get("topics"), list) else [],
            "keywords": parsed.get("keywords", []) if isinstance(parsed.get("keywords"), list) else [],
        }

    # ------------------------------------------------------------------
    # VisionAnalyzer interface — Pegasus is video-only, so single-frame and
    # text-only paths delegate to the Gemini analyzer. This keeps behavior
    # non-breaking; the Pegasus win is exposed via analyze_scene_url.
    # ------------------------------------------------------------------
    async def analyze_image(self, image_data: bytes, context: str) -> str:
        return await self.fallback.analyze_image(image_data, context)

    async def analyze_scene_frames(self, frames: List[bytes], context: str) -> Dict[str, Any]:
        return await self.fallback.analyze_scene_frames(frames, context)

    async def analyze_text(self, text: str, prompt: str) -> Dict[str, Any]:
        return await self.fallback.analyze_text(text, prompt)
