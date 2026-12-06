import type { Language } from './language';

type QuestionCopy = {
  question: string;
  answer_kind: 'identity' | 'detail' | 'subject';
  input_kind: 'text' | 'photo' | 'either';
  photo_target: string | null;
};

const cyrillic = /[\u0400-\u04ff]/;

export function localizedQuestion(data: QuestionCopy, language: Language) {
  if (language !== 'en' || !cyrillic.test(data.question)) return data.question;
  if (data.answer_kind === 'subject') return 'Which item do you want us to check?';
  if (data.answer_kind === 'identity') return 'What is the exact model? Type it or photograph the label.';

  const folded = data.question.toLocaleLowerCase();
  if (folded.includes('батери')) return 'Does the battery charge, hold a charge, and work properly?';
  if (folded.includes('екран')) return 'Does the screen work, and is it free of damage?';
  if (/додатоц|вклучени/.test(folded)) return 'Are all essential parts and accessories included?';
  if (folded.includes('недостига')) return 'Are any essential parts missing?';
  if (/оштет|греб|пук|вдлаб|скинат|дамк|рѓ|влага/.test(folded)) return 'Is there any visible damage?';
  if (folded.includes('состојб')) return 'What condition is the item in?';
  if (/материјал|дрво|иверица|кожа|ткаенина|метал|стакло|пластик|злат|сребр/.test(folded)) {
    return 'What material is the item made from?';
  }
  if (/работ|функци|исправ|вклуч|полни|водоотпорн/.test(folded)) return 'Does the item work properly?';

  const targetCopy: Record<string, string> = {
    serial_plate: 'What serial or reference number is shown on the label?',
    damage: 'Is there any visible damage?',
    buttons_ports: 'Are the buttons and ports intact?',
    material: 'What material is the item made from?',
    model_label: 'What model or reference number is shown on the label?',
    front: 'Can you photograph the front of the item?',
    back: 'Can you photograph the back of the item?',
    detail: 'Can you photograph the requested detail?',
  };
  if (data.photo_target && targetCopy[data.photo_target]) return targetCopy[data.photo_target];
  return data.input_kind === 'text'
    ? 'Can you clarify the important missing detail about this item?'
    : 'Can you photograph the requested detail?';
}
