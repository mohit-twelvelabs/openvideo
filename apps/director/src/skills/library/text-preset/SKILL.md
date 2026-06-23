---
name: text-preset
description: Apply visual text preset compositions (e.g. titles, lower thirds, callout boxes) that combine shapes, text alignment, and coordinated animations.
---

# text-preset

## Overview

Use the `text-preset` skill whenever the user requests text overlays, titles, subtitles, speaker tags (lower thirds), highlight callouts, or tags on the screen. This skill automatically groups a background shape (e.g., a rectangle) with aligned text elements and applies synchronized entrance/exit animations.

---

## Instructions

To add a text preset, output a step with `type: "skill"` and `"name": "text-preset"`. You must provide parameters specifying the preset name, title text, subtitle text, timing (in microseconds), and optional coordinate overrides.

### Parameters Reference

| Parameter | Type | Required | Description |
| :--- | :--- | :--- | :--- |
| `preset` | `string` | **Yes** | One of: `"cinematic-lower-third"`, `"glass-callout"`, `"bold-title-card"` |
| `title` | `string` | **Yes** | The main text content (e.g., speaker name or main title hook) |
| `subtitle` | `string` | No | Secondary/subordinate text (e.g., speaker role or secondary description) |
| `startTime` | `number` | No | Display start time in **microseconds** (1 second = `1000000`). Defaults to `0` |
| `duration` | `number` | No | Display duration in **microseconds**. Defaults to `5000000` (5 seconds) |
| `x` | `number` | No | Custom horizontal position override on the 1920x1080 canvas |
| `y` | `number` | No | Custom vertical position override on the 1920x1080 canvas |

---

## Available Presets Catalog

### 1. `cinematic-lower-third`
* **Visuals**: A zinc-900 rounded rectangular container (80% opacity) with a thin zinc border, enclosing a bold 32px name and a zinc-400 20px role description.
* **Placement**: Positioned in the bottom-left corner by default.
* **Animations**: The background rectangle slides in from the left, followed by the text elements sliding/fading up in a staggered fashion. All elements fade out together at the end.
* **When to use**: Introducing speakers, interviewees, or presenting names and roles.

### 2. `glass-callout`
* **Visuals**: A narrow semi-transparent zinc-950 pill badge with a white border enclosing uppercase high-contrast 22px text.
* **Placement**: Centered bottom-left by default.
* **Animations**: Zoom-in springy scale pop at the start, zoom-out shrink at the end.
* **When to use**: Annotations, callouts, highlight key terms, or labeling video segments.

### 3. `bold-title-card`
* **Visuals**: Large 84px bold centered headline with a text stroke and shadow, plus an optional 36px subtitle centered below. No background box.
* **Placement**: Absolute center of the screen.
* **Animations**: Elastic springy slide-up entrance, drop-down exit.
* **When to use**: Opening video titles, chapter markers, or transition overlays.

---

## Examples

### Example 1: Standard Lower Third
Introducing a speaker at 2 seconds into the video for a duration of 5 seconds:

```json
{
  "type": "skill",
  "name": "text-preset",
  "params": {
    "preset": "cinematic-lower-third",
    "title": "Jane Doe",
    "subtitle": "Lead Product Designer",
    "startTime": 2000000,
    "duration": 5000000
  }
}
```

### Example 2: Centered Title Card
A big bold title card at the start of the video:

```json
{
  "type": "skill",
  "name": "text-preset",
  "params": {
    "preset": "bold-title-card",
    "title": "Welcome to OpenVideo",
    "subtitle": "The Future of AI Video Editing",
    "startTime": 0,
    "duration": 3000000
  }
}
```

### Example 3: Highlight Tag Callout
A pill-shaped annotation placed high on the screen at 10 seconds:

```json
{
  "type": "skill",
  "name": "text-preset",
  "params": {
    "preset": "glass-callout",
    "title": "Key Insight",
    "startTime": 10000000,
    "duration": 4000000,
    "y": 150
  }
}
```
