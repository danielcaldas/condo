/** Name lists. The game state stores indexes into them; show them with `nameAt`. */
import type { OwnerId } from '../contracts/types.ts';

export const buildingNames: readonly string[] = [
  'Edifício Aurora', 'Edifício Mirante', 'Edifício São João', 'Edifício Andorinha', 'Edifício Santo António',
  'Edifício Azul', 'Edifício das Flores', 'Edifício Tejo', 'Edifício Caravela', 'Edifício Farol',
  'Edifício Girassol', 'Edifício Liberdade', 'Edifício Boavista', 'Edifício Alecrim', 'Edifício Sardinha',
  'Prédio do Chafariz', 'Prédio da Fonte', 'Prédio do Limoeiro', 'Prédio das Gaivotas', 'Prédio do Coreto',
  'Prédio da Calçada', 'Prédio do Moinho', 'Prédio da Ladeira', 'Prédio do Miradouro', 'Torre Atlântico',
  'Torre Oriente', 'Torre do Sol', 'Residências do Parque', 'Residências da Ribeira', 'Pátio das Buganvílias',
  'Vila Esperança', 'Vila Amélia', 'Solar do Marquês', 'Quinta das Laranjeiras', 'Mansão do Galo',
];

/** What the first word of a building's name takes before it. The others take "o". */
const ARTICLES: Readonly<Record<string, string>> = { Torre: 'a', Vila: 'a', Quinta: 'a', Mansão: 'a', Residências: 'as' };

/** "o Edifício Aurora", "as Residências do Parque 2". */
export const theBuilding = (name: string): string => `${ARTICLES[name.split(' ')[0]!] ?? 'o'} ${name}`;
/** "no Edifício Aurora", "nas Residências do Parque 2". */
export const inBuilding = (name: string): string => `n${theBuilding(name)}`;

/** Workers and clients. */
export const peopleNames: readonly string[] = [
  'Ana Ribeiro', 'Rui Fonte', 'Marta Lopes', 'João Pires', 'Inês Carvalho', 'Tiago Matos', 'Sofia Nunes',
  'Pedro Gaspar', 'Beatriz Rocha', 'Miguel Seixas', 'Catarina Melo', 'Nuno Barros', 'Joana Teles',
  'André Simões', 'Rita Valente', 'Luís Cordeiro', 'Carla Antunes', 'Hugo Freitas', 'Leonor Baptista',
  'Vasco Moreira', 'Filipa Sousa', 'Duarte Leal', 'Helena Brás', 'Gonçalo Reis', 'Mafalda Cunha',
  'Bruno Tavares', 'Conceição Dias', 'Sérgio Pinto', 'Teresa Guerra', 'Fernando Paiva', 'Graça Monteiro',
  'Zé Manel Costa', 'Fátima Lourenço', 'Artur Galvão', 'Lurdes Peixoto', 'Joaquim Serra', 'Margarida Frade',
  'Henrique Bento', 'Odete Marques', 'Álvaro Queirós',
];

export const districtNames: readonly string[] = [
  'Bairro Velho', 'Ribeirinha', 'Torres', 'Alto da Colina', 'Vale das Hortas', 'Campo Novo', 'Santa Luzia',
  'Cais Velho', 'Boa Hora', 'Encosta do Sol', 'Pedra Alta', 'Largo dos Poetas', 'Quinta Nova', 'Portela',
  'Amoreiras de Baixo', 'São Brás',
];

export const ownerNames: Record<OwnerId, string> = {
  amelia: 'Dona Amélia',
  fonseca: 'Sr. Fonseca',
  vasconcelos: 'Eng.ª Vasconcelos',
  cardoso: 'Sr. Tó Cardoso',
};
