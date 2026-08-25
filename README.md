# Extensão CLIP FCT

Extensão de navegador desenvolvida sob a especificação Manifest V3 para navegadores baseados em Chromium (Google Chrome, Microsoft Edge, Brave, Opera). O objetivo deste projeto é modernizar a interface gráfica e expandir as capacidades de consulta e acompanhamento académico no portal CLIP (Complexo Integrado de Apoio aos Processos Académicos) da FCT NOVA.

---

## 1. Descrição Geral

O CLIP é a plataforma de gestão académica da Faculdade de Ciências e Tecnologia da Universidade NOVA de Lisboa. Esta extensão introduz melhorias visuais na navegação e disponibiliza um painel de controlo (*dashboard*) local para consulta rápida de classificações, cálculo automático da média ponderada por créditos ECTS e agregação de unidades curriculares por semestre e ano letivo.

---

## 2. Funcionalidades Principais

- **Painel de Controlo (*Dashboard*):**
  - Consulta imediata de unidades curriculares concluídas a partir do menu da extensão.
  - Cálculo automático da média global ponderada pelos créditos ECTS de cada unidade curricular.
  - Separação clara e estruturada entre o ciclo de Licenciatura e o ciclo de Mestrado.
  - Agregação e filtragem de classificações por ano letivo e semestre.

- **Modernização Visual:**
  - Aplicação de folhas de estilo CSS personalizadas sobre a estrutura do portal CLIP.
  - Tipografia otimizada, espaçamentos consistentes e contraste calibrado para maior legibilidade.
  - Reorganização visual de tabelas e menus de navegação.

- **Processamento e Resiliência Local:**
  - Compatibilidade com a descodificação de caracteres no padrão ISO-8859-1 (utilizado pelo servidor do portal).
  - Armazenamento em memória local da extensão (`chrome.storage.local`) para consulta instantânea sem necessidade de pedidos de rede redundantes.
  - Sincronização e atualização de dados a pedido através do botão de atualização.

---

## 3. Arquitetura do Projeto

A extensão segue o modelo de isolamento de contexto e segurança definido pelo Manifest V3:

```
clip_extensao/
├── manifest.json   # Configuração da extensão, permissões e regras de execução
├── content.js      # Script de conteúdo injetado no domínio clip.fct.unl.pt
├── styles.css      # Folha de estilos para modernização visual da interface
├── popup.html      # Estrutura do painel de controlo (popup)
├── popup.js        # Lógica de processamento, cálculo de médias e renderização
└── README.md       # Documentação técnica e enquadramento legal
```

### Permissões Utilizadas

- `storage`: Armazenamento local das classificações e preferências no próprio dispositivo do utilizador.
- `tabs` e `activeTab`: Deteção do separador ativo para sincronização de dados quando o utilizador se encontra no portal CLIP.
- `scripting`: Execução pontual de rotinas no contexto da página para extração de informação.
- `host_permissions` (`*://clip.fct.unl.pt/*`): Acesso estrito e exclusivo às hiperligações do portal académico para leitura da situação escolar autenticada.

---

## 4. Instalação em Modo de Programador

Para instalar e executar a extensão localmente no navegador:

1. Clone o repositório para o seu computador:
   ```bash
   git clone https://github.com/Rafael03mbs/Extens-o_clip_fct.git
   ```
2. Abra um navegador baseado em Chromium e aceda à página de gestão de extensões:
   ```
   chrome://extensions
   ```
3. No canto superior direito, ative a opção **Modo de programador**.
4. No canto superior esquerdo, clique no botão **Carregar expandida**.
5. Selecione a pasta raiz do projeto (`clip_extensao`).
6. A extensão ficará ativa e disponível na barra de ferramentas do navegador.

---

## 5. Instruções de Utilização

1. Aceda ao portal do CLIP (`https://clip.fct.unl.pt`) e inicie sessão com as suas credenciais institucionais.
2. Navegue até à secção de situação escolar / resumo do aluno.
3. Abra o painel da extensão através do ícone na barra do navegador.
4. Se os dados não surgirem de imediato, prima o botão de sincronização no cabeçalho do painel para efetuar a leitura e guardar os dados em memória local.

---

## 6. Privacidade e Segurança

- **Processamento Exclusivamente Local:** A extração de dados, a análise da estrutura HTML e o cálculo de médias são executados integralmente no motor de JavaScript do navegador do utilizador.
- **Ausência de Comunicação com Servidores Externos:** Nenhum dado pessoal, número de estudante, credencial de acesso ou classificação escolar é recolhido, transmitido ou armazenado em servidores externos ou plataformas de terceiros.
- **Segurança da Sessão:** A extensão não interceta nem armazena palavras-passe. O acesso à informação académica depende exclusivamente da sessão ativa e autenticada que o utilizador mantém diretamente com o CLIP.

---

## 7. Isenção de Responsabilidade e Termos Legais

### 7.1. Ausência de Vínculo Institucional
Este projeto constitui uma iniciativa independente, de caráter estritamente pessoal e educacional. Não possui qualquer vínculo oficial, afiliação, associação, patrocínio ou aprovação por parte da **Faculdade de Ciências e Tecnologia da Universidade NOVA de Lisboa (FCT NOVA)** ou da **Universidade NOVA de Lisboa (UNL)**. A designação "CLIP", logótipos e marcas institucionais associadas são propriedade exclusiva dos respetivos titulares.

### 7.2. Isenção de Garantias e Responsabilidade
O software é disponibilizado no estado em que se encontra (*as is*), sem garantias de qualquer natureza, expressas ou implícitas, incluindo, mas não se limitando a, garantias de funcionamento contínuo, ausência de erros, adequação a fins específicos ou conformidade com futuras alterações técnicas no portal institucional. Em circunstância alguma o autor ou colaboradores poderão ser responsabilizados por quaisquer danos diretos, indiretos, incidentais ou consequenciais resultantes da utilização, incapacidade de utilização ou interpretação das informações fornecidas por esta ferramenta. Os únicos registos e cálculos com valor oficial são os emitidos diretamente pelos serviços académicos no portal institucional.

### 7.3. Publicação e Distribuição por Terceiros
O código-fonte é disponibilizado para fins de consulta, estudo e desenvolvimento pessoal. O autor não assume qualquer obrigação, dever de suporte ou responsabilidade decorrente da redistribuição, publicação em lojas oficiais de extensões (tais como a Chrome Web Store, Microsoft Edge Add-ons ou equivalentes), derivação de versões (*forks*) ou eventual comercialização efetuada por terceiros. Qualquer entidade ou indivíduo que publique, empacote ou redistribua este software assume a responsabilidade integral, civil e regulamentar pelos seus atos, incluindo a obrigação de cumprir as políticas das respetivas plataformas de distribuição e a legislação de proteção de dados em vigor.
