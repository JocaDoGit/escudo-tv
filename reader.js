chrome.storage.local.get(['readerData'], ({ readerData }) => {
  if (!readerData) return;
  document.title = readerData.title + ' — Modo leitura';
  document.getElementById('title').textContent = readerData.title;
  const a = document.getElementById('src');
  a.href = readerData.url;
  a.textContent = readerData.url;

  // Monta o conteúdo num documento inerte e limpa de novo antes de inserir
  const doc = new DOMParser().parseFromString(readerData.html, 'text/html');
  doc.querySelectorAll('script, iframe, object, embed, style, link, form').forEach((n) => n.remove());
  doc.querySelectorAll('*').forEach((n) => {
    [...n.attributes].forEach((attr) => { if (/^on/i.test(attr.name)) n.removeAttribute(attr.name); });
  });
  // Remove blocos vazios que sobraram dos anúncios
  doc.querySelectorAll('div, section, span, p').forEach((n) => {
    if (!n.textContent.trim() && !n.querySelector('img, video, picture')) n.remove();
  });
  const content = document.getElementById('content');
  content.append(...doc.body.childNodes);
  content.querySelectorAll('a').forEach((link) => { link.target = '_blank'; link.rel = 'noopener noreferrer'; });
});
