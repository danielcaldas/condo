/** What the "?" buttons explain, and who is on a task. */
export const help = {
  'help.about': 'O que é: {about}',
  'help.reputation': 'Com boa reputação, há mais pedidos, aceitam melhor os teus preços e abrem-se bairros novos. Sobe com condomínios calmos e desce {loss} pontos por cada um que perdes.',
  'help.anger': 'Sobe todos os dias com o que está fora do prazo. Num dia sem atrasos, desce {cool}.',
  'help.stars.about': 'Estrelas',
  'help.stars': 'Mais estrelas, trabalho mais rápido. Na manutenção, também há menos avarias que voltam.',
  'help.accuracy': 'A hipótese de acertar à primeira. Se falhar, faz tudo outra vez, e à segunda acerta sempre.',
  'help.price': 'Vem do trabalho e das viagens que o condomínio deve dar. Se pedires mais, é menos provável que aceitem.',
  'help.price.about': 'Preço sugerido',
  'help.task.open': '{who}: abrir a ficha. {task}',
  'help.building.who': 'Quem está neste prédio',
  'help.building.more': '+{count}',
  'help.task.mine': 'Tu: {task}',
} satisfies Record<`help.${string}`, string>;
