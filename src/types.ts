// The board, the state of a game and the actions that change it.

export type Corner = 'payday' | 'infirmary' | 'lost' | 'holiday';
export type PathId = 'farming' | 'university' | 'business' | 'sea' | 'politics' | 'hollywood' | 'uranium' | 'moon';
export type Degree = 'law' | 'medicine' | 'science' | 'engineering' | 'pass';
export type Stat = 'cash' | 'salary' | 'renown' | 'joy';
export type DeckId = 'invite' | 'knowhow';

/** A secret formula. Coin counts thousands of pounds. */
export interface Goal { coin: number; renown: number; joy: number }

// ---------- board and cards ----------

interface Shop { op: 'shop'; gives: Stat; tiers: { cost: number; amount: number }[] }
interface Gamble { op: 'gamble'; cost: number; gives: Stat; perPip: number; limit?: number; sharedRoll?: boolean }
interface Splurge { op: 'splurge'; share: number; per: number; gives: Stat; amount: number; declined: number }
interface PayOr { op: 'payOr'; amount: number; corner: Corner }

export type Effect =
  | { op: 'gain' | 'gainPerPip'; what: Stat; amount: number }
  | { op: 'lose'; what: Stat; fraction: number }
  | { op: 'losePerPip'; fraction: number }
  // A share of salary. Brackets are [salary up to, fraction].
  | { op: 'bill'; fraction: number; brackets?: undefined }
  | { op: 'bill'; brackets: [max: number | null, fraction: number][] }
  | { op: 'draw'; deck: DeckId; count: number }
  | { op: 'again' | 'missTurn' }
  | { op: 'send'; corner: Corner }
  | Shop | Gamble | Splurge | PayOr;

export interface EffectSpace { name: string; effects: Effect[]; corner?: undefined; entrance?: undefined }
export type RingSpace = EffectSpace
  | { name: string; corner: Corner; effects?: Effect[]; entrance?: undefined }
  | { name: string; entrance: PathId; effects?: undefined; corner?: undefined };

export interface Path {
  name: string;
  fee: number;
  degrees?: 'any' | Degree[];
  exit: number;
  spaces: EffectSpace[];
}

interface KnowhowKind { steps: number; kind?: undefined; path?: undefined; free?: undefined; doubleJoy?: undefined }
type InviteKind = { free?: boolean; doubleJoy?: boolean; steps?: undefined } &
  ({ kind: 'path'; path: PathId } | { kind: 'any'; path?: undefined } | { kind: 'holiday'; path?: undefined });

/** What is printed on a card. */
export type CardFace = (KnowhowKind & { deck: 'knowhow' }) | (InviteKind & { deck: 'invite' });
export type Card = CardFace & { id: string; drawn?: number };

export interface Content {
  name: string;
  ring: RingSpace[];
  academy: { path: PathId; raise: number; healer: Degree; general: Degree; degrees: Degree[] };
  paths: Record<PathId, Path>;
  decks: { knowhow: (KnowhowKind & { count: number })[]; invite: (InviteKind & { count: number })[] };
}

// ---------- state ----------

export type Position =
  | { ring: number; path?: undefined; step?: undefined }
  | { path: PathId; step: number; ring?: undefined };

export interface Player {
  name: string;
  /** Hidden from other players until the game ends. */
  goal: Goal | null;
  cash: number;
  salary: number;
  renown: number;
  joy: number;
  cards: Card[];
  experience: Partial<Record<PathId, number>>;
  degree: Degree | null;
  pos: Position;
  /** The invitation that brought them to an entrance, until they go in. */
  arrival: { path: PathId; free: boolean; doubleJoy: boolean } | null;
  doubleJoy: boolean;
  skip: number;
}

/** A choice the active player has to make. */
export type Pending =
  | { type: 'bump'; targets: number[] }
  | { type: 'invite'; cards: string[] }
  | { type: 'degree'; options: Degree[] }
  | { type: 'stay'; total: number }
  | { type: 'pay'; amount: number }
  | (Shop & { type: 'shop' })
  | (Gamble & { type: 'gamble' })
  | (Splurge & { type: 'splurge' })
  | (PayOr & { type: 'payOr' });
export type Choice<T extends Pending['type']> = Extract<Pending, { type: T }>;

/** One side of a deal. */
export interface Side { cash: number; cards: string[] }
export interface Offer { id: number; from: number; to: number; give: Side; get: Side; note: string; spare: boolean }

/** A step of the latest action, for the screen to animate. */
export type Frame =
  | { dice: number[]; player?: undefined }
  | { player: number; pos: Position; dice?: undefined };

export type LogEvent =
  | { event: 'land'; name: string }
  | { event: 'roll'; dice: number[] }
  | { event: 'gain'; player: number; what: Stat; amount: number }
  | { event: 'pay'; amount: number }
  | { event: 'sent'; player: number; corner: Corner }
  | { event: 'complete'; path: PathId }
  | { event: 'degree'; degree: Degree }
  | { event: 'bankrupt'; player: number }
  | { event: 'deal'; from: number; to: number; give: Side; get: Side; terms: string };
export type LogEntry = { turn: number; player: number } & LogEvent;

/** What a player may see of a game. */
export interface GameView {
  turnNo: number;
  active: number;
  queue: (Pending | { type: 'effect'; effect: Effect })[];
  pending: Pending | null;
  again: boolean;
  usedExperience?: boolean;
  offers: Offer[];
  nextOffer: number;
  winner: number | null;
  log: LogEntry[];
  players: Player[];
  playback?: Frame[];
  landing?: { id: number; player: number; pos: Position };
}

export interface GameState extends GameView {
  rng: number;
  decks: Record<DeckId, Card[]>;
}

// ---------- actions ----------

/** A move by the active player. */
export type Move =
  | { type: 'roll' | 'payAndRoll' | 'holiday' | 'stay' | 'leave' | 'pay' | 'refuse' | 'pass' }
  | { type: 'enter'; steps?: number }
  | { type: 'knowhow'; steps: number }
  | { type: 'invite'; card: string; path?: PathId }
  | { type: 'bump' | 'spare'; target: number }
  | { type: 'degree'; degree: Degree }
  | { type: 'buy'; tier: number }
  | { type: 'gamble' | 'spend'; count: number }
  | { type: 'bankrupt'; player?: undefined };

/** `spare: true` means that accepting also settles a pending bump between the two. */
export interface OfferAction {
  type: 'offer';
  from: number;
  to: number;
  give?: Partial<Side>;
  get?: Partial<Side>;
  note?: string;
  spare?: boolean;
}

/** An answer to an offer. The server adds which player it came from. */
export interface Answer { type: 'accept' | 'decline'; id: number }
export type DealAction = OfferAction | (Answer & { player: number });

export type Action = Move | DealAction | { type: 'bankrupt'; player: number };
