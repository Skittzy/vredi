/** Coordinates are relative to the upright photograph, never the screen. */
export type SubjectPoint = { x: number; y: number };
export type SubjectSelection = SubjectPoint & { width: number; height: number };
export type ImageSize = { width: number; height: number };
export type SelectionCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Seed only: the still-photo confirmation lets users correct preview framing. */
export function previewToPhoto(point: SubjectPoint, preview: ImageSize, photo: ImageSize): SubjectPoint {
  if (preview.width <= 0 || preview.height <= 0 || photo.width <= 0 || photo.height <= 0) return { x: 0.5, y: 0.5 };
  const scale = Math.max(preview.width / photo.width, preview.height / photo.height);
  return {
    x: clamp((point.x * preview.width + (photo.width * scale - preview.width) / 2) / (photo.width * scale), 0, 1),
    y: clamp((point.y * preview.height + (photo.height * scale - preview.height) / 2) / (photo.height * scale), 0, 1),
  };
}

/** A square in pixels stays square even on a portrait photograph. */
export function selectionAround(point: SubjectPoint, fraction: number, image: ImageSize): SubjectSelection {
  const edge = Math.min(image.width, image.height) * clamp(fraction, 0.15, 1);
  const width = edge / image.width;
  const height = edge / image.height;
  return { x: clamp(point.x - width / 2, 0, 1 - width), y: clamp(point.y - height / 2, 0, 1 - height), width, height };
}

/** A rectangular seed that follows the photograph's shape and can then be edited freely. */
export function selectionCentered(
  point: SubjectPoint,
  width = 0.72,
  height = 0.64,
): SubjectSelection {
  const safeWidth = clamp(width, 0.08, 1);
  const safeHeight = clamp(height, 0.08, 1);
  return {
    x: clamp(point.x - safeWidth / 2, 0, 1 - safeWidth),
    y: clamp(point.y - safeHeight / 2, 0, 1 - safeHeight),
    width: safeWidth,
    height: safeHeight,
  };
}

export function moveSelection(selection: SubjectSelection, dx: number, dy: number): SubjectSelection {
  return {
    ...selection,
    x: clamp(selection.x + dx, 0, 1 - selection.width),
    y: clamp(selection.y + dy, 0, 1 - selection.height),
  };
}

/** Resize one corner while the opposite corner remains anchored. */
export function resizeSelection(
  selection: SubjectSelection,
  corner: SelectionCorner,
  dx: number,
  dy: number,
  minWidth = 0.12,
  minHeight = 0.12,
): SubjectSelection {
  let left = selection.x;
  let top = selection.y;
  let right = selection.x + selection.width;
  let bottom = selection.y + selection.height;
  // The displayed minimum can change after a rotation. Never let a newly larger
  // touch target push an already-small selection outside the image.
  const safeMinWidth = clamp(Math.min(minWidth, selection.width), 0.02, 1);
  const safeMinHeight = clamp(Math.min(minHeight, selection.height), 0.02, 1);

  if (corner.endsWith('left')) left = clamp(left + dx, 0, right - safeMinWidth);
  else right = clamp(right + dx, left + safeMinWidth, 1);
  if (corner.startsWith('top')) top = clamp(top + dy, 0, bottom - safeMinHeight);
  else bottom = clamp(bottom + dy, top + safeMinHeight, 1);

  return { x: left, y: top, width: right - left, height: bottom - top };
}

export function containedImage(image: ImageSize, container: ImageSize) {
  const scale = Math.min(container.width / image.width, container.height / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  return { width, height, left: (container.width - width) / 2, top: (container.height - height) / 2 };
}
