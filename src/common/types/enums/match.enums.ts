// Enums relacionados ao domínio de partidas e avaliações.
// Manter sincronizado com o mobile (src/constants/enums.ts no repo mobile).
export enum MatchStatus {
  OPEN = 'OPEN',
  CONFIRMED = 'CONFIRMED',
  CLOSED = 'CLOSED',
  CANCELLED = 'CANCELLED',
}

export enum Modality {
  V2 = 'V2', // Display: "2x2"
  V3 = 'V3', // Display: "3x3"
  V4 = 'V4', // Display: "4x4"
  V6 = 'V6', // Display: "6x6"
}

export enum MatchPlayerStatus {
  CONFIRMED = 'CONFIRMED',
  WAITLIST = 'WAITLIST',
  CANCELLED = 'CANCELLED',
  REMOVED = 'REMOVED',
}

export enum PaymentStatus {
  PENDING = 'PENDING',
  PAID = 'PAID',
}

export enum SkillVote {
  BELOW = 'BELOW',
  BALANCED = 'BALANCED',
  ABOVE = 'ABOVE',
}

export enum ConductVote {
  UP = 'UP',
  DOWN = 'DOWN',
}
