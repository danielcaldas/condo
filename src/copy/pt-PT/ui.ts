/** Interface texts. Each window has its own block, so people working on different windows stay apart. */

const frame = {
  'ui.cash': 'Dinheiro',
  'ui.calendar': 'Calendário',
  'ui.week': 'semana {week}',
  'ui.dayProgress': 'Dia a decorrer',
  'ui.reputation': 'Reputação',
  'ui.pause': 'Pausa',
  'ui.resume': 'Continuar',
  'ui.paused': 'Em pausa',
  'ui.pausedDetail': 'Ninguém mexe uma palha.',
  'ui.cannotActNow': 'Agora não dá: o relógio está parado.',
  'ui.computer': 'Computador',
  'ui.programs': 'Programas do computador',
  'ui.close': 'Fechar',
  'ui.closeWindow': 'Fechar {window}',
  'ui.moveWindow': 'Mover {window}',
  'ui.moveHint': 'Arrasta, ou usa as setas do teclado',
  'ui.cancel': 'Cancelar',
  'ui.more': 'E mais {count}. Respira fundo.',
  'ui.perWeek': '{amount} por semana',
};

const firstShop = {
  'ui.firstShop.title': 'Onde abrimos a loja?',
  'ui.firstShop.intro': 'A primeira é por conta da casa. Quanto mais perto dos prédios, menos sola gastas.',
  'ui.firstShop.lot': 'Terreno {number}',
  'ui.firstShop.toFirst': 'Até ao 1.º prédio',
  'ui.firstShop.toOthers': 'Média do bairro',
  'ui.firstShop.seconds': '{seconds} s',
  'ui.firstShop.choose': 'Abrir aqui',
};

const clay = {
  'ui.stars': '{value} de {max} estrelas',
  'ui.less': 'Diminuir {label}',
  'ui.moreOf': 'Aumentar {label}',
  'ui.invalidNumber': 'Isto não parece um número. Tenta algo como 120,50.',
  'ui.outOfRange': 'Tem de ficar entre {min} e {max}.',
};

const game = {
  'ui.size.S': 'Pequeno',
  'ui.size.M': 'Médio',
  'ui.size.L': 'Grande',
  'ui.department.office': 'Escritório',
  'ui.department.cleaning': 'Limpeza',
  'ui.department.maintenance': 'Manutenção',
  'ui.task.bill': 'Pagar conta',
  'ui.task.email': 'Responder a email',
  'ui.task.cleaning': 'Limpeza das escadas',
  'ui.task.issue': 'Avaria',
  'ui.task.proposal': 'Preparar proposta',
  'ui.task.majorRepair': 'Tratar de obra grande',
  'ui.task.inspection': 'Vistoria prometida',
  'ui.task.meeting': 'Assembleia de condóminos',
  'ui.issue.brokenGlass': 'Vidro partido',
  'ui.issue.stuckDoor': 'Porta encravada',
  'ui.issue.deadLight': 'Luz da escada fundida',
  'ui.issue.leakingPipe': 'Cano a pingar',
  'ui.issue.alarmFault': 'Alarme avariado',
  'ui.issue.stuckElevator': 'Elevador parado',
  'ui.issue.powerFailure': 'Falha de luz',
  'ui.issue.waterFailure': 'Falta de água',
  'ui.issue.pumpFailure': 'Bomba de água avariada',
  'ui.issue.elevatorCrash': 'Queda do elevador',
  'ui.issue.fire': 'Incêndio',
  'ui.due.late': 'Em atraso',
  'ui.due.today': 'Só até hoje',
  'ui.due.tomorrow': 'Até amanhã',
  'ui.due.days': 'Faltam {days} dias',
  'ui.start': 'Tratar',
};

const buildings = {
  'ui.buildings.title': 'Condomínios',
  'ui.buildings.empty': 'Ainda não geres nenhum condomínio',
  'ui.buildings.emptyDetail': 'Envia uma proposta e cruza os dedos.',
  'ui.buildings.anger': 'Irritação {anger}',
  'ui.buildings.tasks': 'Por tratar: {count}',
  'ui.buildings.late': '{count} em atraso',
};

const building = {
  'ui.building.title': 'Condomínio',
  'ui.building.anger': 'Irritação',
  'ui.building.contract': 'Contrato',
  'ui.building.todo': 'Por tratar',
  'ui.building.quiet': 'Tudo em ordem',
  'ui.building.quietDetail': 'Aproveita. Não costuma durar.',
  'ui.building.show': 'Ver no mapa',
};

const inbox = {
  'ui.inbox.title': 'Caixa de entrada',
  'ui.inbox.empty': 'Nada por ler',
  'ui.inbox.emptyDetail': 'Guarda este momento. É raro.',
  'ui.inbox.bills': 'Contas',
  'ui.inbox.emails': 'Emails',
};

const workers = {
  'ui.workers.title': 'Funcionários',
  'ui.workers.empty': 'Por enquanto, és só tu',
  'ui.workers.emptyDetail': 'Passa pela bolsa de emprego quando já não tiveres mãos a medir.',
  'ui.workers.free': 'À espera de trabalho',
  'ui.workers.absent': 'Faltou hoje',
  'ui.workers.travelling': 'A caminho: {task}',
  'ui.workers.working': 'Em serviço: {task}',
};

const jobs = {
  'ui.jobs.title': 'Bolsa de emprego',
  'ui.jobs.empty': 'Ninguém à procura de emprego',
  'ui.jobs.emptyDetail': 'Há caras novas todas as segundas-feiras.',
  'ui.jobs.hire': 'Contratar',
};

const proposals = {
  'ui.proposals.title': 'Propostas',
  'ui.proposals.empty': 'Ninguém pediu proposta',
  'ui.proposals.emptyDetail': 'Os clientes aparecem na loja. Mantém a porta aberta.',
  'ui.proposals.open': 'Por enviar',
  'ui.proposals.sent': 'À espera de resposta',
};

const finances = {
  'ui.finances.title': 'Finanças',
  'ui.finances.fees': 'Quotas dos condomínios',
  'ui.finances.wages': 'Ordenados',
  'ui.finances.rent': 'Rendas das lojas',
  'ui.finances.total': 'Numa semana normal',
  'ui.finances.note': 'Não conta com comissões nem fins de semana.',
};

const shops = {
  'ui.shops.title': 'Lojas',
  'ui.shops.number': 'Loja {number}',
  'ui.shops.next': 'A próxima loja custa {price}.',
  'ui.shops.empty': 'Ainda sem loja',
  'ui.shops.emptyDetail': 'Escolhe primeiro um terreno no mapa.',
};

export const ui = {
  ...frame, ...firstShop, ...clay, ...game, ...buildings, ...building, ...inbox, ...workers, ...jobs,
  ...proposals, ...finances, ...shops,
} satisfies Record<`ui.${string}`, string>;
