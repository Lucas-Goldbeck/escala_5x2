# GCONT · Jornadas & Escalas

Simulador temporário, em português, para clientes compararem jornadas e cobertura operacional. A página é uma aplicação estática em HTML, CSS e JavaScript, sem dependências de build nem integração de servidor para os cálculos.

## Executar localmente

Com Python instalado, na pasta do projeto:

```powershell
python -m http.server 8080
```

Abra `http://localhost:8080`.
O atalho `http://localhost:8080/atual` abre a seção **Escala atual**.

## Privacidade da simulação

Os valores são mantidos nos campos da página e em memória JavaScript enquanto a página está aberta. O código não grava os valores em banco de dados ou arquivos, não usa cookies, `localStorage`, `sessionStorage` ou `IndexedDB`, não possui formulário de envio e não implementa logs, analytics ou telemetria. A política CSP bloqueia conexões de rede iniciadas pelo JavaScript (`connect-src 'none'`). O servidor entrega os arquivos estáticos da aplicação; os campos preenchidos não são enviados. A hospedagem ainda pode registrar metadados de acesso aos arquivos estáticos, sem receber os valores da simulação.

**Limpar simulação** apaga os campos, códigos temporários e resultados imediatamente. Os eventos `pagehide` e `pageshow` limpam o estado ao sair, atualizar, fechar ou retornar à página. A aplicação inicia vazia e não recupera valores após recarga.

Use apenas códigos genéricos como `P01` e `EQUIPE-A`. Não informe nomes, documentos ou dados pessoais.

## O que a tela oferece

- Parâmetros da operação: dias, abertura, fechamento, pessoas simultâneas necessárias, referência semanal opcional e ciclo de 1, 2 ou 4 semanas.
- Meta de cobertura variável por dia e faixa horária, com uma meta padrão opcional repetida nas semanas do ciclo.
- Descrição da escala atual e proposta por código temporário, com dias, horários, intervalo e equipe/turno opcional.
- Modelos configuráveis 5x2, 6x1, 12x36 e personalizado, com grade editável por semana.
- Comparação de horas líquidas, dias trabalhados, folgas e cobertura por blocos de uma hora.
- Alertas para dados ausentes, cobertura abaixo da meta e divergência entre o modelo escolhido e a grade.
- Fórmula explícita para a demanda bruta de cobertura: soma da duração de cada faixa multiplicada pela meta informada para aquele dia e horário.

## Premissas e limites

A grade de quatro semanas é uma aproximação de ciclo mensal, sem datas reais. A cobertura usa blocos de uma hora; se um intervalo cruza qualquer parte de um bloco, a pessoa não conta naquele bloco. A grade semanal não aplica feriados, faltas ou ausências. Os resultados são aritmética descritiva dos dados informados, sem inferência ou conclusão jurídica.

Quadro de pessoas e custos ficam indisponíveis até a GCONT fornecer metodologia revisada e versionada. Nenhum limite legal é presumido.

## Identidade visual

A página usa preto, amarelo `#FAD32B`, branco e tons neutros. O cabeçalho exibe o logo completo original em `assets/GCONT.png`. O rodapé reserva um espaço separado para o símbolo isolado “G” (`assets/gcont-symbol.png`), que ainda não está disponível; até lá, usa fallback textual. A imagem completa é exibida como foi adicionada, sem recriação ou alteração.

A publicação em endereço de clientes e a configuração de hospedagem não fazem parte deste repositório.
