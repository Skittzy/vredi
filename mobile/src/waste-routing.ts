export type RoutedWasteType =
  | 'GLASS'
  | 'PLASTIC'
  | 'PAPER'
  | 'VEHICLES'
  | 'OIL'
  | 'TIRES'
  | 'TEXTILE'
  | 'ELECTRONICS'
  | 'BATTERY';

const electronicCategories = new Set(['electronics', 'computer', 'monitor', 'appliance']);
const textileCategories = new Set(['clothing', 'shoes']);

function normalized(...values: Array<string | null | undefined>) {
  return values.filter(Boolean).join(' ').toLocaleLowerCase('mk');
}

function includesAny(value: string, words: string[]) {
  return words.some(word => value.includes(word));
}

export function wasteTypeForItem(
  category: string,
  material?: string | null,
  itemType?: string | null,
): RoutedWasteType | undefined {
  const normalizedCategory = category.trim().toLocaleLowerCase('en');
  const identity = normalized(category, itemType);
  const description = normalized(category, itemType, material);

  if (electronicCategories.has(normalizedCategory)
    || includesAny(identity, ['electronic', 'електрон', 'laptop', 'computer', 'компјут', 'monitor', 'монитор', 'phone', 'телефон', 'tablet', 'таблет', 'телевиз', 'appliance', 'апарат'])) {
    return 'ELECTRONICS';
  }
  if (normalizedCategory === 'battery'
    || includesAny(identity, ['battery', 'batteries', 'батери', 'акумулатор', 'power bank', 'powerbank'])) {
    return 'BATTERY';
  }
  if (textileCategories.has(normalizedCategory)) return 'TEXTILE';
  if (normalizedCategory === 'books') return 'PAPER';

  if (includesAny(identity, ['tire', 'tyre', 'гума за возило', 'пневматик'])) return 'TIRES';
  if (includesAny(identity, ['motor oil', 'engine oil', 'waste oil', 'моторно масло', 'отпадно масло'])) return 'OIL';
  if (includesAny(identity, ['vehicle', 'car', 'automobile', 'возило', 'автомобил'])) return 'VEHICLES';
  if (includesAny(description, ['textile', 'fabric', 'текстил', 'ткаенина'])) return 'TEXTILE';

  // Pakomak points in the app are packaging bins. A material by itself is not
  // enough: a plastic chair, glass table or metal appliance does not belong in one.
  const packagingItem = includesAny(identity, [
    'bottle', 'jar', 'can', 'tin', 'carton', 'box', 'packaging', 'container',
    'шише', 'тегла', 'лименка', 'конзерва', 'картонска кутија', 'амбалажа', 'сад',
  ]);
  if (!packagingItem) return undefined;

  if (includesAny(description, ['glass', 'стакло', 'стаклен'])) return 'GLASS';
  if (includesAny(identity, ['can', 'tin', 'лименка', 'конзерва'])
    || includesAny(description, ['plastic', 'пластика', 'пластич'])) return 'PLASTIC';
  if (includesAny(description, ['paper', 'cardboard', 'хартија', 'картон'])) return 'PAPER';
  return undefined;
}
