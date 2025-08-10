(function(){
  async function main(){
    const script = document.currentScript;
    const endpoint = script?.dataset?.endpoint;
    const mountId = script?.dataset?.mount || 'x-feed';
    const limit = Number(script?.dataset?.limit || 8);
    if(!endpoint) return console.error('[x-feed] Falta data-endpoint');

    const root = document.getElementById(mountId);
    if(!root) return console.error('[x-feed] No existe #' + mountId);

    try {
      const res = await fetch(endpoint, { cache: 'no-store' });
      const data = await res.json();
      const tweets = (data?.data || []).slice(0, limit);
      root.innerHTML = render(tweets, data?.includes || {});
    } catch (e) {
      root.textContent = 'No se pudo cargar el feed.';
      console.error('[x-feed] Error', e);
    }
  }

  function render(tweets, includes){
    const usersById = new Map((includes.users||[]).map(u=>[u.id,u]));
    const mediaByKey = new Map((includes.media||[]).map(m=>[m.media_key,m]));
    return `
      <div class="x-feed">
        ${tweets.map(t => renderTweet(t, usersById, mediaByKey)).join('')}
      </div>
      <style>
        .x-feed{display:grid;gap:12px}
        .x-card{border:1px solid #e5e7eb;border-radius:14px;padding:14px;background:#fff}
        .x-head{display:flex;align-items:center;gap:10px;margin-bottom:8px}
        .x-ava{width:36px;height:36px;border-radius:50%;object-fit:cover}
        .x-name{font-weight:600}
        .x-user{color:#6b7280;font-size:12px}
        .x-text{white-space:pre-wrap;line-height:1.4;margin:6px 0 10px}
        .x-media{display:grid;gap:8px}
        .x-media img{width:100%;border-radius:12px}
        .x-meta{display:flex;gap:14px;color:#6b7280;font-size:12px}
        .x-link{color:#111827;text-decoration:none}
        .x-link:hover{ text-decoration:underline }
      </style>
    `;
  }

  function renderTweet(t, usersById, mediaByKey){
    const u = usersById.get(t.author_id) || {};
    const name = u.name || 'Usuario';
    const user = '@'+(u.username||'');
    const when = new Date(t.created_at).toLocaleString();

    const mediaKeys = t.attachments?.media_keys || [];
    const medias = mediaKeys.map(k=>mediaByKey.get(k)).filter(Boolean);
    const mediaHtml = medias.length ? `<div class="x-media">${medias.map(m=>renderMedia(m)).join('')}</div>` : '';
    const statusUrl = `https://x.com/${u.username}/status/${t.id}`;

    return `
      <article class="x-card">
        <div class="x-head">
          <img class="x-ava" src="${u.profile_image_url||''}" alt="${name}">
          <div>
            <div class="x-name">${escapeHtml(name)}</div>
            <div class="x-user">${escapeHtml(user)} · ${when}</div>
          </div>
        </div>
        <div class="x-text">${linkify(escapeHtml(t.text||''))}</div>
        ${mediaHtml}
        <div class="x-meta">
          <a class="x-link" href="${statusUrl}" target="_blank" rel="noopener">Ver en X</a>
          <span>❤ ${t.public_metrics?.like_count||0}</span>
          <span>🔁 ${t.public_metrics?.retweet_count||0}</span>
        </div>
      </article>`;
  }

  function renderMedia(m){
    if(m.type === 'photo') return `<img src="${m.url}" alt="${escapeHtml(m.alt_text||'Imagen')}">`;
    if(m.type === 'video' || m.type === 'animated_gif') {
      const poster = m.preview_image_url || '';
      return `<video controls playsinline poster="${poster}"></video>`;
    }
    return '';
  }

  function linkify(text){
    return text
      .replace(/https?:\/\/\S+/g, m => `<a class="x-link" href="${m}" target="_blank" rel="noopener">${m}</a>`)
      .replace(/(^|\s)#(\w+)/g, (m, p1, tag) => `${p1}<a class="x-link" href="https://x.com/hashtag/${tag}" target="_blank">#${tag}</a>`)
      .replace(/(^|\s)@(\w+)/g, (m, p1, u) => `${p1}<a class="x-link" href="https://x.com/${u}" target="_blank">@${u}</a>`);
  }

  function escapeHtml(s){ return (s||'').replace(/[&<>\"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;','\'':'&#39;'}[c])); }

  main();
})();
