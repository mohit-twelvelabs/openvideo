"use client";

import { core } from "@/lib/project";
import { Log } from "@openvideo/engine-pixi";
import Draggable from "@/components/shared/draggable";
import { TEXT_PRESETS } from "@/constants/text-presets";

export default function PanelText() {
  const handleAddText = async (preset?: (typeof TEXT_PRESETS)[number]) => {
    try {
      const activePreset = preset || TEXT_PRESETS[0];
      // Use the new Core API to add a text clip directly with the un-normalized structure
      core.clip.add({
        type: activePreset.type,
        name: activePreset.name,
        text: preset ? activePreset.text : "This is a text clip",
        style: activePreset.style,
        timing: activePreset.timing,
        transform: activePreset.transform,
      });
    } catch (error) {
      Log.error("Failed to add text:", error);
    }
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="p-4">
        <Draggable
          data={{
            type: TEXT_PRESETS[0].type,
            name: TEXT_PRESETS[0].name,
            text: "This is a text clip",
            style: TEXT_PRESETS[0].style,
            timing: TEXT_PRESETS[0].timing,
            transform: TEXT_PRESETS[0].transform,
          }}
          renderCustomPreview={
            <div className="px-4 py-2 bg-black rounded border-2 border-primary shadow-xl">
              <span className="text-white font-bold">Add Text</span>
            </div>
          }
        >
          <div
            className="w-full h-9 bg-secondary hover:bg-secondary/80 text-secondary-foreground flex items-center justify-center text-sm font-medium cursor-pointer transition-colors"
            onClick={() => handleAddText()}
          >
            Add Text
          </div>
        </Draggable>
      </div>
      <div className="flex-1 overflow-y-auto px-4">
        <div className="grid grid-cols-[repeat(auto-fill,minmax(120px,1fr))] gap-3 pb-4">
          {TEXT_PRESETS.map((preset, index) => (
            <Draggable
              key={index}
              data={{
                type: preset.type,
                name: preset.name,
                text: preset.text,
                style: preset.style,
                timing: preset.timing,
                transform: preset.transform,
              }}
              renderCustomPreview={
                <div className="px-4 py-2 bg-black rounded border-2 border-primary shadow-xl flex items-center justify-center">
                  <span
                    style={{
                      fontFamily: preset.style.fontFamily,
                      fontSize: "14px",
                      fontWeight: preset.style.fontWeight,
                      color: preset.style.color,
                    }}
                  >
                    {preset.text}
                  </span>
                </div>
              }
            >
              <button
                onClick={() => handleAddText(preset)}
                className="aspect-square w-full bg-secondary/30 flex flex-col items-center justify-center p-3 hover:bg-secondary/60 active:scale-[0.98] transition-all group relative overflow-hidden border border-border rounded-lg gap-2"
              >
                <span
                  style={{
                    fontFamily: preset.style.fontFamily,
                    fontSize: "20px",
                    fontWeight: preset.style.fontWeight,
                    color: preset.style.color,
                    textAlign: "center",
                  }}
                  className="line-clamp-2 break-words"
                >
                  {preset.text}
                </span>
                <span className="text-[9px] text-muted-foreground uppercase font-semibold tracking-wider">
                  {preset.name}
                </span>
              </button>
            </Draggable>
          ))}
        </div>
      </div>
    </div>
  );
}
