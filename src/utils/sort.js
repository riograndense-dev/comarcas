/** Ordena linhas pelo estado de useSort(). */
export function sortRows(rows, { key, dir }, get = (r, k) => r[k]) {
  const m = dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const x = get(a, key)
    const y = get(b, key)
    if (typeof x === 'string' || typeof y === 'string') return String(x ?? '').localeCompare(String(y ?? ''), 'pt-BR', { numeric: true }) * m
    return ((x ?? -Infinity) - (y ?? -Infinity)) * m
  })
}
