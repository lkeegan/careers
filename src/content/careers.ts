import type { Content, Corner, DeckId, Effect, EffectSpace, PathId, RingSpace, Stat } from '../types.ts';

const gain = (what: Stat, amount: number): Effect => ({ op: 'gain', what, amount });
const pips = (what: Stat, amount: number): Effect => ({ op: 'gainPerPip', what, amount });
const lose = (what: Stat, fraction: number): Effect => ({ op: 'lose', what, fraction });
const draw = (deck: DeckId, count: number): Effect => ({ op: 'draw', deck, count });
const send = (corner: Corner): Effect => ({ op: 'send', corner });
const again: Effect = { op: 'again' };
const missTurn: Effect = { op: 'missTurn' };
const at = (name: string, ...effects: Effect[]): EffectSpace => ({ name, effects });
const opportunity = at('Opportunity Knocks', draw('invite', 1));
const entrance = (name: string, path: PathId): RingSpace => ({ name, entrance: path });

const content: Content = {
  name: 'Careers',
  ring: [
    { name: 'Payday', corner: 'payday' },
    opportunity,
    at('Pay Taxes', { op: 'bill', brackets: [[3000, 0.1], [9999, 0.5], [null, 0.9]] }),
    opportunity,
    entrance('Start Farming', 'farming'),
    opportunity,
    at('Motor Show', { op: 'splurge', share: 1, per: 1000, gives: 'joy', amount: 1, declined: 1 }),
    entrance('Enter University', 'university'),
    { name: 'Hospital', corner: 'infirmary' },
    opportunity,
    at('Pay Food Bills', lose('cash', 0.25)),
    entrance('Join Big Business', 'business'),
    opportunity,
    at('Art Gallery', { op: 'gamble', cost: 3000, gives: 'renown', perPip: 1, limit: 2, sharedRoll: true }),
    entrance('Go to Sea', 'sea'),
    opportunity,
    { name: 'Park Bench', corner: 'lost' },
    opportunity,
    at('Pay Rent', { op: 'bill', fraction: 0.5 }),
    entrance('Enter Politics', 'politics'),
    opportunity,
    at('Shopping Spree', { op: 'losePerPip', fraction: 0.1 }),
    entrance('Enter Hollywood', 'hollywood'),
    opportunity,
    { name: 'Bermuda Vacation', corner: 'holiday', effects: [gain('joy', 4)] },
    opportunity,
    at('Stock Market', { op: 'gamble', cost: 3000, gives: 'cash', perPip: 1000 }),
    entrance('Go Prospecting', 'uranium'),
    opportunity,
    at('Yacht Harbour', { op: 'shop', gives: 'joy', tiers: [
      { cost: 2000, amount: 4 }, { cost: 8000, amount: 8 }, { cost: 16000, amount: 12 }] }),
    entrance('Join Expedition', 'moon'),
    at('Statue in the Park', { op: 'shop', gives: 'renown', tiers: [
      { cost: 4000, amount: 4 }, { cost: 8000, amount: 10 }, { cost: 12000, amount: 16 }] }),
  ],

  academy: {
    path: 'university', raise: 2000, healer: 'medicine', general: 'pass',
    degrees: ['law', 'medicine', 'science', 'engineering'],
  },

  paths: {
    farming: { name: 'Farming', fee: 1000, exit: 5, spaces: [
      at("Beautiful Spring weather", gain('joy', 2)),
      at("Work with threshing crew", draw('knowhow', 1)),
      at("Good fishing", gain('joy', 2)),
      at("Gamble in corn", pips('cash', 1000)),
      at("Raise prize bull", gain('renown', 2), gain('joy', 4)),
      at("Mare has twin colts", gain('joy', 6)),
      at("Bumper crop", gain('cash', 5000)),
      at("Splendid Autumn colours", gain('joy', 2)),
      at("Hailstorm", lose('cash', 0.5)),
    ] },
    university: { name: 'University', fee: 500, exit: 10, spaces: [
      at("Fall in love", gain('joy', 4)),
      at("Failed preliminary exams", missTurn),
      at("Elected President of 'The Union'", gain('joy', 2)),
      at("Captain the 1st XI team", gain('joy', 2)),
      at("Sweetheart has rich uncle", draw('invite', 2)),
      at("Selected for Olympic games", gain('renown', 6)),
      at("Your thesis wins an award", draw('invite', 2)),
    ] },
    business: { name: 'Big Business', fee: 500, degrees: 'any', exit: 12, spaces: [
      at("Learning Business", draw('knowhow', 1)),
      at("Lunch with boss", draw('invite', 1)),
      at("Boss likes you", gain('salary', 1000)),
      at("Argue with Boss", missTurn),
      at("Invent new production plan", gain('cash', 2000)),
      at("Promotion to front office", gain('salary', 2000)),
      at("Swing big deal", draw('knowhow', 1)),
      at("Gorgeous secretary", gain('joy', 4)),
      at("Too ambitious", send('lost')),
      at("Business slump", lose('salary', 0.5)),
      at("Elected to Board of Directors", gain('salary', 3000)),
    ] },
    sea: { name: 'Going to Sea', fee: 100, exit: 17, spaces: [
      at("Sea-sick 1st day out", send('infirmary')),
      at("See sights of Buenos Aires", gain('joy', 2)),
      at("Meet famous traveller", draw('invite', 2)),
      at("Bad Storm", draw('knowhow', 1)),
      at("Find buried treasure", pips('cash', 1000)),
      at("Land at Tahiti", gain('joy', 4)),
      at("Swim in tropical lagoon", gain('joy', 6)),
      at("Go beach-combing", missTurn),
      at("TERRIFIC shore-leave in Pango-Pango", gain('joy', 8)),
    ] },
    politics: { name: 'Politics', fee: 3000, degrees: ['law'], exit: 20, spaces: [
      at("Lose in by-election", send('lost')),
      at("Lunch with royalty", draw('invite', 2)),
      at("Oppose crime", gain('renown', 4)),
      at("Judge Beauty Contest", gain('joy', 2)),
      at("Ring 1,000 doorbells", draw('knowhow', 2)),
      at("Sensational maiden speech", gain('renown', 6)),
      at("Lead official overseas visit", gain('renown', 2), gain('joy', 4)),
      at("Ministerial appointment", gain('renown', 8)),
      at("Write best selling political book", gain('cash', 5000), gain('renown', 4)),
      at("Political scandal!", lose('renown', 0.5)),
      at("Win by a landslide", gain('renown', 12)),
    ] },
    hollywood: { name: 'Hollywood', fee: 1000, exit: 25, spaces: [
      at("Pose for calendar", gain('renown', 2)),
      at("Date with star", draw('knowhow', 1)),
      at("Director likes you", draw('invite', 2)),
      at("Marry foreign prince(ss)", gain('renown', 6), gain('joy', 2)),
      at("Gain TV Contract", gain('salary', 1000)),
      at("Fan mail drops off slightly", lose('salary', 0.5)),
      at("Scandal", gain('renown', 10), lose('joy', 1)),
      at("Reach Stardom", pips('salary', 1000)),
      at("Win Oscar", gain('renown', 12)),
    ] },
    uranium: { name: 'Uranium Prospecting in Peru', fee: 4000, degrees: ['engineering'], exit: 28, spaces: [
      at("Scenery is beautiful", gain('joy', 2)),
      at("Fast burro", again),
      at("Lose \u00bd your gear", { op: 'payOr', amount: 2000, corner: 'lost' }),
      at("See rare butterfly", gain('joy', 2)),
      at("Pick & shovel work", draw('knowhow', 2)),
      at("Breathless view of the Andes", gain('joy', 4)),
      at("Fall off cliff", send('infirmary')),
      at("Find small lode of precious stones", gain('cash', 10000)),
      at("Find Inca ruins", gain('renown', 2), gain('joy', 4)),
      at("Climb famous peak", gain('joy', 6)),
      at("Find rich uranium ore", gain('cash', 20000)),
    ] },
    moon: { name: 'Expedition to the Moon', fee: 5000, degrees: ['science'], exit: 1, spaces: [
      at("Ship is beautiful", gain('joy', 2)),
      at("Successful take-off", gain('renown', 6)),
      at("Lose your nerve", lose('renown', 1)),
      at("Ship explodes", lose('cash', 1)),
      at("Rescue stewardess from jammed airlock", gain('renown', 2), gain('joy', 4)),
      at("Promotion for bravery", gain('salary', 2000)),
      at("Crash landing", draw('knowhow', 2)),
      at("YOU are the 1st Human to land on the moon", gain('renown', 16)),
      at("Learn the secret of moonshine", gain('joy', 10)),
      at("Find gold dust in moon crater", gain('cash', 10000)),
      at("Jump over mountain", gain('renown', 10), send('infirmary')),
      at("Successful landing", gain('renown', 6), gain('joy', 4)),
      at("Sell moon relic to Museum", gain('cash', 5000)),
    ] },
  },

  decks: {
    knowhow: [1, 2, 3, 4].map((steps) => ({ steps, count: 7 })),
    invite: [
      { kind: 'path', path: 'farming', count: 3 },
      { kind: 'path', path: 'university', count: 3 },
      { kind: 'path', path: 'business', count: 3 },
      { kind: 'path', path: 'sea', count: 2 },
      { kind: 'path', path: 'sea', doubleJoy: true, count: 1 },
      { kind: 'path', path: 'politics', count: 2 },
      { kind: 'path', path: 'politics', free: true, count: 1 },
      { kind: 'path', path: 'hollywood', count: 2 },
      { kind: 'path', path: 'hollywood', free: true, count: 1 },
      { kind: 'path', path: 'uranium', count: 2 },
      { kind: 'path', path: 'uranium', free: true, count: 1 },
      { kind: 'path', path: 'moon', count: 2 },
      { kind: 'path', path: 'moon', free: true, count: 1 },
      { kind: 'any', count: 2 },
      { kind: 'holiday', count: 1 },
    ],
  },
};

export default content;
