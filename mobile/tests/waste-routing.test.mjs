import assert from 'node:assert/strict';
import test from 'node:test';

import { wasteTypeForItem } from '../src/waste-routing.ts';

test('routes electronic categories to specialist e-waste collection', () => {
  for (const category of ['electronics', 'computer', 'monitor', 'appliance']) {
    assert.equal(wasteTypeForItem(category, 'plastic and metal', 'device'), 'ELECTRONICS');
  }
  assert.equal(wasteTypeForItem('other', 'metal', 'mobile phone'), 'ELECTRONICS');
});

test('routes batteries and common specialist waste explicitly', () => {
  assert.equal(wasteTypeForItem('battery', 'lithium', 'rechargeable battery'), 'BATTERY');
  assert.equal(wasteTypeForItem('other', 'rubber', 'car tire'), 'TIRES');
  assert.equal(wasteTypeForItem('other', null, 'used motor oil'), 'OIL');
  assert.equal(wasteTypeForItem('other', 'metal', 'car'), 'VEHICLES');
});

test('routes clothing, shoes and books to their collection streams', () => {
  assert.equal(wasteTypeForItem('clothing', 'cotton', 'shirt'), 'TEXTILE');
  assert.equal(wasteTypeForItem('shoes', 'leather', 'shoe'), 'TEXTILE');
  assert.equal(wasteTypeForItem('books', 'paper', 'book'), 'PAPER');
});

test('only routes packaging to packaging bins', () => {
  assert.equal(wasteTypeForItem('other', 'glass', 'bottle'), 'GLASS');
  assert.equal(wasteTypeForItem('other', 'plastic', 'bottle'), 'PLASTIC');
  assert.equal(wasteTypeForItem('other', 'aluminium', 'drink can'), 'PLASTIC');
  assert.equal(wasteTypeForItem('other', 'cardboard', 'box'), 'PAPER');
  assert.equal(wasteTypeForItem('furniture', 'plastic', 'chair'), undefined);
  assert.equal(wasteTypeForItem('houseware', 'glass', 'table'), undefined);
  assert.equal(wasteTypeForItem('toys', 'plastic', 'toy'), undefined);
});
