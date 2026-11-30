/* Secciones del visor público: News & Intelligence y Documents.
   Muestran solo lo publicado por las empresas; la revisión y la administración quedan en la app local. */
(function () {
  PI.roRefresh = PI.roRefresh || {};
  PI.TOPIC = { results: 'Resultados', investment: 'Inversiones', m_and_a: 'Fusiones y adquisiciones', accident: 'Accidentes',
    environment: 'Regulación ambiental', labor: 'Conflictos laborales', capacity: 'Capacidad', operations: 'Operación',
    market: 'Mercado', management: 'Gobierno corporativo', other: 'Otros' };
  PI.DOCTYPE = { earnings_release: 'Earnings release', interim_report: 'Interim report', presentation: 'Presentación',
    financial_statements: 'Estados financieros', annual_report: 'Annual report', fact_sheet: 'Fact sheet', other: 'Otro' };
  PI.CLASSL = { official_reported: 'Official Reported', calculated: 'Calculated', estimated: 'Estimated', secondary_source: 'Secondary Source' };
  PI.yes = (v) => String(v) === 'True' || v === true;
  PI.rows = (id) => { const d = dash.data(id); return d.status === 'ok' ? d.data : null; };
  PI.pill = (text, tone) => PI.h('span', 'ro-pill ps-' + (tone || 'slate'), text);
  PI.classPill = (c) => PI.pill(PI.CLASSL[c] || c, c === 'calculated' ? 'sky' : c === 'estimated' ? 'amber' : c === 'secondary_source' ? 'violet' : 'slate');
  /* archivo guardado con el visor: en el artefacto /_blob/<id>; en el sitio estático docs/<archivo>.pdf */
  PI.isFile = (u) => /^\/_blob\/[0-9a-f]{32}$/.test(u || '') || /^docs\/[\w.-]+\.pdf$/.test(u || '');
  PI.link = function (url, text, icon) {
    if (!PI.isUrl(url) && !PI.isFile(url)) return PI.h('span', null, text);
    const a = PI.h('a', 'ro-link', text); a.href = url; a.target = '_blank'; a.rel = 'noreferrer';
    if (icon) a.append(PI.icon(icon));
    return a;
  };
  PI.tabs = function (el, items, current, onPick) {
    el.replaceChildren();
    items.forEach(function (it) {
      const b = PI.h('button', it[0] === current ? 'on' : '', it[1]); b.type = 'button';
      b.setAttribute('aria-pressed', it[0] === current ? 'true' : 'false');
      b.onclick = () => onPick(it[0]);
      el.append(b);
    });
  };
  PI.picker = function (el, state, refresh) {
    const emps = PI.emps(); el.replaceChildren(); if (!emps) return;
    const sel = state.sel || emps.map((e) => e.company);
    const head = PI.h('div', 'bm-pick-head'); const links = PI.h('div', 'bm-pick-links');
    const all = PI.h('button', null, 'Todas'); all.type = 'button'; all.onclick = () => { state.sel = null; refresh(); };
    const no = PI.h('button', null, 'Ninguna'); no.type = 'button'; no.onclick = () => { state.sel = []; refresh(); };
    links.append(all, no); head.append(PI.h('span', 'pi-label', 'Empresas (' + sel.length + ')'), links);
    const chips = PI.h('div', 'bm-chips');
    emps.forEach(function (e) {
      const on = sel.indexOf(e.company) >= 0;
      const b = PI.h('button', 'bm-chipbtn' + (on ? ' on' : '')); b.type = 'button'; b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.append(PI.dot(e.color || '#64748b'), e.company);
      b.onclick = () => { state.sel = on ? sel.filter((x) => x !== e.company) : sel.concat([e.company]); refresh(); };
      chips.append(b);
    });
    el.append(head, chips);
  };
  PI.select = function (label, id, options, value, onChange) {
    const w = PI.h('div'); const l = PI.h('label', 'pi-label', label); l.htmlFor = id;
    const s = PI.h('select', 'pi-input'); s.id = id;
    options.forEach((o) => s.append(new Option(o[1], o[0])));
    s.value = value; s.onchange = () => onChange(s.value);
    w.append(l, s); return w;
  };
})();

/* ---------- News & Intelligence ---------- */
(function () {
  const N = PI.nw = { sel: null, topic: '', source: '', q: '' };
  const refresh = PI.roRefresh.news = () => ['nw-picker', 'nw-list'].forEach((n) => dash.draw(n));
  document.querySelectorAll('[data-nw-filter]').forEach(function (el) {
    const k = el.dataset.nwFilter;
    el.addEventListener(el.tagName === 'INPUT' ? 'input' : 'change', () => { N[k] = el.value; dash.draw('nw-list'); });
  });
  N.list = function () {
    const rows = PI.rows('noticias'); if (!rows) return null;
    const q = N.q.trim().toLowerCase();
    return rows.filter((n) => (!N.sel || N.sel.indexOf(n.company) >= 0) && (!N.topic || n.topic === N.topic)
      && (!N.source || n.source_type === N.source) && (!q || (n.title + ' ' + n.summary).toLowerCase().indexOf(q) >= 0));
  };
  N.refresh = refresh;
})();
dash.draw('nw-picker', function (el) { PI.picker(el, PI.nw, PI.nw.refresh); });
dash.draw('nw-list', function (el) {
  el.replaceChildren();
  const N = PI.nw;
  const list = N.list(); if (!list) return;
  if (!list.length) {
    const e = PI.h('div', 'pi-card pi-empty');
    e.append(PI.h('div', 'pi-empty-title', 'Sin noticias para estos filtros'));
    el.append(e); return;
  }
  const grid = PI.h('div', 'nw-grid');
  list.forEach(function (n) {
    const art = PI.h('article', 'pi-card nw-card');
    const meta = PI.h('div', 'nw-meta');
    meta.append(PI.h('span', null, n.published_at), PI.h('span', null, '·'), PI.h('span', null, n.outlet),
      PI.pill(n.source_type === 'official' ? 'Fuente oficial' : 'Fuente secundaria', n.source_type === 'official' ? 'emerald' : 'violet'));
    if (n.company) { const c = PI.h('span'); c.append(PI.dot(PI.color(n.company)), n.company); meta.append(c); }
    const h = PI.h('h3', 'nw-title');
    if (PI.isUrl(n.url)) { const a = PI.h('a', null, n.title + ' '); a.href = n.url; a.target = '_blank'; a.rel = 'noreferrer'; a.append(PI.icon('external-link')); h.append(a); }
    else h.textContent = n.title;
    PI.mark(h, 'noticias', 'title', { id: n.id });
    art.append(meta, h);
    if (n.summary) art.append(PI.h('p', 'nw-sum', n.summary));
    if (n.document) art.append(PI.h('p', 'ro-muted', 'Documento: ' + n.document + (n.page ? ' · p.' + n.page : '')));
    const foot = PI.h('div', 'nw-foot');
    foot.append(PI.pill(PI.TOPIC[n.topic] || n.topic, 'slate'));
    art.append(foot);
    grid.append(art);
  });
  el.append(grid);
});

/* ---------- Documents ---------- */
(function () {
  const D = PI.dc = { company: '', term: '', open: null };
  PI.roRefresh.documents = () => ['dc-company', 'dc-hits', 'dc-list'].forEach((n) => dash.draw(n));
  document.querySelectorAll('[data-dc-form]').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      const i = f.querySelector('[data-dc-q]'); D.term = i ? i.value.trim() : '';
      dash.draw('dc-hits');
    });
  });
  D.docs = () => PI.rows('documentos');
  D.search = function (term, company, limit) {
    const pages = PI.rows('doc_paginas'); const docs = D.docs();
    if (!pages || !docs) return null;
    // mismo orden que la app: fecha de publicación descendente (sin fecha al final), documento y página
    const pub = (d) => d.published_at || '';
    const sorted = docs.slice().sort((a, b) => (pub(a) === pub(b) ? 0 : !pub(a) ? 1 : !pub(b) ? -1 : pub(a) < pub(b) ? 1 : -1) || (a.id - b.id));
    const order = new Map(sorted.map((d, i) => [String(d.id), i]));
    const byId = new Map(docs.map((d) => [String(d.id), d]));
    const t = term.toLowerCase(); const out = [];
    pages.filter((p) => byId.has(String(p.d)) && (!company || byId.get(String(p.d)).company === company) && String(p.t).toLowerCase().indexOf(t) >= 0)
      .sort((a, b) => (order.get(String(a.d)) - order.get(String(b.d))) || (a.p - b.p))
      .slice(0, limit || 50)
      .forEach(function (p) {
        const text = String(p.t); const idx = text.toLowerCase().indexOf(t); const start = Math.max(0, idx - 120);
        out.push({ document_id: p.d, title: byId.get(String(p.d)).title, company: byId.get(String(p.d)).company, page: p.p,
          snippet: (start ? '…' : '') + text.slice(start, idx + t.length + 120).replace(/\n/g, ' ') + '…' });
      });
    return out;
  };
})();
dash.draw('dc-company', function (sel) {
  const emps = PI.emps(); sel.replaceChildren(new Option('Todas', ''));
  (emps || []).forEach((e) => sel.append(new Option(e.company, e.company)));
  sel.value = PI.dc.company;
  sel.onchange = () => { PI.dc.company = sel.value; dash.draw('dc-list'); dash.draw('dc-hits'); };
});
dash.draw('dc-hits', function (el) {
  el.replaceChildren();
  const D = PI.dc; const term = D.term;
  if (!term) return;
  if (term.length < 3) { el.append(PI.h('div', 'ro-muted', 'Escribe al menos 3 caracteres.')); return; }
  const st = dash.data('doc_paginas').status;
  if (st === 'error') { el.append(PI.h('div', 'ro-muted', 'No se pudo cargar el texto de los documentos.')); return; }
  const hits = D.search(term, D.company, 50);
  if (!hits) { el.append(PI.h('div', 'ro-muted', 'Buscando…')); return; }
  el.append(PI.h('div', 'ro-muted', hits.length === 50 ? 'Primeros 50 resultados' : hits.length + ' resultados'));
  hits.forEach(function (h) {
    const w = PI.h('div');
    const t = PI.h('div', 'dc-hit-t', h.title + ' '); t.append(PI.h('span', null, '· p.' + h.page));
    const s = PI.h('div', 'dc-hit-s'); const lo = h.snippet.toLowerCase(); const i = lo.indexOf(term.toLowerCase());
    if (i < 0) s.textContent = h.snippet;
    else s.append(document.createTextNode(h.snippet.slice(0, i)), PI.h('mark', null, h.snippet.slice(i, i + term.length)), document.createTextNode(h.snippet.slice(i + term.length)));
    w.append(t, s); el.append(w);
  });
});
dash.draw('dc-list', function (el) {
  el.replaceChildren();
  const D = PI.dc; const docs = D.docs(); if (!docs) return;
  const list = docs.filter((d) => !D.company || d.company === D.company);
  if (!list.length) { el.append(PI.h('div', 'ro-empty', 'Aún no hay documentos registrados.')); return; }
  list.forEach(function (d) {
    const row = PI.h('div', 'dc-doc');
    const top = PI.h('div', 'dc-doc-top'); top.append(PI.icon('file-text'));
    const main = PI.h('div', 'dc-doc-main');
    main.append(PI.mark(PI.h('div', 'dc-doc-title', d.title), 'documentos', 'title', { id: d.id }));
    main.append(PI.h('div', 'ro-muted', [d.company, PI.DOCTYPE[d.doc_type] || d.doc_type, d.published_at, d.page_count ? d.page_count + ' páginas' : ''].filter(Boolean).join(' · ')));
    top.append(main);
    if (PI.isUrl(d.url)) top.append(PI.link(d.url, 'Original', 'external-link'));
    if (PI.isFile(d.file_url)) { const a = PI.link(d.file_url, 'Copia ', 'paperclip'); if (d.file_note) a.title = d.file_note; top.append(a); }
    else if (d.file_note) { const n = PI.h('span', 'ro-muted', 'Sin copia'); n.title = d.file_note; top.append(n); }
    const open = D.open === String(d.id);
    const tb = PI.h('button', 'ro-linkbtn'); tb.type = 'button'; tb.append(PI.icon('link-2'), ' Trazabilidad ', PI.icon('chevron-down'));
    tb.setAttribute('aria-expanded', open ? 'true' : 'false');
    tb.onclick = () => { D.open = open ? null : String(d.id); dash.draw('dc-list'); };
    top.append(tb); row.append(top);
    if (open) {
      const box = PI.h('div', 'dc-links'); const r = PI.h('div', 'dc-links-row');
      const items = [['metric_values', 'datos'], ['definitions', 'definiciones'], ['shutdowns', 'paradas'], ['facilities', 'plantas'],
        ['projects', 'proyectos'], ['project_updates', 'actualizaciones de proyectos'], ['news', 'noticias']];
      let any = false;
      items.forEach(function (it) {
        if (+d[it[0]] > 0) { any = true; const s = PI.h('span'); s.append(PI.mark(PI.h('strong', null, d[it[0]]), 'documentos', it[0], { id: d.id }), ' ' + it[1]); r.append(s); }
      });
      if (!any) r.append(PI.h('span', 'ro-muted', 'Ningún dato de la base cita este documento todavía.'));
      box.append(r);
      if (d.values_by_page) box.append(PI.h('div', 'ro-muted', 'Datos por página: ' + d.values_by_page));
      box.append(PI.h('div', 'ro-muted', +d.pages_with_text ? 'Texto disponible en ' + d.pages_with_text + ' páginas (buscable arriba)' : 'Sin texto extraído'));
      if (d.file_note) box.append(PI.h('div', 'ro-muted', d.file_note + '.'));
      row.append(box);
    }
    el.append(row);
  });
});
