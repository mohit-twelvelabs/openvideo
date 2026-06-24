import type Timeline from "../timeline";

export type ScrollbarsProps = {
  fill?: string;
  stroke?: string;
  lineWidth?: number;
  hideX?: boolean;
  hideY?: boolean;
  scrollbarMinWidth?: number;
  scrollbarSize?: number;
  scrollSpace?: number;
  padding?: number;
  extraMarginX?: number;
  extraMarginY?: number;
  offsetX?: number;
  offsetY?: number;
  scrollbarWidth?: number;
  scrollbarColor?: string;
  cornerRadius?: number;
  min?: number;
  max?: number;
  onViewportChange?: (left: number) => void;
};

export interface TimelineScrollbarsProps extends ScrollbarsProps {
  canvas: Timeline;
}

export type ScrollbarProps = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};
export type ScrollbarXProps = Pick<ScrollbarProps, "left" | "right">;

export type ScrollbarYProps = Pick<ScrollbarProps, "top" | "bottom">;
