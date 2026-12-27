/** The player: skills, and moving the game. */
export const player = {
  'player.title': 'A tua ficha',
  'player.open': 'Ver a tua ficha',
  'player.openSkill': 'Ver a tua ficha. {department}: nível {level} de {max}',
  'player.level': 'Nível {level}',
  'player.levelUp': '{department}: nível {level}!',
  'player.levelOf': 'Nível {level} de {max}',
  'player.next': 'Faltam {points} pontos para o nível {level}.',
  'player.nextOne': 'Falta 1 ponto para o nível {level}.',
  'player.top': 'Já não há nível acima.',
  'player.slower': 'Demoras mais {percent} do que no nível {level}.',
  'player.faster': 'Demoras menos {percent} do que no nível {level}.',
  'player.same': 'Demoras o mesmo que no nível {level}.',
  'player.returns': 'Voltam {percent} das reparações.',
  'player.grow': 'Aprendes com o trabalho que fazes. O que aprendes fica contigo quando vendes a empresa.',
} satisfies Record<`player.${string}`, string>;
