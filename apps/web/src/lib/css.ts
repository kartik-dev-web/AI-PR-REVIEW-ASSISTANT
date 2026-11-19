// Builds a style object for CSS custom properties, such as `--pos`. Typing the
// keys as `--name` catches a typo in a property name, which a plain object
// would accept silently.
import type { CSSProperties } from 'react';

export function cssVars(values: Record<`--${string}`, string | number>): CSSProperties {
  return values;
}
