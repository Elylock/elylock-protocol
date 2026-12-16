/** Update document <title> and social meta tags client-side (crawlers get the server-rendered version from functions/proof). */
export function setMeta(opts: { title: string; description?: string; image?: string; url?: string }) {
  document.title = opts.title
  const set = (attr: 'name' | 'property', key: string, content?: string) => {
    if (!content) return
    let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`)
    if (!el) {
      el = document.createElement('meta')
      el.setAttribute(attr, key)
      document.head.appendChild(el)
    }
    el.setAttribute('content', content)
  }
  set('property', 'og:title', opts.title)
  set('name', 'twitter:title', opts.title)
  set('name', 'description', opts.description)
  set('property', 'og:description', opts.description)
  set('name', 'twitter:description', opts.description)
  set('property', 'og:image', opts.image)
  set('name', 'twitter:image', opts.image)
  set('property', 'og:url', opts.url)
}

export const DEFAULT_TITLE = 'ELYLOCK | Token Locker for Elysium Chain'
export const DEFAULT_DESC = 'Lock tokens. Prove it. The token locker infrastructure of Elysium chain.'
