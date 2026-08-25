# Extensao CLIP FCT

Extensao de navegador desenvolvida sob a especificacao Manifest V3 para navegadores baseados no Chromium (Google Chrome, Microsoft Edge, Brave, Opera). O objetivo deste projeto e modernizar a interface grafica e expandir as capacidades de visualizacao academica do portal CLIP (Complexo Integrado de Apoio aos Processos Academicos) da FCT NOVA.

---

## 1. Descricao Geral

O portal CLIP e a plataforma academica utilizada pela Faculdade de Ciencias e Tecnologia da Universidade NOVA de Lisboa. Esta extensao injeta melhorias visuais e disponibiliza um painel de controlo (dashboard) local para consulta rapida de classificacoes, calculo ponderado de medias por creditos ECTS e agregacao por semestre e ano letivo.

---

## 2. Funcionalidades Principais

- **Dashboard Integrado:**
  - Consulta rapida de unidades curriculares concluidas diretamente a partir do popup da extensao.
  - Calculo automatico da media global ponderada pelos creditos ECTS atribuidos a cada unidade curricular.
  - Distincao e segregacao estruturada entre unidades curriculares de Licenciatura e Mestrado.
  - Agrupamento de notas por ano letivo e semestre com detalhe de creditos e classificacao obtida.

- **Modernizacao Visual:**
  - Injecao de folhas de estilo CSS personalizadas sobre a estrutura HTML do portal CLIP.
  - Tipografia otimizada, espacamento e contrastes melhorados para maior legibilidade.
  - Adaptacao de tabelas e paineis de navegacao para uma experiencia de utilizador contemporanea.

- **Processamento e Resiliencia Local:**
  - Suporte a decodificacao de codificacao de carateres ISO-8859-1 (utilizada pelo servidor legado do portal).
  - Armazenamento em memoria cache local (`chrome.storage.local`) para visualizacao instantanea sem necessidade de requisicoes repetidas a cada abertura do painel.
  - Atualizacao sob demanda via botao de sincronizacao.

---

## 3. Arquitetura do Projeto

A extensao segue o modelo de isolamento de contexto do Manifest V3:

```
clip_extensao/
|-- manifest.json   # Configuracao da extensao, permissoes e regras de execucao
|-- content.js      # Script de conteudo injetado no dominio clip.fct.unl.pt (parser e bridges)
|-- styles.css      # Folha de estilo injetada para modernizacao visual do portal
|-- popup.html      # Estrutura visual e estilizacao da janela popup do dashboard
|-- popup.js        # Logica do dashboard, manipulacao do storage, calculos de medias e renderizacao
`-- README.md       # Documentacao tecnica e legal do projeto
```

### Permissoes Utilizadas

- `storage`: Armazenamento local das notas e configuracoes do utilizador na maquina do proprio cliente.
- `tabs` e `activeTab`: Detecao do separador ativo para comunicacao e sincronizacao de dados quando o utilizador se encontra no portal CLIP.
- `scripting`: Execucao pontual de rotinas auxiliares no contexto da pagina.
- `host_permissions` (`*://clip.fct.unl.pt/*`): Acesso exclusivo as rotas do dominio do portal academico para leitura das paginas de situacao escolar autenticadas.

---

## 4. Instalacao e Execucao em Modo de Programador

Para instalar e executar a extensao localmente:

1. Faca o clone ou o download deste repositorio para o seu computador:
   ```bash
   git clone https://github.com/Rafael03mbs/Extens-o_clip_fct.git
   ```
2. Abra o navegador baseado em Chromium (ex: Google Chrome) e aceda ao gestor de extensoes:
   ```
   chrome://extensions
   ```
3. No canto superior direito, ative a opcao **Modo de programador** (Developer mode).
4. No canto superior esquerdo, clique em **Carregar expandida** (Load unpacked).
5. Selecione a pasta raiz deste projeto (`clip_extensao`).
6. A extensao ficara ativa e visivel na barra de ferramentas do navegador.

---

## 5. Instrucoes de Utilizacao

1. Aceda ao portal do CLIP (`https://clip.fct.unl.pt`) e efetue a sua autenticacao habitual.
2. Navegue para a secao de aluno / resumo de situacao academica.
3. Clique no icone da extensao na barra do navegador.
4. Caso as notas nao sejam exibidas de imediato, clique no botao de sincronizacao no cabecalho do popup para carregar e calcular os dados em cache.

---

## 6. Privacidade e Seguranca

- **Tratamento 100% Local:** Todo o processamento de dados, analise sintatica de HTML (parsing) e calculo de medias ocorrem estritamente no motor JavaScript do navegador do utilizador.
- **Ausencia de Servidores Externos:** Nenhum dado pessoal, credencial de acesso, numero de estudante ou nota e recolhido, enviado ou transmitido para servidores de terceiros.
- **Autenticacao Preservada:** A extensao nao armazena nem intercepta palavras-passe. O acesso aos dados escolares depende integralmente da sessao ativa e autenticada que o utilizador ja mantem com o CLIP.

---

## 7. Isencao de Responsabilidade e Termos Legais (Disclaimer)

### 7.1. Ausencia de Vinculo Institucional
Este projeto e uma iniciativa independente de caracter estritamente educacional e pessoal. Nao possui qualquer afiliao, associacao, patrocinio, aprovacao ou aprovacao formal pela **Faculdade de Ciencias e Tecnologia da Universidade NOVA de Lisboa (FCT NOVA)** ou pela **Universidade NOVA de Lisboa (UNL)**. A denominacao "CLIP", marcas e direitos associados ao sistema de informacao academico pertencem aos seus respetivos titulares.

### 7.2. Isencao de Garantias e Responsabilidade Operacional
O software e disponibilizado "tal como esta" (*as is*), sem garantias de qualquer natureza, expressas ou implicitas, incluindo, sem limitacao, garantias de funcionamento ininterrupto, adequacao a finalidades especificas, integridade de dados ou conformidade com alteracoes futuras nos sistemas da instituicao. Em caso algum o autor ou mantenedores poderao ser responsabilizados por quaisquer danos diretos, indiretos, incidentais ou consequenciais decorrentes da utilizacao, incapacidade de utilizacao ou interpretacao dos dados apresentados por esta ferramenta. Os dados oficiais sao exclusivamente os disponibilizados diretamente pelos servicos academicos no portal institucional.

### 7.3. Publicacao e Distribuicao por Terceiros
O codigo-fonte e disponibilizado para fins de consulta, estudo e desenvolvimento pessoal. O autor deste repositorio nao assume qualquer dever ou responsabilidade decorrente da redistribuicao, publicacao em lojas publicas de extensoes (tais como Chrome Web Store, Microsoft Edge Add-ons ou similares), bifurcacao (*forking*) ou comercializacao deste software por terceiros. Qualquer entidade ou individuo que publique, empacote ou redistribua este codigo assume total e exclusiva responsabilidade legal, civil e regulamentar pelo seu ato, devendo cumprir todas as politicas aplicaveis das plataformas de distribuicao e a legislacao de protecao de dados em vigor.
