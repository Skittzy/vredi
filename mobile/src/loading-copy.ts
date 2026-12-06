import type { Language } from './language';

const liveStageLabels: Record<string, [string, string]> = {
  ai_valuation: ['Правиме независна процена на вредноста', 'Preparing an independent value estimate'],
  price_research: ['Проверуваме цени на интернет', 'Checking current prices'],
  comparable_review: ['Проверуваме дали огласите одговараат', 'Checking whether listings match'],
  ebay_fallback: ['Проверуваме споредливи огласи на eBay', 'Checking comparable eBay listings'],
  valuation: ['Ја составуваме конечната процена', 'Preparing the final estimate'],
  photo_validation: ['Ја проверуваме фотографијата', 'Checking the photo'],
  detail_photo_validation: ['Ја проверуваме сликата од бараниот детал', 'Checking the detail photo'],
  identify: ['Го препознаваме предметот', 'Recognizing the item'],
  guessed_price: ['Правиме независна тест процена', 'Preparing an independent test estimate'],
  answer_resolution: ['Го применуваме одговорот', 'Applying your answer'],
  comparables: ['Бараме слични огласи', 'Finding similar listings'],
  price: ['Ја проценуваме вредноста', 'Estimating the value'],
  question_gate: ['Проверуваме дали недостига важен податок', 'Checking for an important missing detail'],
  identity_evidence: ['Ги проверуваме можните модели', 'Checking possible models'],
  decision: ['Одлучуваме: продај, подари или рециклирај', 'Choosing whether to sell, give, or recycle'],
  routing: ['Бараме соодветна следна станица', 'Finding the right next destination'],
  listing: ['Го подготвуваме текстот за оглас', 'Preparing the listing text'],
  impact: ['Го пресметуваме потенцијалното еколошко влијание', 'Estimating the potential environmental impact'],
};

export function liveStageLabel(name: string, fallback: string, language: Language) {
  const translated = liveStageLabels[name];
  return translated ? translated[language === 'mk' ? 0 : 1] : fallback;
}
