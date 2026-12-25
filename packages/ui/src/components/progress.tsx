/**
 * How far something is, as a slim bar in the app's colors (DESIGN.md) instead of the browser's own,
 * which is green in some and blue in others. Each engine names the parts of <progress> its own way:
 * Chromium and WebKit have a track and a value, Firefox only the value on the element itself. With
 * forced colors the browser draws its own again, which it knows how to keep visible.
 */
import { cn } from "../lib/cn.ts";

const track =
  "block h-1.5 w-full appearance-none overflow-hidden rounded-full border-0 bg-border forced-colors:appearance-auto";
const webkit =
  "[&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-bar]:bg-border [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-primary";
const firefox = "[&::-moz-progress-bar]:rounded-full [&::-moz-progress-bar]:bg-primary";

export type ProgressProps = { value: number; max: number; label: string };

export const Progress = (props: ProgressProps) => (
  <progress
    class={cn(track, webkit, firefox)}
    max={props.max}
    value={props.value}
    aria-label={props.label}
  />
);
