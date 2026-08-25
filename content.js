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
    // 1. Remover atributos de cor legados
    const comBg = root.querySelectorAll ? root.querySelectorAll('[bgcolor], [background]') : [];
    for (let i = 0; i < comBg.length; i++) {
      comBg[i].removeAttribute('bgcolor');
      comBg[i].removeAttribute('background');
    }

    // 2. Limpar fundos inline brancos e background-images legadas de caixas tb_ e inquéritos (icss_)
    const comStyle = root.querySelectorAll ? root.querySelectorAll('[style*="background"], [style*="Background"], [class*="tb_"], [class*="_grd"], [class*="icss_"], .tb_header, .tb_body_grd, .tb_footer_grd, li.disable, li.enable, ol, ul, li') : [];
    for (let i = 0; i < comStyle.length; i++) {
      const el = comStyle[i];
      if (el.closest && el.closest('#clip-quick-access')) continue;
      
      // Se for elemento de caixa legada (tb_), desativar imagem de fundo
      if (el.className && (el.className.includes('tb_') || el.className.includes('_grd'))) {
        el.style.backgroundImage = 'none';
        if (el.className.includes('tb_header')) {
          el.style.backgroundColor = '#242424';
        } else {
          el.style.backgroundColor = '#181818';
        }
      }

      // Se for elemento de inquérito
      if (el.className && (el.className.includes('icss_') || el.className.includes('disable') || el.className.includes('enable'))) {
        el.style.backgroundImage = 'none';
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
              [bgcolor] { background-color: transparent !important; }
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
    for (const m of mutations) {
      if (m.addedNodes && m.addedNodes.length > 0) {
        sanitizarDarkElements(document);
        break;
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
  const todosLinks = Array.from(document.querySelectorAll('a'));

  // 1. FERRAMENTAS DINÂMICAS: Horário e Testes de Avaliação
  let urlHorario = "#";
  let urlTestes = "#";
  let urlExames = "#";
  let urlReservaGrupo = "#";
  let urlReservaIndiv = "#";
  let alunoId = "";
  let instId = "97747";
  let anoId = "2026";

  try {
      alunoId = localStorage.getItem('clip_aluno_id') || "";
      instId = localStorage.getItem('clip_inst_id') || "97747";
      anoId = localStorage.getItem('clip_ano_id') || "2026";
  } catch(e) {}

  todosLinks.forEach(a => {
      const raw = a.getAttribute('href') || "";
      if (raw.indexOf('aluno=') !== -1) {
          let parts = raw.split(/[?&]/);
          parts.forEach(part => {
              let kv = part.split('=');
              if (kv.length === 2) {
                  if (kv[0] === 'aluno') alunoId = kv[1];
                  if (kv[0] === 'institui%E7%E3o' || kv[0] === 'instituicao') instId = kv[1];
                  if (kv[0] === 'ano_lectivo') anoId = kv[1];
              }
          });
      }
  });

  if (alunoId) {
      try {
          localStorage.setItem('clip_aluno_id', alunoId);
          localStorage.setItem('clip_inst_id', instId);
          localStorage.setItem('clip_ano_id', anoId);
          // Guardar também em chrome.storage.local para o popup conseguir ler
          chrome.storage.local.set({ clip_aluno_id: alunoId, clip_inst_id: instId, clip_ano_id: anoId });
      } catch(e) {}

      
      urlHorario = `https://clip.fct.unl.pt/utente/eu/aluno/ano_lectivo/hor%E1rio?ano_lectivo=${anoId}&aluno=${alunoId}&institui%E7%E3o=${instId}${periodoAtual.params}`;
      urlTestes = `https://clip.fct.unl.pt/utente/eu/aluno/acto_curricular/inscri%E7%E3o/testes_de_avalia%E7%E3o?institui%E7%E3o=${instId}&aluno=${alunoId}&ano_lectivo=${anoId}${periodoAtual.params}`;
      urlExames = `https://clip.fct.unl.pt/utente/eu/aluno/ano_lectivo/calend%E1rio?ano_lectivo=${anoId}&institui%E7%E3o=${instId}&aluno=${alunoId}${periodoAtual.params}`;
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
      urlCadeiras = `https://clip.fct.unl.pt/utente/eu/aluno/ano_lectivo?aluno=${alunoId}&institui%E7%E3o=${instId}&ano_lectivo=${anoId}`;
  } else {
      const linkAnoLectivo = todosLinks.find(a => {
         const raw = a.getAttribute('href') || "";
         return raw.indexOf('ano_lectivo?') !== -1 && raw.indexOf('aluno=') !== -1;
      });
      if (linkAnoLectivo) {
          urlCadeiras = buildSafeUrl(linkAnoLectivo.getAttribute('href'), baseURL);
      }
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
