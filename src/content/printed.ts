// The full wording printed on the original board and cards, shown when a square or
// card is enlarged.
// The board itself uses shorter versions, to stay readable at a small size.

import type { CardFace, PathId } from '../types.ts';

/** Outside squares that say more than the board has room for: a heading, then paragraphs. */
export const ring: Record<number, [heading: string, ...text: string[]]> = {
  0: ['PAYDAY', 'Collect Salary as you pass…', 'Collect DOUBLE if you land here.', '←  START HERE  ←'],
  2: ['PAY TAXES HERE', 'If salary is £3,000 or less… pay 10%… of 1 year’s salary.', '£3,001 to £9,999… pay 50%.',
    '£10,000 or over… pay 90%.', 'MUST be paid in CASH'],
  4: ['MAY START FARMING', 'Must have:', 'Farming experience;', 'or pay:', '£1,000 for seed and supplies.'],
  6: ['MOTOR SHOW', 'May spend up to 1 year’s salary for new car. Score 1 ♥ for each £1,000 cash spent.',
    'Lose 1 ♥ for “just looking.”', '(Players with no ♥s may “look” free).'],
  7: ['MAY ENTER UNIVERSITY', 'Must pay £500 for tuition.', 'May earn degree in: Law, Medicine, Science, or Engineering.',
    'Graduates who land here must throw again.'],
  8: ['HOSPITAL', 'You are LAID UP until you throw 5 or LESS…',
    'You may NOT use Opportunity or Experience Cards; but you MAY pay Doctor (if no Doctor, Banker) cash equal to ½ your Salary for Special treatment before any throw and go on that throw.'],
  10: ['PAY FOOD BILLS HERE', 'Pay ¼ of your cash-on-hand for this year’s supply of groceries.', 'If you have no cash, ignore this instruction.'],
  11: ['MAY JOIN BIG BUSINESS', 'Must have:', 'University Degree;', 'or Business experience;', 'or pay:', '£500 for Business Training course.'],
  13: ['ART GALLERY', 'May buy “Old Masters” for £3,000 each.', 'Throw 1 dice and score 1 ★ times the number thrown for each picture bought.',
    'Limit: 2 to a customer.'],
  14: ['MAY GO TO SEA', 'Must have:', 'Sea experience;', 'or pay:', '£100 for Navigation course.'],
  16: ['PARK BENCH', 'You are Unemployed and must throw 7, 11, or “Doubles” to move on…',
    'You may NOT use Opportunity or Experience Cards. But you MAY spend ½ your Cash for a New Suit of Clothes before any throw and go on that throw.'],
  18: ['PAY RENT HERE', 'Pay ½ your annual salary for this year’s house payment.', 'MUST be paid in CASH.'],
  19: ['MAY ENTER POLITICS', 'Must have:', 'Law Degree;', 'or Political experience;', 'or pay:', '£3,000 to party funds.'],
  21: ['SHOPPING SPREE', 'Throw 1 dice to find out what you have just spent on shopping spree.',
    'Pay number thrown times 10% of your cash-on-hand.', 'If you have no cash, ignore.'],
  22: ['MAY ENTER HOLLYWOOD', 'Must have:', 'Film experience;', 'or pay:', '£1,000 for new clothes.'],
  24: ['BERMUDA VACATION', 'Score 4 ♥s when you land here and 2 ♥s each time you stay.', 'MAY stay on throws of 7 or less…',
    'But you May leave on any throw.'],
  26: ['STOCK MARKET', 'May buy blocks of stock for £3,000 each.', 'Throw 1 dice and sell out for £1,000 times the number thrown.',
    'Throw once for each block bought.', 'No limit on purchases.'],
  27: ['MAY GO PROSPECTING', 'Must have:', 'Engineering Degree;', 'or Prospect’g experience;', 'or pay:', '£4,000 for equipment.'],
  29: ['YACHT HARBOUR', 'May buy a Yacht. Score ♥s as follows:', 'Pay £2,000, score 4 ♥s.', 'Pay £8,000, score 8 ♥s.', 'Pay £16,000, score 12 ♥s.'],
  30: ['MAY JOIN EXPEDITION', 'Must have:', 'Science Degree;', 'or Space Experience;', 'or pay:', '£5,000 contributions to research.'],
  31: ['STATUE IN THE PARK', 'May buy statue of self for home town. Score ★s as follows:', 'Pay £4,000, score 4 ★s.',
    'Pay £8,000, score 10 ★s.', 'Pay £12,000, score 16 ★s.'],
};

/** What follows the name of each career square. */
export const paths: Record<PathId, string[]> = {
  farming: ['2 ♥s', '1 Exp. Card', 'Score 2 ♥s', 'Collect £1,000 times throw of one dice', '2 ★s, 4 ♥s', '6 ♥s',
    'Collect £5,000', '2 ♥s', 'Lose ½ your Cash'],
  university: ['Score 4 ♥s', 'Lose next turn', '2 ♥s', '2 ♥s', 'Draw 2 Opp’ties', 'Score 6 ★s', 'Draw 2 Opp’ties'],
  business: ['Draw 1 Exp. Card', 'Draw 1 Opp’ty', 'Salary up £1,000', 'Lose next turn', 'Collect bonus £2,000', 'Salary up £2,000',
    'Draw 1 Exp. Card', '4 ♥s', 'Go to Park Bench', 'Salary cut by ½', 'Salary up £3,000'],
  sea: ['Go to Hospital', '2 ♥s', 'Draw 2 Opp’ties', 'Draw 1 Exp. Card', 'Collect: £1,000 times throw of one dice', 'Score 4 ♥s',
    '6 ♥s', 'Lose next turn', '8 ♥s'],
  politics: ['Go to Park Bench', 'Draw 2 Opp’ties', 'Score 4 ★s', '2 ♥s', 'Draw 2 Exp. Cards', 'Score 6 ★s', '2 ★s, 4 ♥s',
    'Score 8 ★s', 'Collect Royalties… £5,000, 4 ★s', 'Lose ½ your Fame', 'Score 12 ★s'],
  hollywood: ['Score 2 ★s', 'Draw 1 Exp. Card', 'Draw 2 Opp’ties', '6 ★s, 2 ♥s', 'Salary up £1,000', 'Cut salary by ½',
    'Score 10 ★s… But lose ALL your Happiness', 'Salary up £1,000 times throw of one dice', 'Score 12 ★s'],
  uranium: ['Score 2 ♥s', 'Throw again', 'Spend £2,000 more or go to Park Bench', 'Score 2 ♥s', '2 Exp. Cards', '4 ♥s',
    'Go to Hospital', 'Collect £10,000', 'Score 2 ★s, 4 ♥s', '6 ♥s', 'Collect £20,000'],
  moon: ['2 ♥s', 'Score 6 ★s', '& ALL your FAME', 'Lose ALL your Cash', '2 ★s, 4 ♥s', 'Salary up £2,000', 'Draw 2 Exp. Cards',
    '16 ★s', '10 ♥s', 'Collect £10,000', '10 ★s but go to Hospital', 'Score 6 ★s, 4 ♥s', 'Collect £5,000'],
};

const NORMAL = 'meet normal requirements.';
const opportunities: Record<PathId, string> = {
  farming: `to start Farming… ${NORMAL}`,
  university: `to enter University… ${NORMAL}`,
  business: `to enter Big Business… ${NORMAL}`,
  sea: `to go to Sea… ${NORMAL}`,
  politics: `to enter Politics… ${NORMAL}`,
  hollywood: `to enter Hollywood… ${NORMAL}`,
  uranium: `to join Uranium Expedition… ${NORMAL}`,
  moon: `to go to the Moon… ${NORMAL}`,
};
const specials: Partial<Record<PathId, string>> = {
  sea: 'to go to Sea on the 4-masted schooner “Portsmouth Pride”… double all Happiness earned on cruise. Meet normal requirements.',
  politics: 'to enter Politics… because of your great hand-shaking ability, entrance expenses paid.',
  hollywood: 'to enter Hollywood… because of your great beauty, entrance expenses paid.',
  uranium: 'to join Uranium Expedition… because of your great skill as a mountain-climber, entrance expenses paid.',
  moon: 'to join Moon Expedition… because of your great skill as a navigator, entrance expenses paid.',
};

/** A card: a heading, then paragraphs. */
export function card(card: CardFace): [heading: string, ...text: string[]] {
  if (card.deck === 'knowhow') {
    return ['EXPERIENCE CARD', `May move… ${card.steps} square${card.steps === 1 ? '' : 's'}`, 'in place of throwing the dice on any move.'];
  }
  const sell = 'May save or sell.';
  if (card.kind === 'any') return ['GOLDEN OPPORTUNITY', `to move to the Entrance Square of the Career of your choice… ${NORMAL}`, sell];
  if (card.kind === 'holiday') return ['OPPORTUNITY', 'to take Bermuda Vacation. Meet normal requirements.', sell];
  const special = (card.free || card.doubleJoy) && specials[card.path];
  if (special) return ['SPECIAL OPPORTUNITY', special, sell];
  return ['OPPORTUNITY', opportunities[card.path], sell,
    ...(card.path === 'university' ? ['(If all players have gone to University, replace card and draw again).'] : [])];
}
