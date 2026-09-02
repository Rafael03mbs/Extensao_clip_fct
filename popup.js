/**
 * popup.js — Dashboard de Notas CLIP com Separador por Semestres
 * Desenvolvido por Rafael
 */

// ── Elementos do DOM ──────────────────────────────────────────────────────────
const btnRefresh     = document.getElementById('btn-refresh');
const statusBar      = document.getElementById('status-bar');
const listMestrado   = document.getElementById('list-mestrado');
const listLic        = document.getElementById('list-licenciatura');
const mediaMestrado  = document.getElementById('media-mestrado');
const mediaLic       = document.getElementById('media-licenciatura');
const secLic         = document.getElementById('sec-licenciatura');
const emptyState     = document.getElementById('empty-state');
const listSemestres  = document.getElementById('list-semestres');
const selectAno      = document.getElementById('select-ano');

// Elementos das Abas
const tabBtnGeral     = document.getElementById('tab-btn-geral');
const tabBtnSemestres = document.getElementById('tab-btn-semestres');
const contentGeral    = document.getElementById('content-geral');
const contentSemestres = document.getElementById('content-semestres');

// Elementos de Atualização do GitHub
const btnCheckUpdate   = document.getElementById('btn-check-update');
const checkUpdateIcon  = document.getElementById('check-update-icon');
const checkUpdateText  = document.getElementById('check-update-text');
const updateBanner     = document.getElementById('update-banner');
const newVersionTag    = document.getElementById('new-version-tag');
const btnReloadExt     = document.getElementById('btn-reload-ext');
const extVersionLabel  = document.getElementById('ext-version');

// ── Ao abrir o popup ──────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  // Inicializar indicador de versão no footer
  if (extVersionLabel) {
    const localVer = chrome.runtime.getManifest().version;
    extVersionLabel.textContent = `v${localVer}`;
  }

  inicializarDropdownAno(() => {
    carregarDoCache();
  });
  inicializarAbas();

  // Verificar atualizações em segundo plano silenciosamente
  verificarAtualizacaoGitHub(true);

  // Botão manual de verificação no rodapé
  if (btnCheckUpdate) {
    btnCheckUpdate.addEventListener('click', () => {
      verificarAtualizacaoGitHub(false);
    });
  }

  // Botão de recarregar a extensão em memória
  if (btnReloadExt) {
    btnReloadExt.addEventListener('click', () => {
      btnReloadExt.textContent = 'A recarregar...';
      btnReloadExt.disabled = true;
      setTimeout(() => {
        chrome.runtime.reload();
      }, 150);
    });
  }

  btnRefresh.addEventListener('click', () => {
    setStatus('loading', 'A atualizar...');
    btnRefresh.disabled = true;
    btnRefresh.classList.add('spinning');
    pedirNotasAoClip();
  });

  selectAno.addEventListener('change', () => {
    const selectedAno = selectAno.value;
    chrome.storage.local.set({ clip_selected_ano_id: selectedAno }, () => {
      setStatus('info', `A carregar cache de ${selectedAno - 1}/${selectedAno}...`);
      carregarDoCache();
      // Atualizar dados frescos do CLIP para este ano
      setStatus('loading', 'A obter dados frescos do CLIP...');
      btnRefresh.disabled = true;
      btnRefresh.classList.add('spinning');
      pedirNotasAoClip();
    });
  });
});

// ── Lógica de Alternância das Abas ───────────────────────────────────────────
function inicializarAbas() {
  const tabs = [
    { btn: tabBtnGeral, content: contentGeral },
    { btn: tabBtnSemestres, content: contentSemestres }
  ];

  tabs.forEach(tab => {
    tab.btn.addEventListener('click', () => {
      // Remover classe active de todos os botões e esconder conteúdos
      tabs.forEach(t => {
        t.btn.classList.remove('active');
        t.content.style.display = 'none';
      });
      // Ativar a aba clicada
      tab.btn.classList.add('active');
      tab.content.style.display = 'block';
      if (tab.content === contentGeral) {
        contentSemestres.style.display = 'none';
      } else {
        contentGeral.style.display = 'none';
      }
    });
  });
}

// ── Inicializar Dropdown de Anos Letivos ──────────────────────────────────────
function inicializarDropdownAno(callback) {
  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth();
  const maxYear = currentMonth >= 8 ? currentYear + 1 : currentYear;

  // Gerar opções de anos letivos (ano letivo atual e anteriores até 5 anos)
  selectAno.innerHTML = '';
  for (let y = maxYear; y >= maxYear - 5; y--) {
    const opt = document.createElement('option');
    opt.value = y.toString();
    opt.textContent = `${y - 1}/${y}`;
    selectAno.appendChild(opt);
  }

  // Carregar valor previamente guardado
  chrome.storage.local.get(['clip_selected_ano_id'], (result) => {
    if (result.clip_selected_ano_id) {
      selectAno.value = result.clip_selected_ano_id;
    } else {
      selectAno.value = maxYear.toString();
    }
    if (callback) callback();
  });
}

// ── Cache (chrome.storage.local) ──────────────────────────────────────────────
function carregarDoCache() {
  const selectedAno = selectAno.value || '2026';
  chrome.storage.local.get(['clip_notas_v2', `clip_notas_semestres_${selectedAno}`, 'clip_notas_timestamp'], (result) => {
    const overall = result.clip_notas_v2 || { licenciatura: [], mestrado: [] };
    const semestres = result[`clip_notas_semestres_${selectedAno}`] || [];

    const combined = {
      licenciatura: overall.licenciatura,
      mestrado: overall.mestrado,
      semestres: semestres
    };

    renderizarDashboard(combined);

    if (result.clip_notas_v2) {
      const ts = result.clip_notas_timestamp
        ? new Date(result.clip_notas_timestamp).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })
        : '?';
      setStatus('ok', `Atualizado às ${ts} — clica 🔄 para refrescar`);
    } else {
      setStatus('info', 'Sem dados em cache. Abre o CLIP e clica 🔄');
      mostrarVazio(combined.licenciatura.length === 0 && combined.mestrado.length === 0);
    }
  });
}

function guardarNoCache(dados, anoId) {
  const overall = {
    licenciatura: dados.licenciatura,
    mestrado: dados.mestrado
  };

  const saveObj = {
    clip_notas_v2: overall,
    clip_notas_timestamp: Date.now()
  };
  saveObj[`clip_notas_semestres_${anoId}`] = dados.semestres;

  chrome.storage.local.set(saveObj);
}

// ── Comunicação e Injeção do Parser ─────────────────────────────────────────
async function pedirNotasAoClip() {
  try {
    // Ler IDs do chrome.storage.local (guardados pelo content script)
    const ids = await chrome.storage.local.get(['clip_aluno_id', 'clip_inst_id']);
    const alunoId = ids.clip_aluno_id;
    const instId  = ids.clip_inst_id || '97747';
    const anoId   = selectAno.value || '2026';

    if (!alunoId) {
      setStatus('error', 'ID não encontrado. Abre o CLIP e navega numa página qualquer primeiro.');
      resetRefreshBtn();
      return;
    }

    // Procurar tab do CLIP aberta
    const tabs = await chrome.tabs.query({ url: '*://clip.fct.unl.pt/*' });
    if (tabs.length === 0) {
      setStatus('error', 'Abre o CLIP no browser e volta a tentar.');
      resetRefreshBtn();
      return;
    }

    const tab = tabs[0];

    // Injetar função diretamente no contexto da tab do CLIP
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      args:   [alunoId, instId, anoId],
      func:   async (alunoId, instId, anoId) => {
        try {
          // ── 1. FETCH & PARSE RESUMO (Para obter a totalidade das notas e mapeamento dos graus) ──
          const urlResumo = `https://clip.fct.unl.pt/utente/eu/aluno/situa%E7%E3o/resumo?aluno=${alunoId}&institui%E7%E3o=${instId}`;
          const respResumo = await fetch(urlResumo);
          if (!respResumo.ok) return { _error: `HTTP Resumo: ${respResumo.status}` };

          const bufResumo  = await respResumo.arrayBuffer();
          const htmlResumo = new TextDecoder('iso-8859-1').decode(bufResumo);
          const docResumo  = new DOMParser().parseFromString(htmlResumo, 'text/html');

          const tablesResumo = Array.from(docResumo.querySelectorAll('table'));
          let targetTableResumo = null;
          let iNome = 0, iEcts = 4, iClassif = 5;

          outer:
          for (const table of tablesResumo) {
            for (const row of Array.from(table.querySelectorAll('tr'))) {
              const cells = Array.from(row.cells);
              const texts = cells.map(el => el.textContent.trim().toLowerCase());
              const ni = texts.findIndex(t => t === 'unidade' || t.startsWith('unidade'));
              const ci = texts.findIndex(t => t.startsWith('classif'));
              if (ni !== -1 && ci !== -1) {
                const ei = texts.findIndex(t => t.includes('ects') || (t.includes('cr') && t.length < 20));
                targetTableResumo = table;
                iNome = ni; iClassif = ci;
                if (ei !== -1) iEcts = ei;
                break outer;
              }
            }
          }

          if (!targetTableResumo) {
            for (const table of tablesResumo) {
              const txt = table.textContent || '';
              if (txt.includes('(*)') && txt.includes('Unidade')) {
                targetTableResumo = table;
                iNome = 0; iEcts = 4; iClassif = 5;
                break;
              }
            }
          }

          if (!targetTableResumo) return { _error: 'Tabela de resumo não encontrada.' };

          let rowsResumo = Array.from(targetTableResumo.querySelectorAll('tr.linhas_pares, tr.linhas_impares'));
          if (!rowsResumo.length) {
            rowsResumo = Array.from(targetTableResumo.querySelectorAll('tr')).filter(tr => {
              const tds = Array.from(tr.cells);
              if (tds.length < 4) return false;
              return /\d/.test(tds[tds.length - 1].textContent.trim());
            });
          }

          const licenciatura = [];
          const mestrado     = [];
          const mestradoNamesSet = new Set();
          const licNamesSet = new Set();

          rowsResumo.forEach(tr => {
            const tds = Array.from(tr.cells);
            if (tds.length <= Math.max(iNome, iEcts, iClassif)) return;

            const nome       = tds[iNome].textContent.trim().replace(/^\(\d+\)\s*/, '').replace(/\s+/g, ' ');
            const ectsRaw    = tds[iEcts].textContent.trim().replace(',', '.');
            const classifRaw = tds[iClassif].textContent.trim();

            const ects       = parseFloat(ectsRaw);
            const isMestrado = classifRaw.includes('(*)');
            const nota       = parseFloat(classifRaw.replace('(*)', '').replace(',', '.').trim());

            if (!nome || isNaN(ects) || isNaN(nota)) return;

            const entrada = { nome, nota, ects };
            if (isMestrado) {
              mestrado.push(entrada);
              mestradoNamesSet.add(nome.toLowerCase());
            } else {
              licenciatura.push(entrada);
              licNamesSet.add(nome.toLowerCase());
            }
          });

          // Se após o parsing não há (*), mas existem cadeiras, assume todas no mestrado (robustez pós-transição)
          let finalMestrado = mestrado;
          let finalLicenciatura = licenciatura;
          if (mestrado.length === 0 && licenciatura.length > 0) {
            finalMestrado = licenciatura;
            finalLicenciatura = [];
            licenciatura.forEach(c => mestradoNamesSet.add(c.nome.toLowerCase()));
          }

          // ── 2. FETCH & PARSE RESULTADOS (Para obter a separação por semestres do ano corrente) ──
          const semestres = [];
          let debugResultados = '';
          try {
            const urlResultados = `https://clip.fct.unl.pt/utente/eu/aluno/ano_lectivo/resultados?ano_lectivo=${anoId}&aluno=${alunoId}&institui%E7%E3o=${instId}`;
            const respResultados = await fetch(urlResultados);
            if (respResultados.ok) {
              const bufRes  = await respResultados.arrayBuffer();
              const htmlRes = new TextDecoder('iso-8859-1').decode(bufRes);
              const docRes  = new DOMParser().parseFromString(htmlRes, 'text/html');

              const allTds = Array.from(docRes.querySelectorAll('td'));
              // Filtrar células que marcam os blocos de semestre
              const semTds = allTds.filter(td => {
                const txt = td.textContent.trim();
                return /^[12]º\s*(Sem|Tri)$/i.test(txt) || txt.toLowerCase() === 'melhoria' || txt.toLowerCase().includes('semestre');
              });

              semTds.forEach(td => {
                const semNome = td.textContent.trim();
                const parentTr = td.parentElement;
                if (!parentTr) return;

                // Aceder às tabelas contidas nas colunas adjacentes desta linha do semestre
                const siblingTds = Array.from(parentTr.cells).filter(cell => cell !== td);
                const tablesInSem = [];
                siblingTds.forEach(cell => {
                  tablesInSem.push(...Array.from(cell.querySelectorAll('table')));
                });

                const block = {
                  nome: semNome,
                  cadeiras: []
                };

                tablesInSem.forEach(table => {
                  const rows = Array.from(table.rows);
                  if (rows.length < 2) return;

                  // Garantir que é uma tabela de notas (tem cabeçalho com Unidade e Créditos/Resultado)
                  const headerText = table.textContent.toLowerCase();
                  if (!headerText.includes('unidade') || !headerText.includes('crédit')) return;

                  rows.forEach(tr => {
                    const tds = Array.from(tr.cells);
                    if (tds.length < 4) return;

                    const name = tds[0].textContent.trim().replace(/^\(\d+\)\s*/, '').replace(/\s+/g, ' ');
                    if (name === 'Unidade' || name === 'Unidades curriculares' || name.toLowerCase().includes('aprovação') || name.toLowerCase().includes('melhoria')) return;

                    const ectsRaw = tds[tds.length - 1].textContent.trim().replace(',', '.');
                    const ects = parseFloat(ectsRaw);
                    if (isNaN(ects)) return;

                    // Encontrar nota (maior valor numérico nas colunas centrais de época)
                    const grades = [];
                    for (let i = 1; i <= tds.length - 2; i++) {
                      const val = parseFloat(tds[i].textContent.trim().replace(',', '.'));
                      if (!isNaN(val)) {
                        grades.push(val);
                      }
                    }

                    const nota = grades.length > 0 ? Math.max(...grades) : null;
                    if (nota === null) return; // ignora se não tem nota lançada

                    // Classificar em Licenciatura ou Mestrado usando a cache global obtida no Resumo
                    const lowerName = name.toLowerCase();
                    let grau = 'licenciatura';
                    if (mestradoNamesSet.has(lowerName)) {
                      grau = 'mestrado';
                    } else if (licNamesSet.has(lowerName)) {
                      grau = 'licenciatura';
                    } else {
                      // Fallback por correspondência parcial
                      let foundMsc = false;
                      for (const mName of mestradoNamesSet) {
                        if (lowerName.includes(mName) || mName.includes(lowerName)) {
                          foundMsc = true;
                          break;
                        }
                      }
                      if (foundMsc) {
                        grau = 'mestrado';
                      } else if (finalLicenciatura.length === 0) {
                        // Se a licenciatura já não existe, tudo é mestrado
                        grau = 'mestrado';
                      }
                    }

                    block.cadeiras.push({
                      nome: name,
                      nota: nota,
                      ects: ects,
                      grau: grau
                    });
                  });
                });

                if (block.cadeiras.length > 0) {
                  semestres.push(block);
                }
              });
            } else {
              debugResultados = `Resultados HTTP ${respResultados.status}`;
            }
          } catch (errRes) {
            debugResultados = errRes.message;
          }

          // Deduplicação de Melhorias:
          // Se a cadeira existe no bloco de Melhoria e também em semestres normais,
          // atualiza a nota no semestre original e remove-a das Melhorias para não ficar repetida.
          const blocoMelhoria = semestres.find(s => s.nome.toLowerCase() === 'melhoria' || s.nome.toLowerCase().includes('melhoria'));
          if (blocoMelhoria) {
            const cadeirasFiltradas = [];
            blocoMelhoria.cadeiras.forEach(cMelhoria => {
              let encontrada = false;
              semestres.forEach(s => {
                if (s === blocoMelhoria) return;
                const cOriginal = s.cadeiras.find(c => c.nome.toLowerCase() === cMelhoria.nome.toLowerCase());
                if (cOriginal) {
                  encontrada = true;
                  // Substituir a nota se a de melhoria for superior
                  if (cMelhoria.nota !== null && (cOriginal.nota === null || cMelhoria.nota > cOriginal.nota)) {
                    cOriginal.nota = cMelhoria.nota;
                  }
                }
              });
              if (!encontrada) {
                // Se a melhoria é de um ano anterior (não está nos semestres deste ano), mantém no bloco
                cadeirasFiltradas.push(cMelhoria);
              }
            });

            blocoMelhoria.cadeiras = cadeirasFiltradas;

            // Se o bloco ficou vazio após a remoção de duplicados, remove-se o bloco inteiro
            if (blocoMelhoria.cadeiras.length === 0) {
              const idx = semestres.indexOf(blocoMelhoria);
              if (idx !== -1) semestres.splice(idx, 1);
            }
          }

          // Deduplicação dentro do próprio semestre (Intra-Semestre):
          // Caso a tabela de Melhorias tenha sido aninhada pelo CLIP dentro da própria célula
          // do semestre (ex: 2º Sem), removemos a cadeira repetida com a nota mais baixa.
          semestres.forEach(s => {
            const unicas = [];
            s.cadeiras.forEach(c => {
              const existente = unicas.find(uc => uc.nome.toLowerCase() === c.nome.toLowerCase());
              if (existente) {
                if (c.nota !== null && (existente.nota === null || c.nota > existente.nota)) {
                  existente.nota = c.nota;
                }
              } else {
                unicas.push(c);
              }
            });
            s.cadeiras = unicas;
          });

          return {
            licenciatura: finalLicenciatura,
            mestrado: finalMestrado,
            semestres: semestres,
            _debugResultados: debugResultados
          };

        } catch (err) {
          return { _error: err.message };
        }
      }
    });

    const result = results && results[0] && results[0].result;

    if (!result) {
      setStatus('error', 'Sem resposta da tab. Recarrega o CLIP.');
      resetRefreshBtn();
      return;
    }

    if (result._error) {
      setStatus('error', result._error);
      resetRefreshBtn();
      return;
    }

    guardarNoCache(result);
    renderizarDashboard(result);

    const agora = new Date().toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
    setStatus('ok', `Atualizado às ${agora}`);
    resetRefreshBtn();

  } catch (err) {
    setStatus('error', err.message || 'Erro inesperado.');
    resetRefreshBtn();
  }
}

// ── Renderização Geral e Semestres ───────────────────────────────────────────
function renderizarDashboard(dados) {
  const { mestrado, licenciatura, semestres } = dados;

  // 1. Renderizar Geral (Resumo)
  renderizarSecao(listMestrado, mediaMestrado, mestrado);

  if (licenciatura && licenciatura.length > 0) {
    renderizarSecao(listLic, mediaLic, licenciatura);
    secLic.style.display = 'block';
  } else {
    secLic.style.display = 'none';
  }

  // 2. Renderizar Semestres (Resultados)
  renderizarSemestresView(semestres);

  const temDados = mestrado.length > 0 || (licenciatura && licenciatura.length > 0);
  mostrarVazio(!temDados);
}

function renderizarSecao(lista, mediaEl, cadeiras) {
  lista.innerHTML = '';

  if (!cadeiras || cadeiras.length === 0) {
    lista.innerHTML = '<p class="sem-dados">Sem notas disponíveis.</p>';
    mediaEl.textContent = '--';
    return;
  }

  const ordenadas = [...cadeiras].sort((a, b) => b.nota - a.nota);

  ordenadas.forEach(c => {
    const item = document.createElement('div');
    item.className = 'grade-item';

    const pct = Math.min(100, (c.nota / 20) * 100);
    const corBarra = corDaNota(c.nota);

    item.innerHTML = `
      <div class="grade-info">
        <span class="grade-nome" title="${c.nome}">${c.nome}</span>
        <div class="grade-bar-wrap">
          <div class="grade-bar" style="width:${pct}%; background:${corBarra};"></div>
        </div>
      </div>
      <div class="grade-right">
        <span class="grade-nota" style="color:${corBarra}">${c.nota.toFixed(0)}</span>
        <span class="grade-ects">${c.ects % 1 === 0 ? c.ects : c.ects.toFixed(1)} ECTS</span>
      </div>
    `;
    lista.appendChild(item);
  });

  const media = calcularMedia(cadeiras);
  mediaEl.textContent = media !== null ? media.toFixed(2) : '--';
}

function renderizarSemestresView(semestres) {
  listSemestres.innerHTML = '';

  if (!semestres || semestres.length === 0) {
    listSemestres.innerHTML = '<p class="sem-dados">Sem dados por semestre. Clica em 🔄 para carregar do Resultados.</p>';
    return;
  }

  semestres.forEach(sem => {
    const block = document.createElement('div');
    block.className = 'semester-block';

    // Calcular médias do semestre
    const cMestrado = sem.cadeiras.filter(c => c.grau === 'mestrado');
    const cLic      = sem.cadeiras.filter(c => c.grau === 'licenciatura');

    const avgM = calcularMedia(cMestrado);
    const avgL = calcularMedia(cLic);

    // Header do bloco de Semestre
    let averagesHtml = '<div class="semester-averages">';
    if (avgM !== null) {
      averagesHtml += `
        <div class="sem-avg-badge m">
          <span class="sem-avg-lbl">Mestrado:</span>
          <span class="sem-avg-val">${avgM.toFixed(2)}</span>
        </div>`;
    }
    if (avgL !== null) {
      averagesHtml += `
        <div class="sem-avg-badge l">
          <span class="sem-avg-lbl">Licenciatura:</span>
          <span class="sem-avg-val">${avgL.toFixed(2)}</span>
        </div>`;
    }
    averagesHtml += '</div>';

    block.innerHTML = `
      <div class="semester-title">
        <span>${sem.nome}</span>
      </div>
      ${averagesHtml}
      <div class="semester-grades"></div>
    `;

    const gradesContainer = block.querySelector('.semester-grades');

    // Renderizar cada cadeira do semestre
    sem.cadeiras.forEach(c => {
      const item = document.createElement('div');
      item.className = 'grade-item';

      const pct = Math.min(100, (c.nota / 20) * 100);
      const corBarra = corDaNota(c.nota);
      const tagCls = c.grau === 'mestrado' ? 'm' : 'l';
      const tagTxt = c.grau === 'mestrado' ? 'Mestrado' : 'Licenciatura';

      item.innerHTML = `
        <div class="grade-info">
          <span class="grade-nome" title="${c.nome}">
            <span class="grade-tag ${tagCls}">${tagTxt}</span>${c.nome}
          </span>
          <div class="grade-bar-wrap">
            <div class="grade-bar" style="width:${pct}%; background:${corBarra};"></div>
          </div>
        </div>
        <div class="grade-right">
          <span class="grade-nota" style="color:${corBarra}">${c.nota.toFixed(0)}</span>
          <span class="grade-ects">${c.ects % 1 === 0 ? c.ects : c.ects.toFixed(1)} ECTS</span>
        </div>
      `;
      gradesContainer.appendChild(item);
    });

    listSemestres.appendChild(block);
  });
}

// ── Auxiliares ───────────────────────────────────────────────────────────────
function calcularMedia(cadeiras) {
  const comNota = cadeiras.filter(c => !isNaN(c.nota));
  if (comNota.length === 0) return null;
  const totalEcts  = comNota.reduce((s, c) => s + c.ects, 0);
  const totalPesos = comNota.reduce((s, c) => s + c.nota * c.ects, 0);
  return totalEcts > 0 ? totalPesos / totalEcts : null;
}

function corDaNota(nota) {
  if (nota >= 18) return '#4ade80'; // verde
  if (nota >= 14) return '#60a5fa'; // azul
  if (nota >= 10) return '#fbbf24'; // amarelo
  return '#f87171';                 // vermelho
}

function setStatus(tipo, mensagem) {
  statusBar.className = 'status-bar status-' + tipo;
  statusBar.textContent = textTruncate(mensagem, 80);
}

function textTruncate(str, max) {
  return str.length > max ? str.substring(0, max - 3) + '...' : str;
}

function mostrarVazio(sim) {
  emptyState.style.display = sim ? 'flex' : 'none';
}

function resetRefreshBtn() {
  btnRefresh.disabled = false;
  btnRefresh.classList.remove('spinning');
}

// ── Verificação de Atualizações GitHub ───────────────────────────────────────
const GITHUB_RAW_MANIFEST = 'https://raw.githubusercontent.com/Rafael03mbs/Extensao_clip_fct/main/manifest.json';

/**
 * Compara duas versões numéricas (ex: "1.1" vs "1.2" ou "1.1.1")
 * Retorna: 1 se v1 > v2, -1 se v1 < v2, 0 se iguais
 */
function compararVersoes(v1, v2) {
  if (!v1 || !v2) return 0;
  const p1 = v1.toString().split('.').map(n => parseInt(n, 10) || 0);
  const p2 = v2.toString().split('.').map(n => parseInt(n, 10) || 0);
  const maxLen = Math.max(p1.length, p2.length);

  for (let i = 0; i < maxLen; i++) {
    const n1 = p1[i] || 0;
    const n2 = p2[i] || 0;
    if (n1 > n2) return 1;
    if (n1 < n2) return -1;
  }
  return 0;
}

/**
 * Consulta o repositório GitHub para verificar se existe uma versão mais recente
 * @param {boolean} silencioso - Se true, não altera status bar quando já atualizado ou em caso de erro
 */
async function verificarAtualizacaoGitHub(silencioso = false) {
  const localVer = chrome.runtime.getManifest().version;

  if (!silencioso && btnCheckUpdate) {
    btnCheckUpdate.disabled = true;
    if (checkUpdateIcon) checkUpdateIcon.textContent = '⏳';
    if (checkUpdateText) checkUpdateText.textContent = 'A verificar...';
  }

  try {
    const url = `${GITHUB_RAW_MANIFEST}?_nocache=${Date.now()}`;
    const resp = await fetch(url, { cache: 'no-store' });

    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }

    const remoteData = await resp.json();
    const remoteVer = remoteData.version;

    if (remoteVer && compararVersoes(remoteVer, localVer) > 0) {
      // Existe uma versão mais recente no GitHub!
      if (newVersionTag) newVersionTag.textContent = `v${remoteVer}`;
      if (updateBanner) updateBanner.style.display = 'flex';

      if (!silencioso) {
        setStatus('ok', `Nova versão v${remoteVer} disponível no GitHub!`);
      }
    } else {
      // Já se encontra atualizado
      if (updateBanner) updateBanner.style.display = 'none';

      if (!silencioso) {
        setStatus('ok', `A extensão já está na versão mais recente (v${localVer}).`);
      }
    }
  } catch (err) {
    console.warn('Não foi possível verificar atualizações no GitHub:', err);
    if (!silencioso) {
      setStatus('error', 'Erro ao consultar o GitHub. Verifica a tua ligação.');
    }
  } finally {
    if (!silencioso && btnCheckUpdate) {
      btnCheckUpdate.disabled = false;
      if (checkUpdateIcon) checkUpdateIcon.textContent = '⚡';
      if (checkUpdateText) checkUpdateText.textContent = 'Verificar Atualizações';
    }
  }
}

