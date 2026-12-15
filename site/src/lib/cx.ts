/** Собирает className из CSS Module по именам классов: cls('rad', isOn && 'on'). */
export function bindStyles(styles: Record<string, string>) {
  return (...names: Array<string | false | null | undefined>): string =>
    names
      .filter((n): n is string => Boolean(n))
      .map((n) => styles[n] ?? '')
      .filter(Boolean)
      .join(' ');
}

/** То же для нескольких модулей сразу (общий ui.module.css + модуль страницы): имя класса ищется во всех. */
export function bindMany(...modules: Record<string, string>[]) {
  return (...names: Array<string | false | null | undefined>): string =>
    names
      .filter((n): n is string => Boolean(n))
      .flatMap((n) => modules.map((m) => m[n]).filter(Boolean))
      .join(' ');
}
