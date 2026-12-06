import { resolvePresetAnimationFamily } from './animation-presets'

export type SlidePanelAnchorSide = 'left' | 'right'

export type LayerSnapshot = {
  opacity: number
  transform: string
}

export interface TransitionState {
  id: number
  enteringIndex: number
  leavingIndex: number
  key: string
  durationMs: number
  isReverseBackTransition: boolean
  phase: 'prepare' | 'running'
}

export const thumbnailWidth = 96
export const thumbnailHeight = 56
export const slideInfoBarHeight = 40
export const FADE_TRANSITION_KEY = 'Fade'
export const SLIDE_TO_LEFT_TRANSITION_KEY = 'SlideToLeft'
export const SLIDE_TO_RIGHT_TRANSITION_KEY = 'SlideToRight'
export const SLIDE_TO_TOP_TRANSITION_KEY = 'SlideToTop'
export const SLIDE_TO_BOTTOM_TRANSITION_KEY = 'SlideToBottom'
export const CIRCLE_IN_TRANSITION_KEY = 'CircleIn'
/** 官方 `EasiNoteTransitionFactory` 把 CircleReveal 的两种方向映射为 CircleOut/CircleIn。 */
export const CIRCLE_OUT_TRANSITION_KEY = 'CircleOut'
export const RANDOMIZED_LINES_HORIZONTAL_TRANSITION_KEY = 'RandomizedLinesHorizontal'
export const RANDOMIZED_LINES_VERTICAL_TRANSITION_KEY = 'RandomizedLinesVertical'
export const LINE_REVEAL_TRANSITION_KEY = 'LineReveal'
export const DEFAULT_FADE_DURATION_MS = 300
export const MAX_FADE_DURATION_MS = 8000
export const DEFAULT_TRANSFORM = 'translate3d(0%, 0%, 0px)'
export const CIRCLE_IN_START_CLIP_PATH = 'circle(150% at 50% 50%)'
export const CIRCLE_IN_END_CLIP_PATH = 'circle(0% at 50% 50%)'
export const ENABLE_TRANSITION_DEBUG_LOG = false
export const ENABLE_ELEMENT_ANIMATION_DEBUG_LOG = true
export const DEFAULT_ELEMENT_ANIMATION_DURATION_MS = 300
export const FLICKER_KEYFRAME_ID = 'seewo-element-flicker-keyframes'
export const FLICKER_KEYFRAME_NAME = 'seewo-element-flicker'
export const WIPE_IN_KEYFRAME_PREFIX = 'seewo-element-wipe-in'
export const BLIND_IN_KEYFRAME_PREFIX = 'seewo-element-blind-in'
export const TRANSLATE_IN_KEYFRAME_PREFIX = 'seewo-element-translate-in'
export const TRANSLATE_FADE_IN_KEYFRAME_PREFIX = 'seewo-element-translate-fade-in'
export const SCALE_IN_KEYFRAME_PREFIX = 'seewo-element-scale-in'
export const SLIDE_PANEL_ANIMATION_MS = 180

export function isAppearanceAnimation(type: string, category: string, effect?: string): boolean {
  const family = resolvePresetAnimationFamily({ type, category, effect })
  if (family) return family === 'entrance'
  return category.trim().toLowerCase() === 'appearance'
}

export function isDisappearanceAnimation(type: string, category: string, effect?: string): boolean {
  const family = resolvePresetAnimationFamily({ type, category, effect })
  if (family) return family === 'exit'
  return category.trim().toLowerCase() === 'disappearance'
}

export function isFadeAnimation(type: string): boolean {
  const normalizedType = type.trim().toLowerCase()
  return normalizedType === 'fadein' || normalizedType === 'fadeout'
}

export function isFlickerAnimation(type: string, _category: string): boolean {
  const normalizedType = type.trim().toLowerCase()
  return normalizedType === 'flicker' || normalizedType === 'boldflicker' || normalizedType === 'flash'
}

export type WipeOrientation =
  | 'LeftToRight'
  | 'RightToLeft'
  | 'TopToBottom'
  | 'BottomToTop'
  | 'LeftTopToRightBottom'
  | 'RightTopToLeftBottom'
  | 'LeftBottomToRightTop'
  | 'RightBottomToLeftTop'

const wipeOrientations = new Set<WipeOrientation>([
  'LeftToRight',
  'RightToLeft',
  'TopToBottom',
  'BottomToTop',
  'LeftTopToRightBottom',
  'RightTopToLeftBottom',
  'LeftBottomToRightTop',
  'RightBottomToLeftTop'
])

export function isDiagonalWipeInAnimation(type: string): boolean {
  const normalizedType = type.trim().toLowerCase()
  return normalizedType === 'diagonalwipein'
}

export function isBlindInAnimation(type: string): boolean {
  const normalizedType = type.trim().toLowerCase()
  return normalizedType === 'blindin'
}

export function isTranslateInAnimation(type: string): boolean {
  const normalizedType = type.trim().toLowerCase()
  return normalizedType === 'translatein'
}

export function isTranslateFadeInAnimation(type: string): boolean {
  const normalizedType = type.trim().toLowerCase()
  return normalizedType === 'translatefadein'
}

export function isScaleInAnimation(type: string): boolean {
  const normalizedType = type.trim().toLowerCase()
  return normalizedType === 'scalein'
}

export function normalizeWipeOrientation(rawValue?: string): WipeOrientation {
  if (!rawValue) return 'LeftToRight'
  const normalizedValue = rawValue.trim() as WipeOrientation
  return wipeOrientations.has(normalizedValue) ? normalizedValue : 'LeftToRight'
}

export type BlindDirection = 'Vertical' | 'Horizontal'

const blindDirections = new Set<BlindDirection>(['Vertical', 'Horizontal'])

export function normalizeBlindDirection(rawValue?: string): BlindDirection {
  if (!rawValue) return 'Vertical'
  const normalizedValue = rawValue.trim() as BlindDirection
  return blindDirections.has(normalizedValue) ? normalizedValue : 'Vertical'
}

export function normalizeTransitionKey(transitionKey: string): string {
  return transitionKey.trim()
}

export function resolveEnteringStartTransform(transitionKey: string, isReverseBackTransition: boolean): string {
  const normalizedTransitionKey = normalizeTransitionKey(transitionKey)
  if (normalizedTransitionKey === SLIDE_TO_LEFT_TRANSITION_KEY) {
    return isReverseBackTransition ? 'translate3d(-100%, 0%, 0px)' : 'translate3d(100%, 0%, 0px)'
  }
  if (normalizedTransitionKey === SLIDE_TO_RIGHT_TRANSITION_KEY) {
    return isReverseBackTransition ? 'translate3d(100%, 0%, 0px)' : 'translate3d(-100%, 0%, 0px)'
  }
  if (normalizedTransitionKey === SLIDE_TO_TOP_TRANSITION_KEY) {
    return isReverseBackTransition ? 'translate3d(0%, -100%, 0px)' : 'translate3d(0%, 100%, 0px)'
  }
  if (normalizedTransitionKey === SLIDE_TO_BOTTOM_TRANSITION_KEY) {
    return isReverseBackTransition ? 'translate3d(0%, 100%, 0px)' : 'translate3d(0%, -100%, 0px)'
  }
  return DEFAULT_TRANSFORM
}

export function resolveLeavingTargetTransform(transitionKey: string, isReverseBackTransition: boolean): string {
  const normalizedTransitionKey = normalizeTransitionKey(transitionKey)
  if (normalizedTransitionKey === SLIDE_TO_LEFT_TRANSITION_KEY) {
    return isReverseBackTransition ? 'translate3d(100%, 0%, 0px)' : 'translate3d(-100%, 0%, 0px)'
  }
  if (normalizedTransitionKey === SLIDE_TO_RIGHT_TRANSITION_KEY) {
    return isReverseBackTransition ? 'translate3d(-100%, 0%, 0px)' : 'translate3d(100%, 0%, 0px)'
  }
  if (normalizedTransitionKey === SLIDE_TO_TOP_TRANSITION_KEY) {
    return isReverseBackTransition ? 'translate3d(0%, 100%, 0px)' : 'translate3d(0%, -100%, 0px)'
  }
  if (normalizedTransitionKey === SLIDE_TO_BOTTOM_TRANSITION_KEY) {
    return isReverseBackTransition ? 'translate3d(0%, -100%, 0px)' : 'translate3d(0%, 100%, 0px)'
  }
  return DEFAULT_TRANSFORM
}

export function isDirectionalSlideTransition(transitionKey: string): boolean {
  const normalizedTransitionKey = normalizeTransitionKey(transitionKey)
  return normalizedTransitionKey === SLIDE_TO_LEFT_TRANSITION_KEY
    || normalizedTransitionKey === SLIDE_TO_RIGHT_TRANSITION_KEY
    || normalizedTransitionKey === SLIDE_TO_TOP_TRANSITION_KEY
    || normalizedTransitionKey === SLIDE_TO_BOTTOM_TRANSITION_KEY
}

export function isCircleInTransition(transitionKey: string): boolean {
  return normalizeTransitionKey(transitionKey) === CIRCLE_IN_TRANSITION_KEY
}

export function isCircleOutTransition(transitionKey: string): boolean {
  return normalizeTransitionKey(transitionKey) === CIRCLE_OUT_TRANSITION_KEY
}

export function isCircleRevealTransition(transitionKey: string): boolean {
  return isCircleInTransition(transitionKey) || isCircleOutTransition(transitionKey)
}

export function randomizedLinesDirection(transitionKey: string): 'Horizontal' | 'Vertical' | null {
  const key = normalizeTransitionKey(transitionKey)
  if (key === RANDOMIZED_LINES_HORIZONTAL_TRANSITION_KEY) return 'Horizontal'
  if (key === RANDOMIZED_LINES_VERTICAL_TRANSITION_KEY) return 'Vertical'
  return null
}

export function isRandomizedLinesTransition(transitionKey: string): boolean {
  return randomizedLinesDirection(transitionKey) !== null
}

export function isLineRevealTransition(transitionKey: string): boolean {
  return normalizeTransitionKey(transitionKey) === LINE_REVEAL_TRANSITION_KEY
}

function formatPercent(value: number): string {
  return `${Math.round(value * 1000) / 1000}%`
}

function buildPolygonClipPath(points: Array<{ x: number; y: number }>): string {
  if (points.length < 3) return 'polygon(0% 0%, 0% 0%, 0% 0%, 0% 0%, 0% 0%, 0% 0%)'

  const normalizedPoints = [...points]
  const lastPoint = normalizedPoints[normalizedPoints.length - 1]
  while (normalizedPoints.length < 6) {
    normalizedPoints.push(lastPoint)
  }

  const pointString = normalizedPoints
    .map(point => `${formatPercent(point.x)} ${formatPercent(point.y)}`)
    .join(', ')
  return `polygon(${pointString})`
}

export function buildLineRevealClipPath(progress: number, isReverseDirection: boolean): string {
  const clampedProgress = Math.max(0, Math.min(progress, 1))
  const threshold = isReverseDirection
    ? 200 * (1 - clampedProgress)
    : 200 * clampedProgress

  if (!isReverseDirection) {
    if (threshold <= 0) {
      return buildPolygonClipPath([
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 }
      ])
    }
    if (threshold < 100) {
      return buildPolygonClipPath([
        { x: threshold, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 },
        { x: 0, y: threshold }
      ])
    }
    if (threshold < 200) {
      return buildPolygonClipPath([
        { x: 100, y: threshold - 100 },
        { x: 100, y: 100 },
        { x: threshold - 100, y: 100 }
      ])
    }
    return buildPolygonClipPath([{ x: 100, y: 100 }, { x: 100, y: 100 }, { x: 100, y: 100 }])
  }

  if (threshold >= 200) {
    return buildPolygonClipPath([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 }
    ])
  }
  if (threshold > 100) {
    return buildPolygonClipPath([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: threshold - 100 },
      { x: threshold - 100, y: 100 },
      { x: 0, y: 100 }
    ])
  }
  if (threshold > 0) {
    return buildPolygonClipPath([
      { x: 0, y: 0 },
      { x: threshold, y: 0 },
      { x: 0, y: threshold }
    ])
  }
  return buildPolygonClipPath([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }])
}
