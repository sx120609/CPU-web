// Corrections: the north-east quarter, 文枢/文昌/文思/文德, high-rise dorms, clinic, pool, 福英路.
// See index.js for what a zone may export (data, layout, ground, build, raise, clear, clearCity, plant).
import { dormBuilders, dormData } from './eastDorms.js';

export default {
  id: 'east',
  data(T) {
    dormData(T);
  },
  raise: { ...dormBuilders },
};
