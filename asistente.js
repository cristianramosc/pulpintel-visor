/* Asistente sin IA de la copia publicada.
   Es la misma lógica de backend/app/assistant (rules.py, tools.py, verify.py) pasada a JavaScript:
   interpreta la pregunta con reglas, consulta los datos de la copia y arma el texto SOLO con esos datos.
   Si cambian las reglas de la app, hay que actualizar este archivo. */
(function () {
  const A = PI.as = { turns: [] };
  const NUMBERS = { un: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, doce: 12, dieciseis: 16, veinte: 20 };
  const METRICS = [
    [/apalancamiento|leverage|deuda\s+(?:financiera\s+)?neta\s*(?:\/|sobre)\s*(?:el\s+)?ebitda|net\s+debt\s*\/\s*ebitda/, 'net_debt_to_ebitda'],
    [/margen\s+(?:ebitda\s+)?ajustad|adjusted\s+ebitda\s+margin|margen\s+ebitda|margen/, 'adjusted_ebitda_margin'],
    [/ebitda\s+(?:reportado|sin ajustar|no ajustado)/, 'ebitda'],
    [/comparable\s+ebitda/, 'comparable_ebitda'],
    [/ebitda/, 'adjusted_ebitda'],
    [/deuda\s+(?:financiera\s+)?neta|net\s+debt/, 'net_financial_debt'],
    [/capex|inversion(?:es)?\s+en\s+activo|capital\s+expenditure/, 'capex'],
    [/ventas\s+de\s+celulosa|volumen(?:es)?\s+de\s+venta|pulp\s+sales/, 'pulp_sales'],
    [/ingresos|ventas|revenue|net\s+sales/, 'revenue'],
    [/produccion\s+de\s+papel|paper\s+production/, 'paper_production'],
    [/produccion\s+de\s+packaging/, 'packaging_production'],
    [/produccion|production/, 'pulp_production'],
    [/(?:cash\s*cost|costo\s+caja).*(?:fibra larga|bskp)|(?:fibra larga|bskp).*(?:cash\s*cost|costo\s+caja)/, 'pulp_cash_cost_bskp'],
    [/cash\s*cost|costo\s+caja/, 'pulp_cash_cost'],
    [/precio/, 'pulp_avg_price'],
    [/utilizacion|capacity utilization/, 'capacity_utilization'],
    [/capacidad\s+instalada/, 'pulp_capacity'],
    [/activos?\s+totales|total\s+assets/, 'total_assets'],
    [/pasivos?\s+totales|total\s+liabilities/, 'total_liabilities'],
    [/patrimonio|total\s+equity/, 'total_equity']
  ];
  const COUNTRIES = [['brasil', 'BR'], ['brazil', 'BR'], ['chile', 'CL'], ['mexico', 'MX'], ['uruguay', 'UY'], ['argentina', 'AR'],
    ['finlandia', 'FI'], ['suecia', 'SE'], ['estados unidos', 'US'], ['portugal', 'PT']];
  const COUNTRY = { CL: 'Chile', BR: 'Brasil', MX: 'México', UY: 'Uruguay', AR: 'Argentina', CO: 'Colombia', US: 'Estados Unidos', CA: 'Canadá', FI: 'Finlandia', SE: 'Suecia', PT: 'Portugal', IE: 'Irlanda', ES: 'España', FR: 'Francia', DE: 'Alemania', IT: 'Italia', AT: 'Austria', BE: 'Bélgica', NL: 'Países Bajos', GB: 'Reino Unido', PL: 'Polonia', CZ: 'Chequia', HR: 'Croacia', RO: 'Rumania', RS: 'Serbia', MA: 'Marruecos', CN: 'China', IN: 'India' };
  const STATUS_ES = { announced: 'anunciado', under_study: 'en estudio', permitting: 'en tramitación ambiental', approved: 'aprobado',
    under_construction: 'en construcción', commissioning: 'en puesta en marcha', completed: 'completado', cancelled: 'cancelado', on_hold: 'en pausa' };
  const PRODUCTS = [['celulosa', 'celulos'], ['pulp', 'celulos'], ['mdf', 'MDF'], ['osb', 'OSB'], ['tissue', 'tissue'], ['fluff', 'fluff'], ['papel', 'papel'], ['paneles', 'panel']];
  const HELP = 'No entendí la pregunta. Ejemplos: «Compara el EBITDA de CMPC, ARAUCO y Suzano durante los últimos ocho trimestres», ' +
    '«¿Qué empresa presenta el mayor margen EBITDA?», «¿Cuáles son los proyectos de celulosa en Brasil?», ' +
    '«¿Cómo evolucionó la producción de CMPC?», «Busca \'Licencia Previa\'», «¿Qué datos hay?».';
  A.EXAMPLES = ['Compara el EBITDA de CMPC, ARAUCO y Suzano durante los últimos ocho trimestres.', '¿Qué empresa presenta el mayor margen EBITDA?',
    '¿Cuáles son los principales proyectos de celulosa en Brasil?', '¿Cómo evolucionó la producción de UPM?', '¿Cuál es el costo caja de fibra larga de CMPC?',
    '¿Qué empresa tiene el mayor apalancamiento?', 'Busca \'Licencia Previa\''];
  const COLORS = ['#2563eb', '#059669', '#d97706', '#7c3aed', '#0891b2', '#be123c', '#4f46e5'];
  A.COLORS = COLORS;

  const norm = (t) => String(t).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /* Formato chileno: 1.105,0 (como fmt() de rules.py, con separador de miles también en números de 4 cifras) */
  const fmt = A.fmt = function (v, dec) {
    if (dec == null) dec = 1;
    const neg = v < 0; const s = Math.abs(v).toFixed(dec); const parts = s.split('.');
    const int = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (neg ? '-' : '') + int + (parts[1] ? ',' + parts[1] : '');
  };
  /* format(x, 'g') de Python: 6 cifras significativas, sin ceros sobrantes */
  const pyG = function (x) {
    x = Number(x); if (x === 0) return '0';
    const e = Math.floor(Math.log10(Math.abs(x)));
    if (e < -4 || e >= 6) {
      const p = x.toExponential(5).split('e'); const m = p[0].replace(/\.?0+$/, '');
      let d = p[1].replace(/^[+-]/, ''); if (d.length < 2) d = '0' + d;
      return m + 'e' + (p[1][0] === '-' ? '-' : '+') + d;
    }
    const s = x.toPrecision(6); return s.indexOf('.') >= 0 ? s.replace(/\.?0+$/, '') : s;
  };
  const round = (v, unit) => (v == null ? null : (unit === '%' || Math.abs(v) < 100) ? Math.round(v * 10) / 10 : Math.round(v));
  const shift = (p, n) => PI.shiftQ(p, n);

  function findCompanies(q, comps) {
    const found = [];
    comps.forEach(function (c) {
      const aliases = [...new Set([norm(c.company), String(c.slug).replace(/-/g, ' ')])];
      for (const al of aliases) { const m = new RegExp('\\b' + esc(al) + '\\b').exec(q); if (m) { found.push([m.index, c.company]); break; } }
    });
    return found.sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  }
  function findQuarters(q) {
    let m = /ultim[oa]s?\s+(\d+|\w+)\s+(trimestres|quarters|periodos)/.exec(q);
    if (m) return /^\d+$/.test(m[1]) ? +m[1] : (NUMBERS[m[1]] || null);
    m = /ultim[oa]s?\s+(\d+|\w+)\s+anos/.exec(q);
    if (m) { const n = /^\d+$/.test(m[1]) ? +m[1] : NUMBERS[m[1]]; return n ? n * 4 : null; }
    if (/ultimo\s+ano/.test(q)) return 4;
    return null;
  }
  A.plan = function (question, comps) {
    const q = norm(question);
    const cs = findCompanies(q, comps);
    const mm = METRICS.find((x) => x[0].test(q)); const metric = mm ? mm[1] : null;
    const cc = COUNTRIES.find((x) => new RegExp('\\b' + x[0] + '\\b').test(q)); const country = cc ? cc[1] : null;
    const pp = PRODUCTS.find((x) => new RegExp('\\b' + x[0] + '\\b').test(q)); const product = pp ? pp[1] : null;
    const understood = [];
    if (cs.length) understood.push('empresas: ' + cs.join(', '));
    if (country) understood.push('país: ' + country);
    const clean = (o) => { const r = {}; Object.keys(o).forEach((k) => { if (o[k]) r[k] = o[k]; }); return r; };
    if (/\bproyecto|inversion(?:es)?\b(?!\s+en\s+activo)|expansion|nueva planta|nueva linea/.test(q) && !/capex/.test(q))
      return { intent: 'list_projects', args: clean({ country, product, company: cs.length === 1 ? cs[0] : null }), understood: understood.concat(product ? ['producto: ' + product] : []) };
    if (/\bplantas?\b|\bfabricas?\b|\bmills?\b|instalaciones/.test(q))
      return { intent: 'list_facilities', args: clean({ country, company: cs.length === 1 ? cs[0] : null }), understood };
    if (/noticia|news|que paso|novedad/.test(q))
      return { intent: 'search_news', args: clean({ company: cs.length === 1 ? cs[0] : null }), understood };
    const sm = /(?:busca|buscar|donde (?:se )?(?:dice|menciona)|menciona)\s+["“']?([^"”'?]{3,60})/i.exec(question);
    if (sm) return { intent: 'search_documents', args: Object.assign({ query: sm[1].trim() }, cs.length === 1 ? { company: cs[0] } : {}), understood };
    if (metric) {
      understood.push('indicador: ' + metric);
      if (/\bmayor|\bmenor|\bmas alt|\bmas baj|\bmejor|\bpeor|ranking|lider|quien tiene|que empresa/.test(q) && cs.length !== 1)
        return { intent: 'rank_metric', args: Object.assign({ metric }, cs.length ? { companies: cs } : {}), understood };
      const n = findQuarters(q) || (/evolucion|evoluciono|tendencia|historic|histori/.test(q) ? 8 : cs.length !== 1 ? 4 : 8);
      understood.push('trimestres: ' + n);
      return { intent: 'compare_metric', args: { metric, companies: cs.length ? cs : null, last_quarters: n }, understood };
    }
    if (/que datos|que empresas|que indicadores|catalogo|cobertura/.test(q)) return { intent: 'catalog', args: {}, understood };
    return { intent: 'unknown', args: {}, understood };
  };

  /* ---------- Herramientas (sobre los datos de la copia) ---------- */
  const T = {};
  const need = { compare_metric: ['valores', 'indicadores', 'empresas', 'notas', 'metricas', 'cifras'], rank_metric: ['valores', 'indicadores', 'empresas', 'notas', 'metricas', 'cifras'],
    list_projects: ['proyectos', 'empresas'], list_facilities: ['plantas', 'empresas'], search_news: ['noticias', 'empresas'],
    search_documents: ['doc_paginas', 'documentos', 'empresas'], catalog: ['metricas', 'empresas', 'cifras'] };
  A.need = need;
  function companies(names) {
    const all = PI.rows('empresas');
    if (!names || !names.length) return all;
    const out = [], unknown = [];
    names.forEach(function (n) { const k = String(n).trim().toLowerCase(); const c = all.find((x) => k === x.slug || k === x.company.toLowerCase()); if (c) out.push(c); else unknown.push(n); });
    if (unknown.length) throw new Error('Empresas desconocidas: ' + unknown.join(', '));
    return out;
  }
  const latestLabel = () => (PI.rows('cifras') || []).reduce((m, r) => (r.calendar > m ? r.calendar : m), '') || null;
  T.compare_metric = function (args) {
    const metric = args.metric; const last = args.last_quarters || 8;
    const mdef = PI.rows('metricas').find((m) => m.code === metric);
    if (!mdef) throw new Error("Indicador '" + metric + "' no existe");
    const ind = PI.inds().get(metric);
    const comps = companies(args.companies);
    const end = latestLabel();
    if (!end) return { data: { metric: mdef.name, series: {} }, blocks: [], sources: [], missing: ['La base no tiene datos reales todavía.'] };
    const start = shift(end, -(Math.max(1, Math.min(last, 40)) - 1));
    const unit = ind ? ind.unit : mdef.unit;
    const vals = PI.vals() || [];
    const series = comps.map((c) => ({ company: c.company, color: c.color, points: vals.filter((r) => r.metric === metric && r.company === c.company && r.period >= start && r.period <= end).sort((a, b) => (a.period < b.period ? -1 : 1)) }));
    const withData = series.filter((s) => s.points.length); const without = series.filter((s) => !s.points.length).map((s) => s.company);
    const missing = without.length ? ['Sin datos de ' + mdef.name + ' entre ' + start + ' y ' + end + ' para: ' + without.join(', ') + '.'] : [];
    (PI.rows('notas') || []).filter((n) => n.type === 'warning' && n.metric === metric).forEach((n) => { if (missing.indexOf(n.text) < 0) missing.push(n.text); });
    const periods = PI.quarters(start, end).filter((p) => withData.some((s) => s.points.some((x) => x.period === p)));
    const rows = withData.map((s) => { const by = new Map(s.points.map((x) => [x.period, x])); return [s.company].concat(periods.map((p) => (by.has(p) ? round(by.get(p).value, unit) : null))); });
    const latest = {};
    withData.forEach((s) => { const p = s.points[s.points.length - 1]; latest[s.company] = { period: p.period, value: round(p.value, unit), yoy: p.yoy, qoq: p.qoq }; });
    const ser = {}; withData.forEach((s) => { ser[s.company] = {}; s.points.forEach((p) => { ser[s.company][p.period] = round(p.value, unit); }); });
    const data = { metric: mdef.name, unit, periods, series: ser, latest, growth_unit: ind ? ind.growth_unit : '%',
      definitions: (PI.rows('notas') || []).filter((n) => n.type === 'definition' && n.metric === metric && comps.some((c) => c.company === n.company)).map((n) => n.company + ': ' + n.text),
      calculated_points: withData.reduce((a, s) => a + s.points.filter((p) => p.data_class === 'calculated').length, 0),
      pending_review_points: withData.reduce((a, s) => a + s.points.filter((p) => p.validation_status === 'pending_review').length, 0) };
    const blocks = [];
    if (withData.length) {
      blocks.push({ type: 'chart', kind: 'line', title: mdef.name + ' (' + unit + ')', unit, periods,
        series: withData.map((s) => ({ name: s.company, color: s.color, values: periods.map((p) => { const x = s.points.find((y) => y.period === p); return x ? x.value : null; }) })) });
      blocks.push({ type: 'table', title: mdef.name + ' por trimestre (' + unit + ')', columns: ['Empresa'].concat(periods), rows });
    }
    const seen = new Set(), sources = [];
    withData.forEach((s) => s.points.forEach(function (p) {
      const k = [s.company, p.document, p.page, p.source].join('|'); if (seen.has(k)) return; seen.add(k);
      sources.push({ company: s.company, period: p.period, document: p.document || null, page: p.page || null, source: p.source || null, data_class: p.data_class, validation_status: p.validation_status });
    }));
    return { data, blocks, sources, missing };
  };
  T.rank_metric = function (args) {
    const mdef = PI.rows('metricas').find((m) => m.code === args.metric);
    if (!mdef) throw new Error("Indicador '" + args.metric + "' no existe");
    const hib = PI.yes(mdef.higher_is_better);
    const res = T.compare_metric({ metric: args.metric, companies: args.companies, last_quarters: 4 });
    const latest = res.data.latest || {};
    const order = Object.keys(latest).map((k) => [k, latest[k]]).sort((a, b) => ((a[1].value == null) - (b[1].value == null)) || (hib ? (b[1].value || 0) - (a[1].value || 0) : (a[1].value || 0) - (b[1].value || 0)));
    const rows = order.map((kv, i) => [i + 1, kv[0], kv[1].period, kv[1].value]);
    const missing = res.missing.slice();
    if (new Set(order.map((kv) => kv[1].period)).size > 1) missing.push('Las empresas no tienen todas el mismo último trimestre: se compara el último disponible de cada una.');
    const blocks = rows.length ? [
      { type: 'chart', kind: 'bar', title: 'Ranking — ' + mdef.name + ' (' + res.data.unit + ')', unit: res.data.unit, categories: rows.map((r) => r[1]), values: rows.map((r) => r[3]), colors: rows.map((r) => PI.color(r[1])) },
      { type: 'table', title: 'Ranking — ' + mdef.name, columns: ['#', 'Empresa', 'Período', res.data.unit], rows }] : [];
    return { data: { metric: mdef.name, unit: res.data.unit, higher_is_better: hib, ranking: rows.map((r) => ({ company: r[1], period: r[2], value: r[3] })), definitions: res.data.definitions || [] },
      blocks, sources: res.sources, missing };
  };
  T.list_projects = function (args) {
    const all = PI.rows('proyectos');
    let ps = all.filter((p) => (!args.country || p.country === String(args.country).toUpperCase())
      && (!args.product || (p.products + ' ' + p.name).toLowerCase().indexOf(String(args.product).toLowerCase()) >= 0)
      && (!args.company || p.company === companies([args.company])[0].company) && (!args.status || p.status === args.status));
    const f = { t_y: 1e-6, kt_y: 1e-3, mt_y: 1 };
    const tons = (p) => (p.added_capacity && f[p.added_capacity_unit_code] ? (+p.added_capacity) * f[p.added_capacity_unit_code] : 0);
    ps = ps.slice().sort((a, b) => (tons(b) - tons(a)) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    const capex = (p) => (p.capex ? p.capex_currency + ' ' + pyG(p.capex) + ' ' + (p.capex_unit_code === 'ccy_bn' ? 'bn' : 'm') : null);
    const cap = (p) => (p.added_capacity ? pyG(p.added_capacity) + ' ' + p.added_capacity_unit : null);
    const rows = ps.map((p) => [p.name, p.company, COUNTRY[p.country] || p.country, p.status, p.progress_pct !== '' ? +p.progress_pct : null, capex(p), cap(p), p.expected_startup_label || null, p.last_update || null]);
    const missing = rows.length ? [] : ['No hay proyectos registrados que cumplan esos criterios.'];
    ps.filter((p) => !p.capex).forEach((p) => missing.push(p.name + ': CAPEX no publicado en las fuentes registradas.'));
    return { data: { projects: rows.map((r) => ({ name: r[0], company: r[1], country: r[2], status: r[3], progress_pct: r[4], capex: r[5], added_capacity: r[6], startup: r[7], as_of: r[8] })) },
      blocks: rows.length ? [{ type: 'table', title: 'Proyectos de inversión', columns: ['Proyecto', 'Empresa', 'País', 'Estado', 'Avance %', 'CAPEX', 'Capacidad adicional', 'Puesta en marcha', 'Información al'], rows }] : [],
      sources: ps.map((p) => ({ company: p.company, project: p.name, document: p.document || null, page: p.page || null, source: p.source_url || null, validation_status: p.validation_status })), missing };
  };
  T.list_facilities = function (args) {
    const emps = PI.rows('empresas'); const ord = new Map(emps.map((e, i) => [e.company, i]));
    const fs = PI.rows('plantas').filter((f) => (!args.company || f.company === companies([args.company])[0].company) && (!args.country || f.country === String(args.country).toUpperCase())
      && (!args.facility_type || f.facility_type === args.facility_type))
      .slice().sort((a, b) => (ord.get(a.company) - ord.get(b.company)) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    const rows = fs.map((f) => [f.name, f.company, f.facility_type, COUNTRY[f.country] || f.country, f.city || f.region || null, f.capacity ? pyG(f.capacity) + ' ' + f.capacity_unit : null, f.status]);
    return { data: { facilities: rows.map((r) => ({ name: r[0], company: r[1], type: r[2], country: r[3], location: r[4], capacity: r[5], status: r[6] })) },
      blocks: rows.length ? [{ type: 'table', title: 'Plantas', columns: ['Planta', 'Empresa', 'Tipo', 'País', 'Ubicación', 'Capacidad', 'Estado'], rows }] : [],
      sources: fs.map((f) => ({ company: f.company, facility: f.name, source: f.source_url || f.location_source || null, page: f.page || null })),
      missing: rows.length ? [] : ['No hay plantas registradas con esos criterios.'] };
  };
  T.search_news = function (args) {
    const q = args.query ? String(args.query).toLowerCase() : '';
    const items = PI.rows('noticias').filter((n) => (!args.company || n.company === companies([args.company])[0].company)
      && (!args.topic || n.topic === args.topic) && (!q || (n.title + ' ' + n.summary).toLowerCase().indexOf(q) >= 0))
      .slice().sort((a, b) => (a.published_at < b.published_at ? 1 : a.published_at > b.published_at ? -1 : (+a.id - +b.id))).slice(0, args.limit || 10);
    const rows = items.map((n) => [n.published_at, n.company || '—', n.title, n.outlet, n.source_type === 'official' ? 'oficial' : 'secundaria']);
    return { data: { news: rows.map((r, i) => ({ date: r[0], company: r[1], title: r[2], outlet: r[3], source_type: r[4], summary: items[i].summary })) },
      blocks: rows.length ? [{ type: 'table', title: 'Noticias', columns: ['Fecha', 'Empresa', 'Título', 'Medio', 'Fuente'], rows }] : [],
      sources: items.map((n) => ({ title: n.title, outlet: n.outlet, url: n.url || null, page: n.page || null })),
      missing: rows.length ? [] : ['No hay noticias que coincidan.'] };
  };
  T.search_documents = function (args) {
    const company = args.company ? companies([args.company])[0].company : '';
    const hits = PI.dc.search(String(args.query), company, 8) || [];
    return { data: { hits: hits.map((h) => ({ document: h.title, page: h.page, snippet: h.snippet.slice(0, 300) })) },
      blocks: hits.length ? [{ type: 'table', title: "Menciones de '" + args.query + "' en documentos", columns: ['Documento', 'Página', 'Extracto'], rows: hits.map((h) => [h.title, h.page, h.snippet.slice(0, 240)]) }] : [],
      sources: hits.map((h) => ({ document: h.title, page: h.page })),
      missing: hits.length ? [] : ["'" + args.query + "' no aparece en el texto de los documentos registrados."] };
  };
  T.catalog = function () {
    const counts = {}; (PI.rows('cifras') || []).forEach((v) => { counts[v.company] = (counts[v.company] || 0) + 1; });
    return { data: { metrics: PI.rows('metricas').map((m) => ({ code: m.code, name: m.name, kind: m.kind })),
      companies: PI.rows('empresas').map((c) => ({ name: c.company, slug: c.slug, data_points: counts[c.company] || 0 })), latest_quarter: latestLabel() }, blocks: [], sources: [], missing: [] };
  };

  /* ---------- Texto de la respuesta (solo con los datos de la herramienta) ---------- */
  const gsuf = (u) => (u === 'pp' ? ' pp' : u === 'x' ? 'x' : '%');
  function explainCore(plan, d) {
    if (plan.intent === 'compare_metric') {
      const latest = d.latest || {}; const names = Object.keys(latest);
      if (!names.length) return 'No encontré datos de ' + d.metric + ' para lo que preguntaste.';
      const unit = d.unit;
      const parts = names.map(function (comp) {
        const v = latest[comp]; const g = [];
        if (v.qoq != null) g.push((v.qoq >= 0 ? '+' : '') + fmt(v.qoq) + gsuf(d.growth_unit) + ' vs. trimestre anterior');
        if (v.yoy != null) g.push((v.yoy >= 0 ? '+' : '') + fmt(v.yoy) + gsuf(d.growth_unit) + ' interanual');
        return comp + ': ' + fmt(v.value) + ' ' + unit + ' en ' + v.period + (g.length ? ' (' + g.join(', ') + ')' : '');
      });
      const n = d.periods.filter((per) => Object.keys(d.series).some((c) => per in d.series[c])).length;
      let txt = d.metric + ' — último dato disponible de cada empresa: ' + parts.join('; ') + '.';
      if (names.length > 1) { const top = names.reduce((a, b) => (latest[b].value > latest[a].value ? b : a)); txt += ' El mayor valor es el de ' + top + '.'; }
      txt += ' La serie en ' + unit + ' tiene ' + n + ' trimestre' + (n !== 1 ? 's' : '') + ' con datos.';
      txt += ' Las variaciones se calculan en la moneda de reporte, sin efecto del tipo de cambio.';
      if (d.calculated_points) txt += ' ' + d.calculated_points + ' valores son calculados por la app (no reportados).';
      if (d.pending_review_points) txt += ' ' + d.pending_review_points + ' valores están pendientes de revisión.';
      return txt;
    }
    if (plan.intent === 'rank_metric') {
      const r = d.ranking;
      if (!r.length) return 'No hay datos de ' + d.metric + ' para armar un ranking.';
      return 'Según el último trimestre disponible, ' + (d.higher_is_better ? 'el mayor' : 'el más favorable (menor)') + ' ' + d.metric + ' es el de ' + r[0].company +
        ' (' + fmt(r[0].value) + ' ' + d.unit + ', ' + r[0].period + '). Orden completo: ' + r.map((x, i) => (i + 1) + ') ' + x.company + ' ' + fmt(x.value)).join(', ') + '.' +
        ' Solo ' + r.length + ' empresas tienen este dato cargado.';
    }
    if (plan.intent === 'list_projects') {
      const ps = d.projects;
      if (!ps.length) return 'No hay proyectos registrados con esos criterios.';
      let txt = 'Hay ' + ps.length + ' proyecto' + (ps.length !== 1 ? 's' : '') + ' registrados con esos criterios. ';
      const tops = ps.filter((p) => p.added_capacity).slice(0, 3);
      if (tops.length) txt += 'Con capacidad publicada: ' + tops.map((p) => p.name + ' (' + p.company + '): ' + p.added_capacity + ', ' + (STATUS_ES[p.status] || p.status) +
        (p.progress_pct != null ? ', ' + pyG(p.progress_pct) + '% de avance' : '') + (p.startup ? ', puesta en marcha ' + p.startup : '')).join('; ') + '. ';
      const others = ps.filter((p) => !p.added_capacity).map((p) => p.name);
      if (others.length) txt += 'Sin capacidad publicada: ' + others.join(', ') + '.';
      return txt.trim();
    }
    if (plan.intent === 'list_facilities') return d.facilities.length ? 'Hay ' + d.facilities.length + ' plantas registradas con esos criterios.' : 'No hay plantas registradas con esos criterios.';
    if (plan.intent === 'search_news') { const ns = d.news; return ns.length ? 'Encontré ' + ns.length + ' noticias; la más reciente: «' + ns[0].title + '» (' + ns[0].date + ', fuente ' + ns[0].source_type + ').' : 'No hay noticias que coincidan.'; }
    if (plan.intent === 'search_documents') { const hs = d.hits; return hs.length ? 'El texto aparece en ' + hs.length + ' páginas de los documentos; la primera: ' + hs[0].document + ', p.' + hs[0].page + '.' : 'No aparece en los documentos registrados.'; }
    if (plan.intent === 'catalog') {
      return 'La base tiene datos reales de ' + d.companies.filter((c) => c.data_points).map((c) => c.name).join(', ') + ' (último trimestre ' + d.latest_quarter + '). ' +
        'Indicadores disponibles: ' + d.metrics.slice(0, 12).map((m) => m.name).join(', ') + '…';
    }
    return '';
  }
  function explain(plan, res, question) {
    const nq = norm(question || '');
    let note = '';
    if ((plan.args.metric === 'adjusted_ebitda' || plan.args.metric === 'adjusted_ebitda_margin') && nq.indexOf('ajustad') < 0 && nq.indexOf('adjusted') < 0)
      note = ' Nota: interpreté «EBITDA» como EBITDA ajustado, que es lo que reportan estas empresas; cada una lo define distinto (ver definiciones).';
    return explainCore(plan, res.data) + note;
  }

  /* ---------- Verificación: todo número del texto debe estar en los datos consultados ---------- */
  const NUM = /(?<![\w.])[-+]?\d{1,3}(?:[.,\s]\d{3})*(?:[.,]\d+)?(?![\w])|(?<![\w.])[-+]?\d+(?:[.,]\d+)?(?![\w])/g;
  function parse(tok) {
    let t = tok.replace(/\s/g, '').replace(/^\+/, '');
    if (t.indexOf(',') >= 0 && t.indexOf('.') >= 0) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
    else if (t.indexOf(',') >= 0) t = /^-?\d{1,3}(,\d{3})+$/.test(t) ? t.replace(/,/g, '') : t.replace(',', '.');
    else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
    const v = Number(t); return Number.isFinite(v) ? v : null;
  }
  function flatten(obj, out) {
    if (obj == null || typeof obj === 'boolean') return;
    if (typeof obj === 'number') out.push(obj);
    else if (typeof obj === 'string') { for (const m of obj.matchAll(NUM)) { const v = parse(m[0]); if (v != null) out.push(v); } }
    else if (Array.isArray(obj)) obj.forEach((v) => flatten(v, out));
    else if (typeof obj === 'object') Object.keys(obj).forEach((k) => { flatten(k, out); flatten(obj[k], out); });
  }
  function unverified(text, toolData) {
    const known = []; flatten(toolData, known); const bad = [];
    for (const m of text.matchAll(NUM)) {
      const tok = m[0]; const v = parse(tok); if (v == null) continue;
      const cand = [v, Math.abs(v)];
      if (/^-?\d{1,3}\.\d{3}$/.test(tok.replace(/^\+/, ''))) cand.push(parseFloat(tok.replace(/^\+/, '')));
      if (cand.some((c) => c >= 1990 && c <= 2100 && Number.isInteger(c)) || (Math.abs(v) <= 12 && Number.isInteger(v))) continue;
      if (!cand.some((c) => known.some((k) => Math.abs(c - k) <= Math.max(0.051, Math.abs(k) * 0.0005)))) bad.push(tok);
    }
    return bad;
  }

  /* ---------- Pregunta → respuesta ---------- */
  A.ready = (names) => names.every((id) => dash.data(id).status === 'ok');
  A.answer = function (question) {
    const t0 = performance.now();
    const comps = PI.rows('empresas') || [];
    const p = A.plan(question, comps);
    const base = { question, provider: 'none', blocks: [], sources: [], missing: [], unverified: [], tool_calls: [], notes: [] };
    if (p.intent === 'unknown') return Object.assign(base, { answer: HELP, elapsed_ms: Math.round(performance.now() - t0) });
    if (!A.ready(need[p.intent])) return null;
    let r;
    try { r = T[p.intent](p.args); } catch (e) { return Object.assign(base, { error: e.message }); }
    const text = explain(p, r, question);
    const notes = p.understood.length ? ['Interpreté: ' + p.understood.join('; ') + '.'] : [];
    const seen = new Set(); const sources = [];
    r.sources.forEach((s) => { const k = JSON.stringify(s); if (!seen.has(k)) { seen.add(k); sources.push(s); } });
    return Object.assign(base, { answer: text || 'No obtuve una respuesta.', blocks: r.blocks, sources: sources.slice(0, 60), missing: r.missing,
      unverified: text ? unverified(text, [{ data: r.data, sources: r.sources }]) : [], tool_calls: [{ tool: p.intent, args: p.args }], notes,
      elapsed_ms: Math.round(performance.now() - t0) });
  };
  A.load = function () { try { const q = JSON.parse(sessionStorage.getItem('pi.copia.asistente') || '[]'); return Array.isArray(q) ? q.slice(-20).map((x) => ({ q: String(x) })) : []; } catch (e) { return []; } };
  A.save = function () { try { sessionStorage.setItem('pi.copia.asistente', JSON.stringify(A.turns.map((t) => t.q).slice(-20))); } catch (e) { /* sin almacenamiento */ } };
  A.turns = A.load();
  A.send = function (text) { text = String(text || '').trim(); if (text.length < 3) return; A.turns.push({ q: text.slice(0, 1000) }); A.save(); A.scroll = true; dash.draw('as-chat'); };
  PI.roRefresh.assistant = () => dash.draw('as-chat');
  document.querySelectorAll('[data-as-form]').forEach(function (f) {
    f.addEventListener('submit', function (e) { e.preventDefault(); const i = f.querySelector('[data-as-q]'); if (!i) return; const v = i.value; i.value = ''; A.send(v); });
  });
  document.querySelectorAll('[data-as-clear]').forEach((b) => b.addEventListener('click', () => { A.turns = []; A.save(); dash.draw('as-chat'); }));
})();

/* ---------- Dibujo de la conversación ---------- */
PI.asNf = (v) => (v === null || v === undefined || v === '' ? '—' : typeof v === 'number' ? v.toLocaleString('es-CL', { maximumFractionDigits: 1 }) : String(v));
PI.asLine = function (b) {
  const box = PI.h('div', 'as-block as-chart'); box.append(PI.h('div', 'as-block-title', b.title));
  const host = PI.h('div'); host.style.position = 'relative'; box.append(host);
  requestAnimationFrame(function () {
    const W = Math.max(260, host.clientWidth || 600), H = 240, top = 10, bottom = 26, right = 12;
    const all = b.series.flatMap((s) => s.values).filter((v) => v != null);
    if (!all.length) return;
    const y = d3.scaleLinear().domain([Math.min(0, d3.min(all)), d3.max(all)]).nice().range([H - bottom, top]);
    const left = 56;
    const x = d3.scalePoint().domain(b.periods).range([left, W - right]).padding(0.3);
    const svg = d3.select(host).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', b.title);
    svg.append('g').attr('class', 'pi-grid').selectAll('line').data(y.ticks(5)).join('line').attr('x1', left).attr('x2', W - right).attr('y1', (d) => y(d)).attr('y2', (d) => y(d)).style('stroke', 'var(--grid)');
    svg.append('g').selectAll('text').data(y.ticks(5)).join('text').attr('x', left - 8).attr('y', (d) => y(d)).attr('dy', '0.32em').attr('text-anchor', 'end').style('font-size', '11px').style('fill', 'var(--muted)').text((d) => PI.asNf(d));
    const step = Math.max(1, Math.ceil(b.periods.length / Math.max(1, Math.floor((W - left) / 64))));
    svg.append('g').selectAll('text').data(b.periods.filter((_, i) => i % step === 0)).join('text').attr('x', (p) => x(p)).attr('y', H - 6).attr('text-anchor', 'middle').style('font-size', '11px').style('fill', 'var(--muted)').text((p) => p);
    const line = d3.line().defined((d) => d != null && d.v != null).x((d) => x(d.p)).y((d) => y(d.v));
    b.series.forEach(function (s, i) {
      const c = s.color || PI.as.COLORS[i % PI.as.COLORS.length];
      svg.append('path').attr('fill', 'none').attr('stroke-width', 2).style('stroke', c).attr('d', line(b.periods.map((p, j) => ({ p, v: s.values[j] })).filter((d) => d.v != null)));  // como la app: une los puntos aunque falte un trimestre
      svg.append('g').selectAll('circle').data(b.periods.map((p, j) => ({ p, v: s.values[j] })).filter((d) => d.v != null)).join('circle').attr('r', 3).attr('cx', (d) => x(d.p)).attr('cy', (d) => y(d.v)).style('fill', c);
    });
    const tip = PI.h('div', 'as-tip'); tip.hidden = true; host.append(tip);
    svg.append('rect').attr('x', left).attr('y', 0).attr('width', W - left - right).attr('height', H - bottom).style('fill', 'transparent')
      .on('mousemove', function (ev) {
        const mx = d3.pointer(ev)[0]; let best = b.periods[0], dd = Infinity;
        b.periods.forEach((p) => { const k = Math.abs(x(p) - mx); if (k < dd) { dd = k; best = p; } });
        const j = b.periods.indexOf(best);
        tip.replaceChildren(PI.h('strong', null, best));
        b.series.forEach((s) => { if (s.values[j] != null) tip.append(PI.h('div', null, s.name + ': ' + PI.asNf(s.values[j]) + ' ' + b.unit)); });
        tip.hidden = false; const px = Math.min(x(best) + 12, W - 180); tip.style.left = Math.max(0, px) + 'px'; tip.style.top = '8px';
      })
      .on('mouseleave', () => { tip.hidden = true; });
  });
  const lg = PI.h('div', 'as-legend');
  b.series.forEach((s, i) => { const it = PI.h('span'); it.append(PI.dot(s.color || PI.as.COLORS[i % PI.as.COLORS.length]), s.name); lg.append(it); });
  box.append(lg);
  return box;
};
PI.asBar = function (b) {
  const box = PI.h('div', 'as-block as-chart'); box.append(PI.h('div', 'as-block-title', b.title));
  const list = PI.h('div', 'pi-bars'); const max = Math.max.apply(null, b.values.map((v) => Math.abs(v || 0)).concat([1]));
  b.categories.forEach(function (c, i) {
    const row = PI.h('div', 'pi-bar'); row.style.display = 'grid'; row.style.gridTemplateColumns = 'minmax(80px, 120px) 1fr auto'; row.style.gap = '8px'; row.style.alignItems = 'center'; row.style.fontSize = '12px';
    const track = PI.h('div', 'pi-track'); const fill = PI.h('div', 'pi-fill'); fill.style.width = (Math.abs(b.values[i] || 0) / max * 100) + '%'; fill.style.background = (b.colors && b.colors[i]) || PI.as.COLORS[i % PI.as.COLORS.length];
    track.append(fill); const v = PI.h('span', null, PI.asNf(b.values[i])); v.style.fontVariantNumeric = 'tabular-nums';
    row.append(PI.h('span', null, c), track, v); list.append(row);
  });
  list.style.display = 'grid'; list.style.gap = '8px';
  box.append(list); return box;
};
PI.asTable = function (b) {
  const box = PI.h('div', 'as-block'); box.append(PI.h('div', 'as-block-title', b.title));
  const t = PI.h('table', 'ro-table'); const hr = PI.h('tr'); b.columns.forEach((c) => hr.append(PI.h('th', null, c)));
  const th = PI.h('thead'); th.append(hr); const tb = PI.h('tbody');
  b.rows.forEach(function (r) { const tr = PI.h('tr'); r.forEach((v) => { const td = PI.h('td', typeof v === 'number' ? 'num' : '', PI.asNf(v)); tr.append(td); }); tb.append(tr); });
  t.append(th, tb); box.append(t); return box;
};
dash.draw('as-chat', function (el) {
  el.replaceChildren();
  const A = PI.as;
  if (!A.turns.length) {
    const ex = PI.h('div', 'as-ex'); ex.append(PI.icon('bot'), PI.h('p', 'ro-muted', 'Prueba con una de estas preguntas:'));
    const chips = PI.h('div', 'as-ex-chips');
    A.EXAMPLES.forEach((q) => { const b = PI.h('button', null, q); b.type = 'button'; b.onclick = () => A.send(q); chips.append(b); });
    ex.append(chips); el.append(ex); return;
  }
  A.turns.forEach(function (t, idx) {
    if (!t.a) { const a = A.answer(t.q); if (a) t.a = a; }
    const turn = PI.h('div', 'as-turn');
    const q = PI.h('div', 'as-q'); q.append(PI.icon('user'), PI.h('p', null, t.q)); turn.append(q);
    const ar = PI.h('div', 'as-a'); ar.append(PI.icon('bot')); const ans = PI.h('div', 'as-ans');
    if (!t.a) ans.append(PI.h('p', 'ro-muted', 'Consultando los datos…'));
    else if (t.a.error) ans.append(PI.h('p', 'feed-err', t.a.error));
    else {
      const a = t.a;
      ans.append(PI.h('p', 'as-text', a.answer));
      if (a.unverified.length) { const w = PI.h('div', 'as-warn'); w.append(PI.icon('triangle-alert'), PI.h('span', null, 'Cifras del texto que no aparecen en los datos consultados (no las uses sin verificar): ' + a.unverified.join(', '))); ans.append(w); }
      a.blocks.forEach((b) => ans.append(b.type === 'table' ? PI.asTable(b) : b.kind === 'line' ? PI.asLine(b) : PI.asBar(b)));
      if (a.missing.length) { const m = PI.h('div', 'as-miss'); m.append(PI.h('strong', null, 'Información faltante:')); const ul = PI.h('ul'); a.missing.slice(0, 8).forEach((x) => ul.append(PI.h('li', null, x))); m.append(ul); ans.append(m); }
      const d = PI.h('details', 'as-src');
      d.append(PI.h('summary', null, 'Fuentes (' + a.sources.length + ') · consultas a los datos (' + a.tool_calls.length + ') · Sin IA (reglas) · ' + a.elapsed_ms + ' ms'));
      const ul = PI.h('ul');
      a.sources.forEach(function (s) {
        const li = PI.h('li', null, [s.company, s.project || s.facility || s.title, s.period, s.document, s.page ? 'p.' + s.page : null, s.data_class, s.validation_status].filter(Boolean).join(' · '));
        if (PI.isUrl(s.source) || PI.isUrl(s.url)) { li.append(' · '); const ln = PI.h('a', 'ro-link', 'enlace'); ln.href = PI.isUrl(s.source) ? s.source : s.url; ln.target = '_blank'; ln.rel = 'noreferrer'; li.append(ln); }
        ul.append(li);
      });
      d.append(ul);
      const ul2 = PI.h('ul'); a.tool_calls.forEach((c) => { const li = PI.h('li'); li.append(PI.h('code', null, c.tool + '(' + JSON.stringify(c.args) + ')')); ul2.append(li); }); d.append(ul2);
      a.notes.forEach((n) => d.append(PI.h('div', null, n)));
      ans.append(d);
    }
    ar.append(ans); turn.append(ar); el.append(turn);
    if (idx === A.turns.length - 1 && A.scroll) { A.scroll = false; requestAnimationFrame(() => turn.scrollIntoView({ block: 'nearest', behavior: 'smooth' })); }
  });
});
