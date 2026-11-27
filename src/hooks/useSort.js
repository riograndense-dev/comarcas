import { useState } from 'react'

/** Estado de ordenacao de tabela + props prontas para <Th {...th('CAMPO')}>. */
export function useSort(key, dir = 'desc') {
  const [sort, setSort] = useState({ key, dir })
  const th = (k) => ({
    onClick: () => setSort((s) => ({ key: k, dir: s.key === k && s.dir === 'desc' ? 'asc' : 'desc' })),
    active: sort.key === k,
    dir: sort.dir,
  })
  return [sort, th]
}
