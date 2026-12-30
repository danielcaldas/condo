/** What the page itself says: loading, saving and things that go wrong. */
export const app = {
  'app.loading': 'A montar a vila…',

  'app.map.failed': 'O mapa não quis abrir',
  'app.map.lost': 'O mapa apagou-se',
  'app.map.detail': 'A empresa não para por isso: trata de tudo no computador.',
  'app.map.retry': 'Tentar outra vez',
  'app.map.goOn': 'Seguir sem mapa',

  'app.unsaved.title': 'Este jogo não vai ficar guardado',
  'app.unsaved.detail': 'O navegador não deixa guardar o progresso. Joga à vontade, mas se fechares a página, lá se vai a empresa.',
  'app.unsaved.close': 'Percebi',

  'app.otherTab.title': 'O jogo está aberto noutro separador',
  'app.otherTab.detail': 'É esse que fica guardado. O que fizeres aqui já não conta: recarrega a página para apanhares o outro onde ele ficou.',
  'app.otherTab.reload': 'Recarregar',

  'app.away.title': 'O jogo esperou por ti',
  'app.away.detail': 'Passaram {minutes} minutos sem dares sinal, por isso parámos o relógio. E da próxima vez? Podes mudar de ideias nas Finanças.',
  'app.away.pause': 'Pausar o jogo quando eu não estou aqui',
  'app.away.goOn': 'Não pausar, continuar sempre',

  'app.broken.title': 'O teu jogo guardado não abre',
  'app.broken.corrupt': 'O ficheiro está estragado e não há fita-cola que lhe valha. Fica guardado à parte, mas o melhor é começar de novo.',
  'app.broken.version': 'Foi guardado por outra versão do jogo. Experimenta recarregar a página. Se não resultar, ele fica guardado à parte e tu começas de novo.',
  'app.broken.newGame': 'Começar um jogo novo',

  'app.crash.title': 'O jogo tropeçou',
  'app.crash.detail': 'A culpa não é tua. Recarrega a página para voltares ao último momento guardado. Se ele tropeçar sempre no mesmo sítio, só resta começar um jogo novo.',
  'app.crash.reload': 'Recarregar a página',
  'app.crash.newGame': 'Começar um jogo novo',
  'app.crash.question': 'Deixar esta empresa?',
  'app.crash.questionDetail': 'O jogo guardado fica à parte e começas do zero, numa vila nova.',
  'app.crash.confirm': 'Começar do zero',
} satisfies Record<`app.${string}`, string>;
