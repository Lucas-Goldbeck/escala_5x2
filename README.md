# GCONT · Jornadas e escalas

Protótipo web local para planejar jornadas, escalas e cobertura. O repositório original não continha uma aplicação, backend, sistema de login, biblioteca de componentes nem arquivos de identidade visual; por isso, esta versão é uma aplicação autônoma em HTML, CSS e JavaScript sem dependências de build.

## Executar

Com Python instalado, na pasta do projeto:

```powershell
python -m http.server 8080
```

Abra `http://localhost:8080`. O protótipo grava os dados no `localStorage` do navegador e inicia com uma empresa e empregados fictícios. Use **Sobre este ambiente → Restaurar dados fictícios** para voltar ao estado inicial.

## O que está implementado

- Painel por empresa com cenários, empregados, tarefas pendentes e alertas.
- Cadastro de empresas, equipes, unidades e empregados, com jornada atual, horários, intervalos, remuneração-base e médias variáveis.
- Importação de CSV com modelo baixável, validação, erros por linha, prévia e confirmação. Os campos inválidos não são importados sem aviso.
- Cenários independentes nos modelos 5x2, 6x1, 12x36 e personalizado. A grade permite editar folgas por empregado em ciclos de 1, 2 ou 4 semanas.
- Cálculo visível de horas líquidas, comparação individual, resumo por equipe e cobertura por dia e hora.
- Dimensionamento agregado usando horas de operação, postos simultâneos, jornada de referência e disponibilidade editável.
- Checklist configurável com fase, cenário, responsável, prazo, estado, autor da alteração e data.
- Prévia configurável por empresa de comunicado, minuta e relatório, com campos automáticos; impressão pelo navegador para gerar PDF; exportação CSV compatível com planilhas.
- Aprovação de documentos em rascunho com perfil e data; nenhum envio externo.
- Aprovação de cenários com perfil, data, versão e histórico; parâmetros de regra com fonte, responsável, vigência e versões.
- Perfis de consulta, edição, aprovação e administração simulados para apresentar a interface e os respectivos botões.

## Limites desta demonstração

Use somente dados fictícios. A aplicação não implementa autenticação real, autorização no servidor, isolamento seguro entre clientes, criptografia, auditoria imutável, regras de retenção, importação XLSX ou integração com folha, contratos e ponto. Os perfis e separação por empresa são controles de interface e de organização dos registros no navegador, não controles de segurança. A auditoria e as versões também podem ser alteradas por quem controla o navegador.

Os cálculos são operacionais e mostram as entradas e os métodos. Não há premissas legais padrão. DSR, reflexos, adicionais, encargos e limites legais ficam sem cálculo até validação específica. O protótipo registra como os feriados devem ser tratados e suas datas, mas não aplica exceções de calendário à grade semanal. O dimensionamento agregado não resolve automaticamente distribuição de turnos ou ausências por função. A escala usa um horário padrão por cenário, não mantém um horário diferente por dia ou turno de cada empregado. A cobertura usa blocos conservadores de uma hora; calendários reais, turnos em datas específicas e a continuidade de cobertura em viradas de dia precisam de validação. As exportações são CSV; o PDF é produzido pela impressão do navegador.

## Integração de marca

O nome GCONT aparece como texto simples. Nenhum logo oficial ou manual de marca estava presente no repositório. A paleta e os componentes de `styles.css` são provisórios. Quando a GCONT fornecer os ativos, coloque o logo oficial em `assets/gcont-logo.svg`, substitua o texto do slot `data-brand-slot="official-logo"` em `index.html` pelo arquivo aprovado e ajuste as variáveis de cor e tipografia em `styles.css` ao manual oficial.

## Próxima etapa para produção

Integrar o módulo à arquitetura e ao provedor de identidade oficiais da GCONT; impor autorização e escopo de empresa no backend; persistir em banco com controles de acesso e criptografia; implementar trilha de auditoria imutável e políticas de retenção; revisar regras e fórmulas com os responsáveis; e validar acessibilidade, segurança, importação/exportação e fluxos com dados de teste autorizados.
