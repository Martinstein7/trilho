// Reconhecimento de links de vídeo do YouTube e tipo de material.

export function youtubeId(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\.|^m\.|^music\./, '');
    let id = null;
    if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
    else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (u.pathname === '/watch') id = u.searchParams.get('v');
      else {
        const m = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/?#]+)/);
        if (m) id = m[1];
      }
    }
    return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

export function embedUrl(id) {
  return `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1`;
}

export function watchUrl(id) {
  return `https://www.youtube.com/watch?v=${id}`;
}

export function guessType(url) {
  if (youtubeId(url)) return 'video';
  if (/\.pdf($|[?#])/i.test(url)) return 'pdf';
  return 'article';
}

export const TYPE_LABEL = { video: 'Vídeo', article: 'Artigo', pdf: 'PDF', link: 'Link', text: 'Texto' };
