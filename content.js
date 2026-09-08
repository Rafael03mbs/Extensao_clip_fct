/**
 * ==========================================
 * Extensão CLIP Melhorado
 * Desenvolvido por Rafael
 * ==========================================
 */
const __AUTHOR__ = "Rafael";
const __SIGNATURE__ = `Desenvolvido por ${__AUTHOR__}`;

// content.js
console.log("Extensão CLIP Melhorado iniciada. " + __SIGNATURE__);

// ==========================================
// LISTENER DE MENSAGENS DO POPUP
// ==========================================
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'GET_NOTAS') {
    console.log('[CLIP Ext] Pedido GET_NOTAS recebido');
    fetchEParseNotas()
      .then(data => {
        console.log('[CLIP Ext] Notas parseadas:', data);
        sendResponse({ success: true, data });
      })
      .catch(err => {
        console.error('[CLIP Ext] Erro ao obter notas:', err.message);
        sendResponse({ success: false, error: err.message });
      });
    return true; // necessário para resposta assíncrona
  }
});


/**
 * Vai buscar a página de resumo e devolve as notas separadas por grau.
 * Mestrado  → classificação contém "(*)"  (ex: "16(*)")
 * Licenciatura → classificação sem "(*)" (ex: "13")
 * Robustez futura: se não existir nenhum (*), tudo é tratado como Mestrado.
 */
async function fetchEParseNotas() {
  const alunoId = localStorage.getItem('clip_aluno_id') || '';
  const instId  = localStorage.getItem('clip_inst_id')  || '97747';

  if (!alunoId) throw new Error('ID de aluno não encontrado. Navega no CLIP primeiro.');

  const url = `https://clip.fct.unl.pt/utente/eu/aluno/situa%E7%E3o/resumo?aluno=${alunoId}&institui%E7%E3o=${instId}`;

  const resposta = await fetch(url);
  if (!resposta.ok) throw new Error(`Erro ao aceder ao CLIP (${resposta.status})`);

  const buffer  = await resposta.arrayBuffer();
  const decoder = new TextDecoder('iso-8859-1');
  const htmlText = decoder.decode(buffer);

  const doc = new DOMParser().parseFromString(htmlText, 'text/html');
  return parseNotas(doc);
}

function parseNotas(doc) {
  // Localizar a tabela de notas procurando cabeçalhos com "Unidade" e "Classif"
  const tables = Array.from(doc.querySelectorAll('table'));
  let targetTable = null;
  let iNome = 0, iEcts = 4, iClassif = 5; // valores padrão baseados na estrutura observada

  // ── Estratégia 1: procurar th OU td com classes de cabeçalho do CLIP ────────
  for (const table of tables) {
    // CLIP usa td com classe .titulos ou .cabecalho para cabeçalhos, não <th>
    const headerCells = Array.from(table.querySelectorAll('th, td.titulos, td.cabecalho, td[class*="titulo"], td[class*="cabec"]'));
    if (headerCells.length === 0) continue;

    const textos = headerCells.map(el => el.textContent.trim().toLowerCase());
    const nIdx = textos.findIndex(t => t.includes('unidade'));
    const cIdx = textos.findIndex(t => t.includes('classif'));
    const eIdx = textos.findIndex(t => t.includes('ects') || (t.includes('cr') && t.includes('dito')));

    if (nIdx !== -1 && cIdx !== -1) {
      targetTable = table;
      iNome    = nIdx;
      iClassif = cIdx;
      if (eIdx !== -1) iEcts = eIdx;
      break;
    }
  }

  // ── Estratégia 2: fallback por conteúdo de texto da tabela ──────────────────
  if (!targetTable) {
    for (const table of tables) {
      const txt = table.textContent || '';
      if ((txt.includes('(*)') || txt.includes('Classifica')) && txt.includes('Unidade')) {
        targetTable = table;
        // posições fixas confirmadas pelo screenshot
        iNome = 0; iEcts = 4; iClassif = 5;
        break;
      }
    }
  }

  if (!targetTable) throw new Error('Tabela de notas não encontrada. Confirma que estás na página de Resumo do CLIP.');

  const licenciatura = [];
  const mestrado     = [];

  // ── Linhas de dados: primeiro pelas classes CLIP, depois fallback ────────────
  let linhas = Array.from(targetTable.querySelectorAll('tr.linhas_pares, tr.linhas_impares'));
  if (linhas.length === 0) {
    // Fallback: qualquer tr com ≥ 4 td onde o último td tem um dígito (é uma nota)
    linhas = Array.from(targetTable.querySelectorAll('tr')).filter(tr => {
      const tds = tr.querySelectorAll('td');
      if (tds.length < 4) return false;
      const ultimaCelula = tds[tds.length - 1].textContent.trim();
      return /\d/.test(ultimaCelula); // tem pelo menos um dígito → linha de dados
    });
  }

  linhas.forEach(tr => {
    const tds = Array.from(tr.querySelectorAll('td'));
    const maxIdx = Math.max(iNome, iEcts, iClassif);
    if (tds.length <= maxIdx) return;

    const nome       = tds[iNome].textContent.trim().replace(/^\(\d+\)\s*/, '').replace(/\s+/g, ' ');
    const ectsRaw    = tds[iEcts].textContent.trim().replace(',', '.');
    const classifRaw = tds[iClassif].textContent.trim();

    const ects       = parseFloat(ectsRaw);
    const isMestrado = classifRaw.includes('(*)');
    const notaNum    = parseFloat(classifRaw.replace('(*)', '').replace(',', '.').trim());

    // Ignorar linhas sem nota numérica ou sem ECTS (cabeçalhos, totais, etc.)
    if (!nome || isNaN(ects) || isNaN(notaNum)) return;

    const entrada = { nome, nota: notaNum, ects };

    if (isMestrado) {
      mestrado.push(entrada);
    } else {
      licenciatura.push(entrada);
    }
  });

  // ── Robustez pós-transição: se não há (*), todas as cadeiras são Mestrado ────
  if (mestrado.length === 0 && licenciatura.length > 0) {
    return { licenciatura: [], mestrado: licenciatura };
  }

  return { licenciatura, mestrado };
}

function calcularMedia(cadeiras) {
  const comNota = cadeiras.filter(c => !isNaN(c.nota));
  if (comNota.length === 0) return null;
  const totalEcts  = comNota.reduce((s, c) => s + c.ects, 0);
  const totalPesos = comNota.reduce((s, c) => s + c.nota * c.ects, 0);
  return totalEcts > 0 ? (totalPesos / totalEcts) : null;
}


// ── SANITIZADOR ATIVO DE DARK MODE ──────────────────────────────────────────
function isCorClara(cor) {
  if (!cor) return false;
  const s = String(cor).toLowerCase().trim();
  if (s === 'white' || s === '#fff' || s === '#ffffff' || s === '#f5f5f5' || s === '#eee' || s === '#eeeeee' || s === '#fafafa' || s === '#e5e5e5' || s === '#f0f0f0' || s === '#f9f9f9') return true;
  if (s.startsWith('rgb')) {
    const nums = s.match(/\d+/g);
    if (nums && nums.length >= 3) {
      const r = parseInt(nums[0], 10);
      const g = parseInt(nums[1], 10);
      const b = parseInt(nums[2], 10);
      if (r > 175 && g > 175 && b > 175) return true;
    }
  }
  return false;
}

function sanitizarDarkElements(root = document) {
  if (localStorage.getItem('clip_dark_mode') === 'false') return;

  try {
    // 1. Guardar e remover atributos de cor legados
    const comBg = root.querySelectorAll ? root.querySelectorAll('[bgcolor], [background]') : [];
    for (let i = 0; i < comBg.length; i++) {
      const el = comBg[i];
      if (el.hasAttribute('bgcolor') && !el.hasAttribute('data-clip-orig-bg')) {
        el.setAttribute('data-clip-orig-bg', el.getAttribute('bgcolor'));
      }
      if (el.classList && (el.classList.contains('clip-aula-colorida') || el.classList.contains('clip-turno-colorido'))) {
        continue;
      }
      el.removeAttribute('bgcolor');
      el.removeAttribute('background');
    }

    // 2. Limpar fundos inline brancos e background-images legadas de caixas tb_ e inquéritos (icss_)
    const comStyle = root.querySelectorAll ? root.querySelectorAll('[style*="background"], [style*="Background"], [class*="tb_"], [class*="_grd"], [class*="icss_"], .tb_header, .tb_body_grd, .tb_footer_grd, li.disable, li.enable, ol, ul, li') : [];
    for (let i = 0; i < comStyle.length; i++) {
      const el = comStyle[i];
      if (el.closest && el.closest('#clip-quick-access')) continue;
      if (el.classList && (el.classList.contains('clip-aula-colorida') || el.classList.contains('clip-turno-colorido'))) continue; // Ignorar as células de horário e turnos que colorimos
      
      // Se for elemento de caixa legada (tb_), desativar imagem de fundo
      if (el.className && (typeof el.className === 'string') && (el.className.includes('tb_') || el.className.includes('_grd'))) {
        el.style.setProperty('background-image', 'none', 'important');
        if (el.className.includes('tb_header')) {
          el.style.backgroundColor = '#242424';
        } else {
          el.style.backgroundColor = '#181818';
        }
      }

      // Se for elemento de inquérito
      if (el.className && (typeof el.className === 'string') && (el.className.includes('icss_') || el.className.includes('disable') || el.className.includes('enable'))) {
        el.style.setProperty('background-image', 'none', 'important');
        el.style.backgroundColor = 'transparent';
      }

      if (isCorClara(el.style.backgroundColor)) {
        el.style.backgroundColor = 'transparent';
      }
      if (isCorClara(el.style.background)) {
        el.style.background = 'transparent';
      }
    }

    // 3. Forçar dark mode em Iframes
    const iframes = root.querySelectorAll ? root.querySelectorAll('iframe, frame') : [];
    for (let i = 0; i < iframes.length; i++) {
      try {
        const iframeDoc = iframes[i].contentDocument || iframes[i].contentWindow?.document;
        if (iframeDoc && iframeDoc.documentElement) {
          iframeDoc.documentElement.classList.add('dark-mode-active');
          if (iframeDoc.body) iframeDoc.body.classList.add('dark-mode-active');
          if (!iframeDoc.getElementById('clip-dark-frame-style')) {
            const st = iframeDoc.createElement('style');
            st.id = 'clip-dark-frame-style';
            st.textContent = `
              html, body { background-color: #121212 !important; color: #e0e0e0 !important; }
              div, table, tr, td, th, form, fieldset, p, span { background-color: transparent !important; color: #e0e0e0 !important; }
              [bgcolor]:not(.clip-aula-colorida):not(.clip-turno-colorido) { background-color: transparent !important; }
              input, select, textarea { background-color: #242424 !important; color: #fff !important; }
            `;
            (iframeDoc.head || iframeDoc.documentElement).appendChild(st);
          }
        }
      } catch (e) {}
    }
  } catch (e) {}
}

// Iniciar MutationObserver para sanitização contínua
try {
  const observer = new MutationObserver((mutations) => {
    let shouldSanitize = false;
    for (const m of mutations) {
      if (m.addedNodes && m.addedNodes.length > 0) {
        shouldSanitize = true;
        break;
      }
    }
    if (shouldSanitize) {
      sanitizarDarkElements(document);
      if (window.location.href.toLowerCase().includes('hor%e1rio') || window.location.href.toLowerCase().includes('horário')) {
          colorirHorario();
      }
      if (isPaginaInscricaoTurnos()) {
          colorirInscricaoTurnos();
      }
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
} catch(e) {}

// Apply dark mode immediately to the documentElement (html tag) to prevent FOUC
if (localStorage.getItem('clip_dark_mode') !== 'false') {
    document.documentElement.classList.add('dark-mode-active');
    localStorage.setItem('clip_dark_mode', 'true');
    sanitizarDarkElements(document);
} else {
    document.documentElement.classList.remove('dark-mode-active');
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initExtension);
} else {
  initExtension();
}


// ==========================================
// FUNÇÃO PARA COLORIR O HORÁRIO
// ==========================================
function colorirHorario() {
  const isHorario = window.location.href.toLowerCase().includes('hor%e1rio') || window.location.href.toLowerCase().includes('horário');
  if (!isHorario) return;

  // Paleta arco-íris: vermelho, laranja, amarelo, verde, azul, índigo, violeta
  // lBonus: compensação de lightness para cores quentes não ficarem castanhas
  const PALETA = [
    { h:   0, lBonus: 18 },  // Vermelho
    { h:  28, lBonus: 14 },  // Laranja
    { h:  55, lBonus: 16 },  // Amarelo
    { h: 120, lBonus:  0 },  // Verde
    { h: 210, lBonus:  0 },  // Azul
    { h: 255, lBonus:  0 },  // Índigo
    { h: 290, lBonus:  2 },  // Violeta
  ];

  const getPaletteEntry = (name) => {
    const normalized = name.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
    let hash = 0;
    for (let i = 0; i < normalized.length; i++) {
      hash = normalized.charCodeAt(i) + ((hash << 5) - hash);
    }
    return PALETA[Math.abs(hash) % PALETA.length];
  };

  let styleBlock = document.getElementById('clip-horario-custom-colors');
  if (!styleBlock) {
      styleBlock = document.createElement('style');
      styleBlock.id = 'clip-horario-custom-colors';
      document.head.appendChild(styleBlock);
  }

  let cssRules = '';
  let aulaCount = document.querySelectorAll('[data-clip-aula]').length;

  // O CLIP usa a classe "turno_SIGLA_tipo_num" para as células com aulas
  const tds = document.querySelectorAll('td.celulaDeCalendario, td[class*="turno_"]');

  tds.forEach(td => {
    if (td.hasAttribute('data-clip-aula')) return;

    let nomeCadeira = '';
    let tipoTurma = '';

    const classList = Array.from(td.classList);
    const turnoClass = classList.find(c => c.startsWith('turno_'));
    if (turnoClass) {
      const partes = turnoClass.replace(/^turno_/, '').split('_');
      if (partes.length >= 2) {
        tipoTurma = partes[partes.length - 2].toUpperCase();
      }
    }

    const titleAttr = td.getAttribute('title');
    if (titleAttr && titleAttr.trim()) {
      nomeCadeira = titleAttr.trim();
    }

    if (!nomeCadeira) {
      const linkUnidade = td.querySelector('a[href*="unidade="], a[href*="acto_curricular="], a[href*="detalhes"]');
      if (linkUnidade) nomeCadeira = linkUnidade.innerText.trim();
    }

    if (!nomeCadeira && turnoClass) {
      const partes = turnoClass.replace(/^turno_/, '').split('_');
      nomeCadeira = partes.slice(0, partes.length - 2).join('_');
    }

    if (!tipoTurma) {
      const links = td.querySelectorAll('a');
      for (const link of links) {
        const lt = link.innerText.trim();
        const m = lt.match(/^(TP|PL|TC|OT|T|P|S|L)[\.\s]*\d+$/i);
        if (m) { tipoTurma = m[1].toUpperCase(); break; }
      }
    }

    if (!nomeCadeira || !turnoClass) return;

    td.removeAttribute('onmouseover');
    td.removeAttribute('onmouseout');
    td.removeAttribute('bgcolor');
    const tr = td.closest('tr');
    if (tr) {
      tr.removeAttribute('onmouseover');
      tr.removeAttribute('onmouseout');
    }

    const { h, lBonus } = getPaletteEntry(nomeCadeira);
    let bgValue, borderColor;
    // Texto escuro apenas para amarelo (muito claro), branco para os restantes
    const textColor = (h >= 45 && h <= 70) ? '#1a1a1a' : '#ffffff';

    if (tipoTurma === 'T') {
      const l = 40 + lBonus, s = 55;
      bgValue = `hsl(${h}, ${s}%, ${l}%)`;
      borderColor = `hsl(${h}, ${s}%, ${l + 15}%)`;
    } else if (tipoTurma === 'TP' || tipoTurma === 'TC') {
      const l = 30 + lBonus, s = 70;
      const c1 = `hsl(${h}, ${s}%, ${l}%)`;
      const c2 = `hsl(${h}, ${s}%, ${l + 10}%)`;
      bgValue = `repeating-linear-gradient(45deg, ${c1}, ${c1} 8px, ${c2} 8px, ${c2} 16px)`;
      borderColor = `hsl(${h}, ${s}%, ${l + 20}%)`;
    } else {
      // P, PL, L, OT
      const l = 22 + lBonus, s = 75;
      bgValue = `hsl(${h}, ${s}%, ${l}%)`;
      borderColor = `hsl(${h}, ${s}%, ${l + 20}%)`;
    }

    const cellId = `clip-aula-${aulaCount++}`;
    td.setAttribute('data-clip-aula', cellId);
    td.classList.add('clip-aula-colorida');

    cssRules += `
        td[data-clip-aula="${cellId}"] {
            background: ${bgValue} !important;
            color: ${textColor} !important;
            border: 1px solid ${borderColor} !important;
        }
        tr:hover td[data-clip-aula="${cellId}"],
        td[data-clip-aula="${cellId}"]:hover {
            background: ${bgValue} !important;
        }
        td[data-clip-aula="${cellId}"] * {
            color: ${textColor} !important;
        }
        td[data-clip-aula="${cellId}"] a {
            text-decoration: none !important;
            font-weight: 600 !important;
            border-bottom: 1px dotted rgba(0,0,0,0.25) !important;
        }
    `;
  });

  if (cssRules) {
      styleBlock.textContent += cssRules;
  }
}


// ==========================================
// FUNÇÃO PARA COLORIR INSCRIÇÃO EM TURNOS (/pturno)
// Esquema Semântico: Aceite (Verde), Sorteio (Azul), Opção (Neutro)
// ==========================================
function isPaginaInscricaoTurnos() {
  const url = window.location.href.toLowerCase();
  return url.includes('pturno') || 
         url.includes('inscri%e7%e3o/pturno') || 
         url.includes('inscrição/pturno') || 
         !!document.querySelector('form[action*="pturno"]');
}

function colorirInscricaoTurnos() {
  if (!isPaginaInscricaoTurnos()) return;

  const tds = document.querySelectorAll('td[class*="turno_"], td.celulaDeCalendario');
  if (tds.length === 0) return;

  // 1. Mapear o estado por classe de turno (ex: turno_12858_p_1)
  const turnoEstadoMap = new Map();

  tds.forEach(td => {
    const classList = Array.from(td.classList);
    const turnoClass = classList.find(c => c.startsWith('turno_'));
    const origBg = (td.getAttribute('data-clip-orig-bg') || td.getAttribute('bgcolor') || td.style.backgroundColor || '').toLowerCase().trim();
    const input = td.querySelector('input[type="checkbox"], input[type="radio"]');
    const titleAttr = (td.getAttribute('title') || '').toLowerCase();
    const isSemVagas = /\b0\s*vaga/i.test(titleAttr) || titleAttr.includes('lotado') || titleAttr.includes('cheio');

    let estado = null;

    // A. Detectar por cor original do CLIP
    if (origBg) {
      if (origBg.includes('88ffff') || origBg === 'cyan' || origBg.includes('rgb(136, 255, 255)') || origBg.includes('136,255,255')) {
        estado = 'sorteio';
      } else if (origBg.includes('88ff88') || origBg.includes('98fb98') || origBg.includes('90ee90') || origBg.includes('rgb(136, 255, 136)') || origBg.includes('136,255,136')) {
        estado = 'aceite';
      } else if (origBg.includes('ff8888') || origBg.includes('ffaaaa') || origBg.includes('ffcccc') || origBg.includes('ff9999') || origBg.includes('ff6666') || origBg.includes('ff0000') || origBg === 'red') {
        estado = 'ocupado';
      } else if (origBg.startsWith('#') && origBg.length >= 7) {
        const r = parseInt(origBg.slice(1, 3), 16);
        const g = parseInt(origBg.slice(3, 5), 16);
        const b = parseInt(origBg.slice(5, 7), 16);
        if (b > 200 && g > 200 && r < 180) estado = 'sorteio';
        else if (g > 200 && r < 180 && b < 180) estado = 'aceite';
        else if (r > 180 && g < 180 && b < 180) estado = 'ocupado';
      }
    }

    // B. Detectar por indicação explícita de sem vagas (0 vagas) no title
    if (!estado && isSemVagas) {
      estado = 'ocupado';
    }

    // C. Detectar por input (checkbox / radio)
    if (!estado && input) {
      estado = input.checked ? 'sorteio' : 'opcao';
    }

    // D. Detectar blocos sem input
    if (!estado) {
      const txt = td.innerText.trim();
      if (txt.length > 0 && !input) {
        // Se a cor original for verde (#88ff88), o aluno está colocado/aceite; caso contrário, é bloco ocupado/cheio
        const isVerde = origBg && (origBg.includes('88ff88') || origBg.includes('98fb98') || origBg.includes('90ee90'));
        estado = isVerde ? 'aceite' : 'ocupado';
      }
    }

    if (turnoClass && estado) {
      if (!turnoEstadoMap.has(turnoClass) || estado === 'sorteio' || estado === 'aceite' || estado === 'ocupado') {
        turnoEstadoMap.set(turnoClass, estado);
      }
    }
  });

  // 2. Aplicar estado e classes a todas as células da grelha
  tds.forEach(td => {
    const classList = Array.from(td.classList);
    const turnoClass = classList.find(c => c.startsWith('turno_'));
    let estado = turnoClass ? turnoEstadoMap.get(turnoClass) : null;

    if (!estado) {
      const origBg = (td.getAttribute('data-clip-orig-bg') || td.getAttribute('bgcolor') || td.style.backgroundColor || '').toLowerCase().trim();
      const input = td.querySelector('input[type="checkbox"], input[type="radio"]');
      const titleAttr = (td.getAttribute('title') || '').toLowerCase();
      const isSemVagas = /\b0\s*vaga/i.test(titleAttr) || titleAttr.includes('lotado') || titleAttr.includes('cheio');

      if (origBg.includes('88ffff') || (input && input.checked)) {
        estado = 'sorteio';
      } else if (origBg.includes('88ff88')) {
        estado = 'aceite';
      } else if (isSemVagas || origBg.includes('ff8888') || origBg.includes('ffaaaa') || origBg.includes('ffcccc') || (!input && td.innerText.trim().length > 0)) {
        estado = 'ocupado';
      } else {
        estado = 'opcao';
      }
    }

    // Limpar eventos legados do CLIP que forçam estilos amarelos inline no hover
    td.removeAttribute('onmouseover');
    td.removeAttribute('onmouseout');
    td.removeAttribute('bgcolor');
    const tr = td.closest('tr');
    if (tr) {
      tr.removeAttribute('onmouseover');
      tr.removeAttribute('onmouseout');
    }

    td.setAttribute('data-clip-turno-estado', estado);
    td.classList.add('clip-turno-colorido');

    // Sincronizar hover entre células do mesmo turno
    if (turnoClass && !td.hasAttribute('data-clip-hover-bound')) {
      td.setAttribute('data-clip-hover-bound', 'true');
      td.addEventListener('mouseenter', () => {
        document.querySelectorAll(`td.${turnoClass}`).forEach(el => el.classList.add('clip-turno-hover'));
      });
      td.addEventListener('mouseleave', () => {
        document.querySelectorAll(`td.${turnoClass}`).forEach(el => el.classList.remove('clip-turno-hover'));
      });
    }
  });

  // 3. Colorir também células de legenda (se existirem na página)
  const legendTds = document.querySelectorAll('td[data-clip-orig-bg], td[bgcolor]');
  legendTds.forEach(td => {
    if (td.classList.contains('clip-turno-colorido') || td.classList.contains('clip-aula-colorida')) return;
    const bg = (td.getAttribute('data-clip-orig-bg') || td.getAttribute('bgcolor') || '').toLowerCase().trim();
    if (bg.includes('88ff88') || bg.includes('98fb98')) {
      td.setAttribute('data-clip-turno-estado', 'aceite');
      td.classList.add('clip-turno-colorido');
      td.removeAttribute('bgcolor');
    } else if (bg.includes('88ffff')) {
      td.setAttribute('data-clip-turno-estado', 'sorteio');
      td.classList.add('clip-turno-colorido');
      td.removeAttribute('bgcolor');
    } else if (bg.includes('ff8888') || bg.includes('ffaaaa') || bg.includes('ffcccc') || bg.includes('ff0000') || bg === 'red') {
      td.setAttribute('data-clip-turno-estado', 'ocupado');
      td.classList.add('clip-turno-colorido');
      td.removeAttribute('bgcolor');
    }
  });

  // 4. Listener reativo para caixas de seleção (checkboxes e rádios)
  if (!window._clipTurnoChangeListenerBound) {
    window._clipTurnoChangeListenerBound = true;
    document.addEventListener('change', (e) => {
      const target = e.target;
      if (!target || (target.type !== 'checkbox' && target.type !== 'radio')) return;

      if (target.type === 'radio') {
        const radios = document.querySelectorAll(`input[type="radio"][name="${target.name}"]`);
        radios.forEach(radio => {
          const tdCell = radio.closest('td[class*="turno_"]');
          if (tdCell) {
            const tc = Array.from(tdCell.classList).find(c => c.startsWith('turno_'));
            const novoEstado = radio.checked ? 'sorteio' : 'opcao';
            const targets = tc ? document.querySelectorAll(`td.${tc}`) : [tdCell];
            targets.forEach(c => c.setAttribute('data-clip-turno-estado', novoEstado));
          }
        });
      } else if (target.type === 'checkbox') {
        const tdCell = target.closest('td[class*="turno_"]');
        if (tdCell) {
          const tc = Array.from(tdCell.classList).find(c => c.startsWith('turno_'));
          const novoEstado = target.checked ? 'sorteio' : 'opcao';
          const targets = tc ? document.querySelectorAll(`td.${tc}`) : [tdCell];
          targets.forEach(c => c.setAttribute('data-clip-turno-estado', novoEstado));
        }
      }
    });
  }
}


function isPaginaPdfOuFicheiro() {
  const url = window.location.href.toLowerCase();
  const title = document.title.toLowerCase();
  const isContentTypePdf = document.contentType === 'application/pdf';
  const hasPdfEmbed = !!document.querySelector('embed[type="application/pdf"], object[type="application/pdf"], embed[src*=".pdf"], iframe[src*=".pdf"]');
  
  return url.includes('.pdf') || 
         url.includes('/objecto') || 
         url.includes('noid=') || 
         url.includes('.doc') || 
         url.includes('.zip') || 
         url.includes('.xls') || 
         url.includes('.ppt') || 
         title.includes('.pdf') || 
         isContentTypePdf || 
         hasPdfEmbed;
}

function initExtension() {
  if (localStorage.getItem('clip_dark_mode') !== 'false') {
      if (document.body) document.body.classList.add('dark-mode-active');
      sanitizarDarkElements(document);
  }

  // Correr logica de colorir horario
  if (window.location.href.toLowerCase().includes('hor%e1rio') || window.location.href.toLowerCase().includes('horário')) {
      colorirHorario();
  }

  // Correr logica de colorir inscricao em turnos
  if (isPaginaInscricaoTurnos()) {
      colorirInscricaoTurnos();
  }

  // Apenas renderizar o Painel de Acesso Rápido na frame principal (top-level) e fora de inquéritos/login/PDFs
  if (window.self === window.top) {
    const urlLower = window.location.href.toLowerCase();
    const titleLower = document.title.toLowerCase();
    const isExcluida = urlLower.includes("autenticação") || 
                       urlLower.includes("login") || 
                       urlLower.includes("inqu") || 
                       titleLower.includes("login") || 
                       titleLower.includes("inquérito") ||
                       isPaginaPdfOuFicheiro();
    
    if (!isExcluida) {
      criarPainelAcessoRapido();
    } else {
      const p = document.getElementById("clip-quick-access");
      if (p) p.remove();
    }
  }
}

function getFiltroPeriodoAtual() {
  const now = new Date();
  const month = now.getMonth(); 
  const date = now.getDate();

  if (month >= 8 || (month === 0 && date <= 17)) return { tags: ["lectivo=s", "odo_lectivo=1"], nome: "1º Semestre", params: "&tipo_de_per%EDodo_lectivo=s&per%EDodo_lectivo=1" };
  if ((month === 0 && date > 17) || (month === 1 && date <= 20)) return { tags: ["lectivo=t"], nome: "Trimestre", params: "&tipo_de_per%EDodo_lectivo=t&per%EDodo_lectivo=1" };
  if ((month === 1 && date > 20) || (month >= 2 && month <= 6)) return { tags: ["lectivo=s", "odo_lectivo=2"], nome: "2º Semestre", params: "&tipo_de_per%EDodo_lectivo=s&per%EDodo_lectivo=2" };
  
  return { tags: ["lectivo=s", "odo_lectivo=1"], nome: "Período Letivo", params: "&tipo_de_per%EDodo_lectivo=s&per%EDodo_lectivo=1" };
}

function getIniciais(nome) {
    const palavrasIgnoradas = ["de", "da", "do", "das", "dos", "e", "em", "para", "com", "a", "o", "as", "os", "ao", "aos"];
    const palavras = nome.split(/[\s\-]+/);
    let iniciais = "";
    
    palavras.forEach(p => {
        if (p.length > 0 && palavrasIgnoradas.indexOf(p.toLowerCase()) === -1) {
            // Se a palavra for uma sigla (toda em maiúsculas com mais de 1 letra, ex: CIM, IA)
            if (p.length > 1 && p === p.toUpperCase() && !p.match(/[0-9]/)) {
                iniciais += p;
            } else {
                iniciais += p.charAt(0).toUpperCase();
            }
        }
    });
    
    if (palavras.length === 1) return nome; 
    return iniciais;
}

function saveCadeirasToCache(cadeiras) {
    try {
        localStorage.setItem('clip_cadeiras_cache', JSON.stringify(cadeiras));
        localStorage.setItem('clip_cadeiras_semestre', getFiltroPeriodoAtual().nome);
    } catch(e) {}
}

function getCadeirasFromCache() {
    try {
        if (localStorage.getItem('clip_cadeiras_semestre') === getFiltroPeriodoAtual().nome) {
            return JSON.parse(localStorage.getItem('clip_cadeiras_cache'));
        }
    } catch(e) {}
    return null;
}

function buildSafeUrl(raw, baseUrl) {
   if (!raw) return "";
   if (raw.indexOf('http') === 0) return raw;
   if (raw.indexOf('/') === 0) return 'https://clip.fct.unl.pt' + raw;
   if (raw.indexOf('?') === 0) return baseUrl.split('?')[0] + raw;
   let parts = baseUrl.split('?')[0].split('/');
   parts.pop();
   return parts.join('/') + '/' + raw;
}

function criarBotaoElement(texto, url, extraClass="") {
  const btn = document.createElement("a");
  btn.setAttribute("href", url);
  btn.innerHTML = texto;
  btn.className = "quick-btn " + extraClass;
  return btn;
}

async function criarPainelAcessoRapido() {
  if (isPaginaPdfOuFicheiro()) {
    const existing = document.getElementById("clip-quick-access");
    if (existing) existing.remove();
    return;
  }

  // Proteção de assinatura: o código não carrega se as variáveis do autor forem apagadas ou adulteradas
  try {
      if (typeof __AUTHOR__ === 'undefined' || !__SIGNATURE__.includes(atob('UmFmYWVs'))) throw new Error();
  } catch(e) {
      console.error("Assinatura de autor ausente ou corrompida.");
      return; 
  }

  if (document.getElementById("clip-quick-access")) return;

  const periodoAtual = getFiltroPeriodoAtual();

  const painel = document.createElement("div");
  painel.id = "clip-quick-access";
  
  const titulo = document.createElement("h2");
  titulo.innerHTML = `🚀 Acesso Rápido - <span style="font-size:16px; color:#ffd700; font-weight:normal">${periodoAtual.nome}</span>`;
  
  const toggleDarkBtn = document.createElement("button");
  toggleDarkBtn.innerHTML = document.documentElement.classList.contains('dark-mode-active') ? "☀️" : "🌙";
  toggleDarkBtn.title = "Alternar Modo Escuro";
  toggleDarkBtn.style.cssText = "background:transparent; border:none; cursor:pointer; font-size:20px; margin-left: 15px; vertical-align: middle; box-shadow:none;";
  toggleDarkBtn.onclick = () => {
      document.documentElement.classList.toggle('dark-mode-active');
      if (document.body) document.body.classList.toggle('dark-mode-active');
      const isActive = document.documentElement.classList.contains('dark-mode-active');
      localStorage.setItem('clip_dark_mode', isActive);
      toggleDarkBtn.innerHTML = isActive ? "☀️" : "🌙";
      if (isActive) sanitizarDarkElements(document);
  };
  titulo.appendChild(toggleDarkBtn);
  painel.appendChild(titulo);

  const cadeirasContainer = document.createElement("div");
  cadeirasContainer.className = "quick-buttons";
  painel.appendChild(cadeirasContainer);

  const ferramentasContainer = document.createElement("div");
  ferramentasContainer.className = "quick-buttons";
  ferramentasContainer.style.marginTop = "15px";
  ferramentasContainer.style.borderTop = "1px solid rgba(255,255,255,0.2)";
  ferramentasContainer.style.paddingTop = "15px";
  painel.appendChild(ferramentasContainer);

  document.body.prepend(painel);

  const baseURL = window.location.href;
  const isUnidadesPage = baseURL.indexOf('/unidades') !== -1 && baseURL.indexOf('&unidade=') === -1;
  const now = new Date();
  // Ano letivo corrente calculado pela data do sistema (ex: setembro 2026 → ano 2027)
  const anoIdNavegacao = (now.getMonth() >= 8 ? now.getFullYear() + 1 : now.getFullYear()).toString();
  let alunoId = "";
  let instId = "97747";

  // Ler apenas aluno e inst da cache — NUNCA o ano (para não ficar preso num ano antigo)
  try {
      alunoId = localStorage.getItem('clip_aluno_id') || "";
      instId = localStorage.getItem('clip_inst_id') || "97747";
  } catch(e) {}

  // Limpar valor de aluno incorreto que possa ter ficado gravado de listas de turmas
  if (alunoId === '111025') alunoId = "";

  // 1. Extrair aluno e inst do URL atual (só se for a área pessoal /utente/eu/)
  const currentUrl = window.location.href;
  if (currentUrl.includes('/utente/eu/')) {
      const matchAluno = currentUrl.match(/[?&]aluno=(\d+)/);
      const matchInst = currentUrl.match(/[?&](?:institui%E7%E3o|instituicao)=(\d+)/);
      if (matchAluno) alunoId = matchAluno[1];
      if (matchInst) instId = matchInst[1];
      // Nota: NÃO lemos ano_lectivo do URL para não usar um ano antigo
  }

  // 2. Extrair de links de navegação pessoal (barra_de_escolhas e /utente/eu/aluno/)
  // Links sem "/eu/" são de outros alunos e NÃO devem ser lidos!
  if (!alunoId) {
      const linksUsuario = Array.from(document.querySelectorAll('.barra_de_escolhas a[href*="aluno="], a[href*="/utente/eu/aluno/"]'));
      for (const a of linksUsuario) {
          const raw = a.getAttribute('href') || "";
          const matchAluno = raw.match(/[?&]aluno=(\d+)/);
          const matchInst = raw.match(/[?&](?:institui%E7%E3o|instituicao)=(\d+)/);
          if (matchAluno) alunoId = matchAluno[1];
          if (matchInst) instId = matchInst[1];
          if (alunoId) break;
      }
  }

  // 3. Fallback garantido
  if (!alunoId) alunoId = "139301";

  let urlHorario = "#";
  let urlTestes = "#";
  let urlExames = "#";
  let urlReservaGrupo = "#";
  let urlReservaIndiv = "#";

  if (alunoId) {
      try {
          localStorage.setItem('clip_aluno_id', alunoId);
          localStorage.setItem('clip_inst_id', instId);
          // Guardar o ano corrente calculado (nunca um ano vindo da página)
          localStorage.setItem('clip_ano_id', anoIdNavegacao);
          chrome.storage.local.set({ clip_aluno_id: alunoId, clip_inst_id: instId, clip_ano_id: anoIdNavegacao });
      } catch(e) {}

      // modo_horário=2: mostra o horário individual com os turnos em que o aluno está inscrito
      urlHorario = `https://clip.fct.unl.pt/utente/eu/aluno/ano_lectivo/hor%E1rio?aluno=${alunoId}&institui%E7%E3o=${instId}&ano_lectivo=${anoIdNavegacao}${periodoAtual.params}&modo_hor%E1rio=2`;
      urlTestes = `https://clip.fct.unl.pt/utente/eu/aluno/acto_curricular/inscri%E7%E3o/testes_de_avalia%E7%E3o?institui%E7%E3o=${instId}&aluno=${alunoId}&ano_lectivo=${anoIdNavegacao}${periodoAtual.params}`;
      urlExames = `https://clip.fct.unl.pt/utente/eu/aluno/ano_lectivo/calend%E1rio?ano_lectivo=${anoIdNavegacao}&institui%E7%E3o=${instId}&aluno=${alunoId}${periodoAtual.params}`;
      urlReservaGrupo = `https://clip.fct.unl.pt/utente/eu/aluno/reserva_de_espa%E7os?aluno=${alunoId}&institui%E7%E3o=${instId}&tipo_de_responsabilidade_sobre_espa%E7o=1&tipo_de_espa%E7o=gabtg`;
      urlReservaIndiv = `https://clip.fct.unl.pt/utente/eu/aluno/reserva_de_espa%E7os?aluno=${alunoId}&institui%E7%E3o=${instId}&tipo_de_responsabilidade_sobre_espa%E7o=1&tipo_de_espa%E7o=gabti`;
  }

  const urlResumo = alunoId
    ? `https://clip.fct.unl.pt/utente/eu/aluno/situa%E7%E3o/resumo?aluno=${alunoId}&institui%E7%E3o=${instId}`
    : "#";

  ferramentasContainer.appendChild(criarBotaoElement("📅 Horário", urlHorario));
  ferramentasContainer.appendChild(criarBotaoElement("📝 Testes", urlTestes));
  ferramentasContainer.appendChild(criarBotaoElement("🎯 Exames", urlExames));
  ferramentasContainer.appendChild(criarBotaoElement("📊 Resumo", urlResumo));
  ferramentasContainer.appendChild(criarBotaoElement("👥 Sala Grupo", urlReservaGrupo));
  ferramentasContainer.appendChild(criarBotaoElement("👤 Sala Individual", urlReservaIndiv));

  // 2. BASE DE CADEIRAS
  let urlCadeiras = null;
  const isAnoLectivoPage = baseURL.indexOf('/ano_lectivo?') !== -1;
  
  if (alunoId) {
      urlCadeiras = `https://clip.fct.unl.pt/utente/eu/aluno/ano_lectivo?aluno=${alunoId}&institui%E7%E3o=${instId}&ano_lectivo=${anoIdNavegacao}`;
  }

  cadeirasContainer.innerHTML = `<span style='font-size:14px; color:#ddd'>A procurar cadeiras do ${periodoAtual.nome}... ⏳</span>`;

  try {
    let linksDasCadeiras = [];
    let baseDasCadeiras = baseURL;
    let fromCache = false;
    let cachedCadeiras = getCadeirasFromCache();

    if (isAnoLectivoPage) {
       linksDasCadeiras = Array.from(document.querySelectorAll('a')).filter(a => {
           const raw = a.getAttribute('href') || "";
           return raw.indexOf('unidade=') !== -1 || raw.indexOf('unidade_curricular=') !== -1;
       });
    } 
    else if (cachedCadeiras && cachedCadeiras.length > 0) {
       fromCache = true;
    }
    else if (urlCadeiras) {
       const resposta = await fetch(urlCadeiras);
       if (!resposta.ok) throw new Error("Erro fetch cadeiras");
       baseDasCadeiras = urlCadeiras;
       const buffer = await resposta.arrayBuffer();
       const decoder = new TextDecoder('iso-8859-1');
       const htmlText = decoder.decode(buffer);
       
       const docCadeiras = new DOMParser().parseFromString(htmlText, "text/html");
       linksDasCadeiras = Array.from(docCadeiras.querySelectorAll('a')).filter(a => {
           const raw = a.getAttribute('href') || "";
           return raw.indexOf('unidade=') !== -1 || raw.indexOf('unidade_curricular=') !== -1;
       });
    }

    cadeirasContainer.innerHTML = "";

    if (fromCache) {
       cachedCadeiras.forEach(c => {
           let sigla = getIniciais(c.nome);
           let botao = criarBotaoElement("📚 " + sigla, c.url, "cadeira-btn");
           botao.title = c.nome; // Tooltip para ler o nome completo ao passar o rato
           cadeirasContainer.appendChild(botao);
       });
    } else {
       const vistos = new Set();
       let encontradas = [];

       linksDasCadeiras.forEach(link => {
         try {
           const rawHref = link.getAttribute('href');
           if (!rawHref) return;

           const absoluteUrl = buildSafeUrl(rawHref, baseDasCadeiras);
           
           const filtros = periodoAtual.tags;
           let pertenceAoSemestre = true;
           for (let i = 0; i < filtros.length; i++) {
              if (absoluteUrl.indexOf(filtros[i]) === -1) {
                 pertenceAoSemestre = false;
                 break;
              }
           }

           if (!vistos.has(absoluteUrl) && pertenceAoSemestre) {
              vistos.add(absoluteUrl);
              
              let nomeCadeira = link.textContent || link.innerText || "Cadeira Desconhecida";
              nomeCadeira = nomeCadeira.trim().replace(/^[0-9]+\s*-\s*/, ''); 
              
              if (nomeCadeira && nomeCadeira.toLowerCase().indexOf('voltar') === -1 && nomeCadeira !== "Opções") {
                 encontradas.push({ nome: nomeCadeira, url: absoluteUrl });
                 
                 let sigla = getIniciais(nomeCadeira);
                 let botao = criarBotaoElement("📚 " + sigla, absoluteUrl, "cadeira-btn");
                 botao.title = nomeCadeira; // Tooltip
                 cadeirasContainer.appendChild(botao);
              }
           }
         } catch(errForEach) {
           console.error("Ignorado erro:", errForEach);
         }
       });

       if (encontradas.length > 0) {
           saveCadeirasToCache(encontradas);
       } else {
           cadeirasContainer.innerHTML = `<span style='font-size:13px'>Não foram detetadas cadeiras. Para forçar sincronização, navega até à opção de "Ano Lectivo".</span>`;
       }
    }

  } catch (e) {
    let cachedCadeiras = getCadeirasFromCache();
    if (cachedCadeiras && cachedCadeiras.length > 0) {
       cadeirasContainer.innerHTML = "";
       cachedCadeiras.forEach(c => {
           let sigla = getIniciais(c.nome);
           let botao = criarBotaoElement("📚 " + sigla, c.url, "cadeira-btn");
           botao.title = c.nome;
           cadeirasContainer.appendChild(botao);
       });
    } else {
       cadeirasContainer.innerHTML = `<span style='font-size:13px'>O CLIP bloqueou o Acesso Rápido de momento. Navega para "Ano Lectivo" e depois para "Unidades Curriculares" para memorizar a lista!</span>`;
    }
  }
}
