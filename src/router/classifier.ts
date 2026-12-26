export interface ChoiceQuestion {
  readonly id: string;
  readonly instructions: string;
  readonly criteria: Readonly<Record<string, string>>;
}

export interface ChoiceDecision {
  readonly choice: string;
  readonly confidence: number;
  readonly probabilities: Readonly<Record<string, number>>;
}

export interface ChoiceClassifier {
  decide(state: string, question: ChoiceQuestion): Promise<ChoiceDecision>;
}
