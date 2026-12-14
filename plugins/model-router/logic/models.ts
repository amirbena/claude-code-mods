import { FAMILIES } from '../constants/models'
import type { Family, Level, Models } from '../types'

/** A model's place in the hierarchy, or -1 when its family is not recognized. */
export const rank = (model: string): number => FAMILIES.findIndex(family => model.includes(family))

export const short = (model: string): string => FAMILIES[rank(model)] ?? model

export const displayName = (model: string): string => short(model).replace(/^./, first => first.toUpperCase())

/** The configured model of that family, else the plain alias. */
export function modelOf(models: Models, family: Family): string {
  const at = FAMILIES.indexOf(family)
  const configured = [models.simple, models.normal, models.hard, models.exceptional][at] ?? family

  return rank(configured) === at ? configured : family
}

/**
 * A model of a family that cannot be used here gives way to the nearest one
 * below it, else the nearest above.
 */
export function fit(models: Models, wanted: string, families: readonly Family[]): string {
  const at = rank(wanted)
  const family = FAMILIES[at]
  if (family === undefined || families.includes(family)) return wanted
  const near = families.filter(one => FAMILIES.indexOf(one) < at).pop() ?? families[0]

  return near === undefined ? wanted : modelOf(models, near)
}

/** The model a task asks for, before the session ceiling is applied. */
export function wantedModel(
  models: Models,
  level: Level | undefined,
  home: string,
  current: string,
  families: readonly Family[],
): string {
  const wanted = level === undefined ? home : models[level]
  // Hard work is never lowered from a stronger model the person picked.
  if ((level === 'hard' || level === 'exceptional') && rank(current) > rank(wanted)) return current

  return fit(models, wanted, families)
}
