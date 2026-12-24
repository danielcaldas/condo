import { describe, expect, it } from 'vitest';
import { catalogues, type CopyKey, format, formatMoney, nameAt, t } from './index.ts';
import { buildingNames, districtNames, inBuilding, ownerNames, peopleNames, theBuilding } from './names.ts';

describe('t', () => {
  it('returns the text of a key', () => {
    expect(t('common.title')).toBe('Condomínio');
  });

  it('fills the parameters of a key', () => {
    expect(t('common.day', { day: 3 })).toBe('Dia 3');
  });

  it('throws when a parameter of a key is missing', () => {
    expect(() => t('common.day')).toThrow('day');
  });

  it('throws on an unknown key, even one inherited by every object', () => {
    expect(() => t('common.nope' as CopyKey)).toThrow('common.nope');
    expect(() => t('toString' as CopyKey)).toThrow('toString');
  });

  it('does not compile with a wrong key', () => {
    // @ts-expect-error: keys are typed
    expect(() => t('common.titel')).toThrow();
  });
});

describe('format', () => {
  it('fills every placeholder, repeated ones included', () => {
    expect(format('{who}: {count} + {count}', { who: 'A', count: 0 })).toBe('A: 0 + 0');
  });

  it('fills placeholders whatever their name', () => {
    const template = '{n\u00famero} {the-name} {first name}';
    expect(format(template, { 'n\u00famero': 1, 'the-name': 'B', 'first name': 'C' })).toBe('1 B C');
    expect(() => format(template, {})).toThrow('n\u00famero');
  });

  it('throws on a missing parameter', () => {
    expect(() => format('{who} {count}', { who: 'A' })).toThrow('count');
  });
});

describe('catalogues', () => {
  const entries = Object.entries(catalogues);

  it('has one file per area', () => {
    expect(Object.keys(catalogues)).toEqual(['common', 'core', 'trouble', 'business', 'town', 'ui', 'tutorial', 'app']);
  });

  it('defines no key twice', () => {
    const keys = entries.flatMap(([, texts]) => Object.keys(texts));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('prefixes every key with its area', () => {
    for (const [area, texts] of entries) {
      for (const key of Object.keys(texts)) expect(key.startsWith(`${area}.`), key).toBe(true);
    }
  });
});

describe('formatMoney', () => {
  it.each([
    [0, '0,00\u00a0€'],
    [5, '0,05\u00a0€'],
    [11_500, '115,00\u00a0€'],
    [150_000, '1500,00\u00a0€'],
    [1_234_567, '12\u00a0345,67\u00a0€'],
    [-5_000, '-50,00\u00a0€'],
  ])('formats %i cents the PT-PT way', (cents, text) => {
    expect(formatMoney(cents)).toBe(text);
  });
});

describe('formatMoney at the edges', () => {
  it('shows zero without a sign', () => {
    expect(formatMoney(-0)).toBe('0,00\u00a0€');
    expect(formatMoney(-0.4)).toBe('0,00\u00a0€');
  });

  it('keeps a broken amount visible', () => {
    expect(formatMoney(Number.NaN)).toContain('NaN');
  });
});

describe('nameAt', () => {
  const list = ['Ana', 'Rui'];

  it('uses each name once, then numbers the repeats', () => {
    expect([0, 1, 2, 3, 4].map((i) => nameAt(list, i))).toEqual(['Ana', 'Rui', 'Ana 2', 'Rui 2', 'Ana 3']);
  });

  it('rejects an empty list and an index that is not a whole number from 0', () => {
    expect(() => nameAt([], 0)).toThrow();
    expect(() => nameAt(list, -1)).toThrow();
    expect(() => nameAt(list, 1.5)).toThrow();
  });
});

describe('names', () => {
  it.each([
    ['buildings', buildingNames],
    ['people', peopleNames],
    ['districts', districtNames],
  ])('has no repeated %s', (_, list) => {
    expect(list.length).toBeGreaterThan(0);
    expect(new Set(list).size).toBe(list.length);
  });

  it('names the four owners as in the spec', () => {
    expect(ownerNames).toEqual({
      amelia: 'Dona Amélia',
      fonseca: 'Sr. Fonseca',
      vasconcelos: 'Eng.ª Vasconcelos',
      cardoso: 'Sr. Tó Cardoso',
    });
  });
});

describe('the article of a building', () => {
  it.each([
    ['Edifício Aurora', 'o', 'no'], ['Prédio da Ladeira 6', 'o', 'no'], ['Pátio das Buganvílias', 'o', 'no'], ['Solar do Marquês', 'o', 'no'],
    ['Torre do Sol 2', 'a', 'na'], ['Vila Amélia', 'a', 'na'], ['Quinta das Laranjeiras', 'a', 'na'], ['Mansão do Galo', 'a', 'na'],
    ['Residências da Ribeira', 'as', 'nas'],
  ])('goes with %s', (name, article, place) => {
    expect(theBuilding(name)).toBe(`${article} ${name}`);
    expect(inBuilding(name)).toBe(`${place} ${name}`);
  });

  it('is known for every kind of building there is', () => {
    const kinds = new Set(buildingNames.map((name) => name.split(' ')[0]));
    expect([...kinds].sort()).toEqual(['Edifício', 'Mansão', 'Prédio', 'Pátio', 'Quinta', 'Residências', 'Solar', 'Torre', 'Vila']);
  });
});

describe('sentences', () => {
  // What is filled in can be one of many, so none may depend on being the right one.
  const needsArticle = /(?<!\p{L})(o|a|os|as|do|da|no|na|em|ao|aos|à|de|um|uma|num|numa|pelo|pela|pelos|pelas|prédio) \{(building|district|client|name|who|task|issue)\}/iu;
  // These two bring their article, and {in} its preposition too.
  const hasArticle = /(?<!\p{L})(o|a|do|da|no|na|em|de|por) \{(the|in)\}/iu;
  it('put no name after a word that needs an article, nor a second article', () => {
    expect('Abrir uma loja em {district}?').toMatch(needsArticle);
    expect('Carrega em {in}.').toMatch(hasArticle);
    const wrong = Object.values(catalogues).flatMap((texts) => Object.entries(texts))
      .filter(([, text]) => needsArticle.test(text) || hasArticle.test(text));
    expect(wrong).toEqual([]);
  });
});
