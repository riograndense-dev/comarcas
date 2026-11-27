import { useEffect, useState } from 'react'
import { carregarLogo } from '../services/comissao'

/**
 * A rota da logo exige login e <img src> nao envia Authorization:
 * busca com o cliente autenticado e devolve um blob URL (cacheado por imagem_url).
 * null -> mostrar placeholder.
 */
export function useLogoMarca(imagemUrl) {
  const [src, setSrc] = useState({ url: null, para: null })
  useEffect(() => {
    if (!imagemUrl) return
    let ativo = true
    carregarLogo(imagemUrl).then((url) => ativo && setSrc({ url, para: imagemUrl }))
    return () => {
      ativo = false
    }
  }, [imagemUrl])
  return imagemUrl && src.para === imagemUrl ? src.url : null
}
