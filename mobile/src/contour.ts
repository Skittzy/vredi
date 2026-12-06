import { toByteArray } from 'base64-js';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { decode } from 'jpeg-js';

import { ContourResult, ContourTarget, extractContour } from './contour-core';

export type { ContourLine, ContourPoint, ContourResult, ContourTarget } from './contour-core';

export type ContourSelection = ContourTarget & { viewportWidth: number; viewportHeight: number };

const ANALYSIS_WIDTH = 128;

export async function estimateForegroundContour(uri: string, selection?: ContourSelection): Promise<ContourResult | null> {
  const context = ImageManipulator.manipulate(uri);
  context.resize({ width: ANALYSIS_WIDTH, height: null });
  const rendered = await context.renderAsync();
  const reduced = await rendered.saveAsync({
    base64: true,
    compress: 0.72,
    format: SaveFormat.JPEG,
  });

  if (!reduced.base64) return null;
  const decoded = decode(toByteArray(reduced.base64), {
    useTArray: true,
    formatAsRGBA: true,
    tolerantDecoding: true,
    maxResolutionInMP: 1,
    maxMemoryUsageInMB: 24,
  });

  return extractContour(decoded.data, decoded.width, decoded.height, selection
    ? mapCoverSelection(selection, decoded.width, decoded.height)
    : undefined);
}

function mapCoverSelection(selection: ContourSelection, imageWidth: number, imageHeight: number): ContourTarget {
  const scale = Math.max(selection.viewportWidth / imageWidth, selection.viewportHeight / imageHeight);
  const displayedWidth = imageWidth * scale;
  const displayedHeight = imageHeight * scale;
  const croppedX = Math.max(0, (displayedWidth - selection.viewportWidth) / 2);
  const croppedY = Math.max(0, (displayedHeight - selection.viewportHeight) / 2);
  return {
    x: (selection.x * selection.viewportWidth + croppedX) / displayedWidth,
    y: (selection.y * selection.viewportHeight + croppedY) / displayedHeight,
  };
}
